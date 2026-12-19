import { describe, it, expect } from "vitest";
import { duel, duelExchange, resolvePlanetBattle, type Siege } from "./siege.js";
import { resolveTurn } from "./index.js";
import { getPlayerView } from "./view.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";
import { createRng } from "../utils/prng.js";

/** An rng that plays back fixed values: `int` returns the queued numbers, `next` the queued fractions. */
function scriptedRng(ints: number[], fractions: number[] = []) {
  return {
    int: (min: number, max: number) => {
      const v = ints.shift();
      if (v === undefined) throw new Error("scripted rng ran out of ints");
      return Math.max(min, Math.min(max, v));
    },
    next: () => fractions.shift() ?? 0.99,
    rollDie: () => {
      const v = ints.shift();
      if (v === undefined) throw new Error("scripted rng ran out of dice");
      return v;
    },
  };
}

describe("duel (DDR-003 §3)", () => {
  it("higher roll destroys one enemy unit, ties are 50/50 both or neither", () => {
    expect(duel(1, 6, scriptedRng([5, 3]))).toEqual({ bigLoss: 0, singleLoss: 1 });
    expect(duel(1, 6, scriptedRng([2, 3]))).toEqual({ bigLoss: 1, singleLoss: 0 });
    expect(duel(1, 6, scriptedRng([4, 4], [0.2]))).toEqual({ bigLoss: 1, singleLoss: 1 });
    expect(duel(1, 6, scriptedRng([4, 4], [0.7]))).toEqual({ bigLoss: 0, singleLoss: 0 });
    // 2v1: the pair uses its better roll
    expect(duel(2, 6, scriptedRng([1, 6, 5]))).toEqual({ bigLoss: 0, singleLoss: 1 });
  });

  it("pairs units in parallel with at most 2v1, excess units idle", () => {
    // 5 attackers vs 2 defenders: 2 duels, both 2v1 (attackers roll 2 dice each)
    const rng = scriptedRng([6, 1, 2, 6, 1, 2]);
    expect(duelExchange(5, 2, 6, rng)).toEqual({ attackerLosses: 0, defenderLosses: 2 });
    // 1 attacker vs 3 defenders: one duel, the defenders' pair rolls 2 dice
    expect(duelExchange(1, 3, 6, scriptedRng([6, 1, 5]))).toEqual({ attackerLosses: 1, defenderLosses: 0 });
  });

  it("matches the expected 1v1 odds with a d6 (41.7% each side wins)", () => {
    const rng = createRng(11);
    let wins = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (duel(1, 6, rng).singleLoss === 1) wins++;
    expect(wins / n).toBeGreaterThan(0.48); // singleLoss covers wins (41.7%) and mutual ties (8.3%)
    expect(wins / n).toBeLessThan(0.52);
  });
});

describe("resolvePlanetBattle", () => {
  const siegeOf = (landed: Record<string, number>): Siege => ({ landed, rotation: [], nextStart: 0 });

  it("stops after exchangesPerRound and leaves the planet contested", () => {
    const siege = siegeOf({ red: 20 });
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 20, siege },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 2 },
      createRng(5)
    );
    expect(res.exchanges).toBe(2);
    expect(res.contested).toBe(true);
    expect(res.ownerId).toBe("green");
    expect(siege.landed.red).toBeGreaterThan(0);
  });

  it("fights to the end with exchangesPerRound 0", () => {
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 10, siege: siegeOf({ red: 10 }) },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 0 },
      createRng(5)
    );
    expect(res.contested).toBe(false);
  });

  it("occupies an undefended planet without an exchange", () => {
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 0, siege: siegeOf({ red: 3 }) },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 2 },
      createRng(1)
    );
    expect(res).toMatchObject({ ownerId: "red", defenders: 3, occupiedUndefended: true, exchanges: 0 });
  });

  it("a mutual wipe leaves the defender owning the planet with 0 units", () => {
    // 1v1 tie, coin says both die
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 1, siege: siegeOf({ red: 1 }) },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 2 },
      scriptedRng([3, 3], [0.1])
    );
    expect(res).toMatchObject({ ownerId: "green", defenders: 0, mutualWipe: true, contested: false });
  });

  it("several attackers: always 1v1, colours take turns, rotation advances per exchange", () => {
    const siege: Siege = { landed: { red: 3, blue: 3 }, rotation: ["red", "blue"], nextStart: 0 };
    // Green 5: duels vs red, blue, red, blue, red. Defenders win every duel (attacker roll 1, defender 6).
    const ints = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 1 : 6));
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 5, siege },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 1 },
      scriptedRng(ints)
    );
    expect(res.byColour.red!.losses).toBe(3);
    expect(res.byColour.blue!.losses).toBe(2);
    expect(siege.landed).toEqual({ blue: 1 });
    expect(res.contested).toBe(true);
  });

  it("several attackers wiping the defenders make the planet neutral, then fight each other", () => {
    const siege: Siege = { landed: { red: 3, blue: 3 }, rotation: ["red", "blue"], nextStart: 0 };
    // Exchange 1: green's single unit loses its duel against red
    const res = resolvePlanetBattle(
      { ownerId: "green", defenders: 1, siege },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 1 },
      scriptedRng([6, 1])
    );
    expect(res.neutralized).toBe(true);
    expect(res.ownerId).toBeNull();
    expect(res.contested).toBe(true);
    expect(res.conquerorId).toBeNull();

    // Next round: red and blue fight; the last colour standing conquers
    const next = resolvePlanetBattle(
      { ownerId: null, defenders: 0, siege },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 0 },
      createRng(9)
    );
    expect(next.conquerorId === "red" || next.conquerorId === "blue" || next.conquerorId === null).toBe(true);
    expect(next.contested).toBe(false);
  });
});

