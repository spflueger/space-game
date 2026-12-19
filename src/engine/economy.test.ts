import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { getPlayerView } from "./view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";

/** Economy options of DDR-003 §7: production delay after a conquest and the GENERATE cap. */
describe("economy options (DDR-003 §7)", () => {
  const base: GameConfig = {
    ...DEFAULT_CONFIG,
    combatModel: "risk",
    exchangesPerRound: 0,
    passiveProduction: 1,
    generateBonus: 2,
    actionsPerPlanet: 3,
    conquestProductionDelayRounds: 1,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
  } as GameConfig;

  const state = (): GameState => ({
    round: 1,
    turn: 1,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 20, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: null, forces: 0, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-2", forces: 5, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
      { from: "b", to: "c", distance: 1 },
      { from: "c", to: "b", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });

  const send = (forces: number): Order => ({
    type: "SEND_FORCES",
    playerId: "player-1",
    planetId: "a",
    toPlanetId: "b",
    forces,
  });

  it("blocks production in the conquest round and the next N rounds, then resumes", () => {
    const r1 = resolveTurn(state(), { "player-1": [send(5)] }, base, 1);
    // Occupied in round 1: no +1 for the new owner
    expect(r1.nextState.planets.b!.ownerId).toBe("player-1");
    expect(r1.nextState.planets.b!.forces).toBe(5);
    expect(r1.nextState.planets.b!.productionBlockedUntilRound).toBe(2);
    expect(r1.events.some((e) => e.type === "PRODUCTION_BLOCKED" && e.planetId === "b")).toBe(true);

    // Round 2: still blocked, a GENERATE there is rejected
    const view = getPlayerView(r1.nextState, "player-1", base);
    expect(view.planets.b!.productionBlocked).toBe(true);
    const r2 = resolveTurn(
      r1.nextState,
      { "player-1": [{ type: "GENERATE", playerId: "player-1", planetId: "b" }] },
      base,
      2
    );
    expect(r2.events.some((e) => e.type === "ORDER_REJECTED" && e.planetId === "b")).toBe(true);
    expect(r2.nextState.planets.b!.forces).toBe(5);
    expect(r2.nextState.planets.b!.productionBlockedUntilRound).toBeUndefined();

    // Round 3: produces again
    const r3 = resolveTurn(r2.nextState, {}, base, 3);
    expect(r3.nextState.planets.b!.forces).toBe(6);
  });

  it("with delay 0 a conquered planet produces in the conquest round (Classic)", () => {
    const r1 = resolveTurn(state(), { "player-1": [send(5)] }, { ...base, conquestProductionDelayRounds: 0 }, 1);
    expect(r1.nextState.planets.b!.forces).toBe(6);
    expect(r1.nextState.planets.b!.productionBlockedUntilRound).toBeUndefined();
  });

  it("caps GENERATE stacking per planet but leaves passive production alone", () => {
    const orders: Order[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "a" },
      { type: "GENERATE", playerId: "player-1", planetId: "a" },
    ];
    const capped = { ...base, maxGeneratePerPlanet: 1 };
    const v = validateOrders(state(), "player-1", orders, capped);
    expect(v.acceptedOrders).toHaveLength(1);
    expect(v.rejectedOrders[0]!.reason).toMatch(/At most 1 GENERATE/);

    const r = resolveTurn(state(), { "player-1": orders }, capped, 1);
    // +1 passive +2 for one GENERATE
    expect(r.nextState.planets.a!.forces).toBe(23);

    const unlimited = resolveTurn(state(), { "player-1": orders }, { ...base, maxGeneratePerPlanet: 0 }, 1);
    expect(unlimited.nextState.planets.a!.forces).toBe(25);
  });
});