describe("resolveTurn with sieges (DDR-003 §4)", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    siegeBlocksPlanet: true,
    combatModel: "duel",
    dieSides: 6,
    exchangesPerRound: 1,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
    actionsPerPlanet: 2,
  } as GameConfig;

  const state = (): GameState => ({
    round: 1,
    turn: 1,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 30, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 30, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-3", forces: 5, productionRate: 1 },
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
      "player-3": { id: "player-3", name: "P3", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });

  const attack: Record<string, Order[]> = {
    "player-1": [{ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "b", forces: 25 }],
  };

  it("leaves a big battle contested, blocks production there and shows it only to the involved", () => {
    const { nextState, events } = resolveTurn(state(), attack, config, 42);
    expect(nextState.sieges?.b?.landed["player-1"]).toBeGreaterThan(0);
    expect(nextState.planets.b!.ownerId).toBe("player-2");
    expect(events.some((e) => e.type === "PRODUCTION_BLOCKED" && e.planetId === "b")).toBe(true);

    const defenderView = getPlayerView(nextState, "player-2", config);
    expect(defenderView.planets.b!.contested).toBe(true);
    expect(defenderView.planets.b!.landed?.["player-1"]).toBe(nextState.sieges!.b!.landed["player-1"]);
    const attackerView = getPlayerView(nextState, "player-1", config);
    expect(attackerView.planets.b!.forces).toBe(nextState.planets.b!.forces);
    expect(attackerView.planets.b!.contested).toBe(true);
    const outsiderView = getPlayerView(nextState, "player-3", config);
    expect(outsiderView.planets.b!.contested).toBeUndefined();
    expect(outsiderView.planets.b!.landed).toBeUndefined();

    expect(filterEventsForPlayer(events, "player-1").some((e) => e.type === "SIEGE_CONTINUES")).toBe(true);
    expect(filterEventsForPlayer(events, "player-2").some((e) => e.type === "SIEGE_CONTINUES")).toBe(true);
    expect(filterEventsForPlayer(events, "player-3").some((e) => e.type === "SIEGE_CONTINUES")).toBe(false);
  });

  it("rejects GENERATE and SCAN on a contested planet, and reinforcements join the right side", () => {
    const r1 = resolveTurn(state(), attack, config, 42);
    const landedBefore = r1.nextState.sieges!.b!.landed["player-1"]!;
    const defendersBefore = r1.nextState.planets.b!.forces;
    const r2 = resolveTurn(
      r1.nextState,
      {
        "player-1": [{ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "b", forces: 3 }],
        "player-2": [
          { type: "GENERATE", playerId: "player-2", planetId: "b" },
          { type: "SCAN", playerId: "player-2", planetId: "b" },
        ],
      },
      { ...config, exchangesPerRound: 1 },
      43
    );
    const rejected = r2.events.filter((e) => e.type === "ORDER_REJECTED" && e.playerId === "player-2");
    expect(rejected).toHaveLength(2);
    const battle = r2.events.find((e) => e.type === "BATTLE_RESOLVED" && e.playerId === "player-1")!;
    expect(battle.data!.attackingForces).toBe(landedBefore + 3);
    expect(defendersBefore).toBeGreaterThan(0);
  });

  it("keeps a player alive while their only units are landed", () => {
    const s = state();
    s.planets.a!.ownerId = "player-2";
    s.planets.b!.forces = 40;
    s.sieges = { b: { landed: { "player-1": 30 }, rotation: ["player-1"], nextStart: 0 } };
    const r = resolveTurn(s, {}, config, 44);
    expect(r.nextState.sieges?.b?.landed["player-1"]).toBeGreaterThan(0);
    expect(r.nextState.players["player-1"]!.isAlive).toBe(true);
    expect(r.events.some((e) => e.type === "PLAYER_ELIMINATED")).toBe(false);
  });

  it("Classic config (risk, 0 exchanges) never creates sieges", () => {
    const classic = { ...config, combatModel: "risk", exchangesPerRound: 0 } as GameConfig;
    const { nextState } = resolveTurn(state(), attack, classic, 42);
    expect(nextState.sieges).toBeUndefined();
  });

  it("is deterministic for the same seed", () => {
    const a = resolveTurn(state(), attack, config, 77);
    const b = resolveTurn(state(), attack, config, 77);
    expect(a).toEqual(b);
  });
});

describe("retreat (DDR-003 §6)", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    combatModel: "duel",
    dieSides: 6,
    exchangesPerRound: 1,
    retreatHitChance: 0.25,
    retreatCostsAction: false,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
  } as GameConfig;

  const sieged = (): GameState => ({
    round: 3,
    turn: 3,
    planets: {
      a: { id: "a", name: "A", ownerId: null, forces: 0, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 2, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-3", forces: 1, productionRate: 1 },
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
      "player-3": { id: "player-3", name: "P3", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    sieges: { b: { landed: { "player-1": 5 }, rotation: ["player-1"], nextStart: 0 } },
  });

  const retreat = (to: string): Record<string, Order[]> => ({
    "player-1": [{ type: "RETREAT", playerId: "player-1", planetId: "b", toPlanetId: to }],
  });

  it("is free by default even without planets, ends the siege and moves the survivors on", () => {
    const { nextState, events } = resolveTurn(sieged(), retreat("a"), config, 5);
    const ev = events.find((e) => e.type === "RETREAT")!;
    expect(ev).toBeDefined();
    // 2 defenders: at most 2 shots
    expect(ev.data!.lost as number).toBeLessThanOrEqual(2);
    expect(nextState.sieges?.b).toBeUndefined();
    // Survivors occupied the empty neutral planet a
    expect(nextState.planets.a!.ownerId).toBe("player-1");
    // +1 production: the delay setting is 0 here
    expect(nextState.planets.a!.forces).toBe((ev.data!.survivors as number) + 1);
    // Defenders lose nothing to retreat fire
    expect(nextState.planets.b!.forces).toBe(3); // 2 + passive production
    expect(filterEventsForPlayer(events, "player-2").some((e) => e.type === "RETREAT")).toBe(true);
    expect(filterEventsForPlayer(events, "player-3").some((e) => e.type === "RETREAT")).toBe(false);
  });

  it("can retreat into a foreign planet, which is an attack", () => {
    const { events } = resolveTurn(sieged(), retreat("c"), { ...config, retreatHitChance: 0 }, 5);
    expect(events.find((e) => e.type === "RETREAT")!.data!.lost).toBe(0);
    expect(
      events.some((e) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "c")
    ).toBe(true);
  });

  it("uses an action only when retreatCostsAction is on", () => {
    const costly = { ...config, retreatCostsAction: true };
    const { events } = resolveTurn(sieged(), retreat("a"), costly, 5);
    // player-1 owns no planet: budget 0, so the retreat is rejected
    expect(events.some((e) => e.type === "ORDER_REJECTED" && e.playerId === "player-1")).toBe(true);
    expect(events.some((e) => e.type === "RETREAT")).toBe(false);
  });

  it("rejects a retreat without landed forces or without a route", () => {
    const s = sieged();
    const bad: Record<string, Order[]> = {
      "player-3": [{ type: "RETREAT", playerId: "player-3", planetId: "b", toPlanetId: "c" }],
      "player-1": [{ type: "RETREAT", playerId: "player-1", planetId: "b", toPlanetId: "b" }],
    };
    const { events } = resolveTurn(s, bad, config, 5);
    expect(events.filter((e) => e.type === "ORDER_REJECTED")).toHaveLength(2);
  });

  it("the retreat fire hit chance applies per shot", () => {
    const always = resolveTurn(sieged(), retreat("a"), { ...config, retreatHitChance: 1 }, 5);
    expect(always.events.find((e) => e.type === "RETREAT")!.data!.lost).toBe(2);
    expect(always.nextState.planets.a!.forces).toBe(3 + 1);
  });

  it("resolves before departures: units the defender sends away this round still shoot", () => {
    const s = sieged();
    s.planets.b!.forces = 4;
    const orders: Record<string, Order[]> = {
      ...retreat("a"),
      "player-2": [{ type: "SEND_FORCES", playerId: "player-2", planetId: "b", toPlanetId: "c", forces: 3 }],
    };
    const { events } = resolveTurn(s, orders, { ...config, retreatHitChance: 1 }, 5);
    const ev = events.find((e) => e.type === "RETREAT")!;
    // 4 defenders at round start (not the 1 left after the departure) fire 4 shots, all hit
    expect(ev.data!.lost).toBe(4);
    expect(ev.data!.survivors).toBe(1);
    expect(events.some((e) => e.type === "FLEET_DEPARTED" && e.playerId === "player-2")).toBe(true);
    // The retreat comes first in the log as well
    expect(events.findIndex((e) => e.type === "RETREAT")).toBeLessThan(
      events.findIndex((e) => e.type === "FLEET_DEPARTED")
    );
  });
});