/** productionTiming (DDR-003 §8): production after the battles (as before) or before them. */
describe("production timing (DDR-003 §8)", () => {
  const classic: GameConfig = {
    ...DEFAULT_CONFIG,
    combatModel: "risk",
    exchangesPerRound: 0,
    passiveProduction: 1,
    generateBonus: 2,
    actionsPerPlanet: 2,
    conquestProductionDelayRounds: 1,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
  } as GameConfig;
  const before = { ...classic, productionTiming: "beforeBattles" } as GameConfig;

  // player-2's planet e is empty; player-1 attacks it from a with 1 unit
  const state = (): GameState => ({
    round: 4,
    turn: 4,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-2", forces: 0, productionRate: 1 },
      h: { id: "h", name: "H", ownerId: "player-2", forces: 10, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "e", distance: 1 },
      { from: "e", to: "a", distance: 1 },
      { from: "e", to: "h", distance: 1 },
      { from: "h", to: "e", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });
  const attack: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "e", forces: 1 };
  const generate: Order = { type: "GENERATE", playerId: "player-2", planetId: "e" };

  it("afterBattles: an empty planet is taken without a fight and its Generate is void", () => {
    const { nextState, events } = resolveTurn(state(), { "player-1": [attack], "player-2": [generate] }, classic, 3);
    expect(events.some((e) => e.type === "BATTLE_RESOLVED")).toBe(false);
    expect(nextState.planets.e!.ownerId).toBe("player-1");
    expect(nextState.planets.e!.forces).toBe(1); // blocked after the conquest
    expect(events.some((e) => e.type === "GENERATE_VOID" && e.planetId === "e")).toBe(true);
  });

  it("beforeBattles: the empty planet gets +1 first, so the attacker has to fight", () => {
    const { events } = resolveTurn(state(), { "player-1": [attack] }, before, 3);
    const battle = events.find((e) => e.type === "BATTLE_RESOLVED" && e.planetId === "e");
    expect(battle).toBeDefined();
    expect(events.some((e) => e.type === "PLANET_CONQUERED" && /undefended/.test(e.description))).toBe(false);
    // Production is logged before the battle
    expect(events.findIndex((e) => e.type === "PRODUCTION_AWARDED" && e.planetId === "e")).toBeLessThan(
      events.indexOf(battle!)
    );
  });

  it("beforeBattles: Generate counts in the defence and is never void through the loss", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { nextState, events } = resolveTurn(state(), { "player-1": [attack], "player-2": [generate] }, before, seed);
      expect(events.some((e) => e.type === "GENERATE_APPLIED" && e.planetId === "e")).toBe(true);
      expect(events.some((e) => e.type === "GENERATE_VOID")).toBe(false);
      const battle = events.find((e) => e.type === "BATTLE_RESOLVED" && e.planetId === "e")!;
      const data = battle.data as { attackerLosses: number; defenderLosses: number; winnerSide: string };
      if (data.winnerSide === "defender") {
        // 0 + 1 passive + 2 Generate defended, and nothing more is produced after the battle
        expect(nextState.planets.e!.ownerId).toBe("player-2");
        expect(nextState.planets.e!.forces).toBe(3 - data.defenderLosses);
      } else {
        expect(data.defenderLosses).toBe(3);
      }
    }
  });

  it("beforeBattles: the round-start owner keeps the conquest round's production, the delay still blocks the new owner", () => {
    const s = state();
    s.planets.e!.forces = 1;
    const big: Order = { ...attack, forces: 9 };
    const r1 = resolveTurn(s, { "player-1": [big] }, before, 3);
    expect(r1.nextState.planets.e!.ownerId).toBe("player-1");
    // P2's +1 was produced before the battle and fought; P1 gets nothing in round 4 and 5
    expect(r1.events.some((e) => e.type === "PRODUCTION_AWARDED" && e.planetId === "e" && e.playerId === "player-2")).toBe(true);
    expect(r1.nextState.planets.e!.productionBlockedUntilRound).toBe(5);
    const forcesAfter = r1.nextState.planets.e!.forces;
    const r2 = resolveTurn(r1.nextState, {}, before, 4);
    expect(r2.nextState.planets.e!.forces).toBe(forcesAfter);
    const r3 = resolveTurn(r2.nextState, {}, before, 5);
    expect(r3.nextState.planets.e!.forces).toBe(forcesAfter + 1);
  });

  it("beforeBattles: a contested planet produces nothing", () => {
    const s = state();
    s.sieges = { h: { landed: { "player-1": 3 }, rotation: ["player-1"], nextStart: 0 } };
    const duel = { ...before, combatModel: "duel", exchangesPerRound: 1, siegeBlocksPlanet: true } as GameConfig;
    const { events } = resolveTurn(s, {}, duel, 3);
    expect(events.some((e) => e.type === "PRODUCTION_AWARDED" && e.planetId === "h")).toBe(false);
    expect(events.some((e) => e.type === "PRODUCTION_BLOCKED" && e.planetId === "h")).toBe(true);
  });

  it("a siege that starts in this round's battles does not void a Scan (DDR-003 §4, Q94)", () => {
    const s = state();
    s.planets.e!.forces = 10;
    const duel = { ...before, combatModel: "duel", exchangesPerRound: 1, siegeBlocksPlanet: true } as GameConfig;
    const scan: Order = { type: "SCAN", playerId: "player-2", planetId: "e" };
    const { events, nextState } = resolveTurn(s, { "player-1": [{ ...attack, forces: 10 }], "player-2": [scan] }, duel, 4);
    expect(events.some((e) => e.type === "SIEGE_CONTINUES" && e.planetId === "e")).toBe(true);
    expect(events.some((e) => e.type === "SCAN_PERFORMED" && e.planetId === "e")).toBe(true);
    expect(events.some((e) => e.type === "SCAN_VOID")).toBe(false);
    // The attacker's home is one route step away and now visible to the defender
    expect(nextState.scanIntel["player-2"]?.planets?.a?.source).toBe("scan");
  });

  it("siegeBlocksPlanet off: a contested planet produces, generates and scans as usual", () => {
    const s = state();
    const owner = s.planets.h!.ownerId!;
    s.sieges = { h: { landed: { "player-1": 3 }, rotation: ["player-1"], nextStart: 0 } };
    const open = { ...before, combatModel: "duel", exchangesPerRound: 1, siegeBlocksPlanet: false } as GameConfig;
    const orders: Order[] = [
      { type: "GENERATE", playerId: owner, planetId: "h" },
      { type: "SCAN", playerId: owner, planetId: "h" },
    ];
    expect(validateOrders(s, owner, orders, open).rejectedOrders).toEqual([]);
    expect(validateOrders(s, owner, orders, { ...open, siegeBlocksPlanet: true }).rejectedOrders).toHaveLength(2);
    const { events } = resolveTurn(s, { [owner]: orders }, open, 3);
    expect(events.some((e) => e.type === "PRODUCTION_AWARDED" && e.planetId === "h")).toBe(true);
    expect(events.some((e) => e.type === "GENERATE_APPLIED" && e.planetId === "h")).toBe(true);
    expect(events.some((e) => e.type === "PRODUCTION_BLOCKED" && e.planetId === "h")).toBe(false);
    if (events.some((e) => e.type === "SIEGE_CONTINUES" && e.planetId === "h")) {
      expect(events.some((e) => e.type === "SCAN_PERFORMED" && e.planetId === "h")).toBe(true);
    }
  });
});
