import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { DEFAULT_CONFIG, NEW_RULES, CLASSIC_RULES, type GameConfig } from "../config.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** Blockade card (DDR-009 §3) and sieges off by default (DDR-009 §1). */
describe("Blockade (DDR-009 §3)", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    cardMode: "commandDeck",
    combatModel: "risk",
    exchangesPerRound: 0,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
    crossingFleets: "pass",
    sectorBonus: false,
  } as GameConfig;
  const cards = (hand: string[]): PlayerCards => ({
    draw: Array<string>(10).fill("supply"),
    hand,
    discard: [],
    bank: 0,
    offers: [],
    market: [],
    extraDraw: 0,
  });
  const state = (defenders: number): GameState => ({
    round: 2,
    turn: 2,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-2", forces: defenders, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "e", distance: 1 },
      { from: "e", to: "a", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: { "player-1": cards(["blockade", "supply"]), "player-2": cards(["supply"]) },
  });
  const send = (forces: number): Order => ({ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "e", forces });
  const blockade: Order = { type: "PLAY_CARD", playerId: "player-1", planetId: "e", cardId: "blockade", targets: { blockade: "e" } };

  it("is off by default: the New rules fight battles to the end (DDR-009 §1)", () => {
    expect(NEW_RULES.exchangesPerRound).toBe(0);
    expect(CLASSIC_RULES.exchangesPerRound).toBe(0);
  });

  it("needs an enemy planet as target", () => {
    const own: Order = { ...blockade, planetId: "a", targets: { blockade: "a" } } as Order;
    expect(validateOrders(state(30), "player-1", [own], config).rejectedOrders).toHaveLength(1);
    expect(validateOrders(state(30), "player-1", [send(3), blockade], config).rejectedOrders).toEqual([]);
  });

  it("a failed attack of 3+ units stops the planet's production next round", () => {
    const r = resolveTurn(state(30), { "player-1": [send(3), blockade] }, config, 5);
    const e = r.nextState.planets.e!;
    expect(e.ownerId).toBe("player-2");
    expect(e.productionBlockedUntilRound).toBe(3);
    const ev = r.events.find((x) => x.type === "BLOCKADE");
    expect(ev?.playerId).toBe("player-1");
    expect(ev?.data?.visibleTo).toEqual(["player-1", "player-2"]);
    // Next round: no production on E, A still produces
    const forcesBefore = e.forces;
    const next = resolveTurn(r.nextState, {}, config, 6);
    expect(next.nextState.planets.e!.forces).toBe(forcesBefore);
    expect(next.nextState.planets.a!.forces).toBe(r.nextState.planets.a!.forces + 1);
    // The round after, it produces again
    const after = resolveTurn(next.nextState, {}, config, 7);
    expect(after.nextState.planets.e!.forces).toBe(forcesBefore + 1);
  });

  it("is wasted with fewer than 3 attacking units or without an attack", () => {
    for (const orders of [[send(2), blockade], [blockade]]) {
      const r = resolveTurn(state(30), { "player-1": orders }, config, 5);
      expect(r.nextState.planets.e!.productionBlockedUntilRound).toBeUndefined();
      expect(r.events.some((x) => x.type === "BLOCKADE_WASTED")).toBe(true);
    }
  });

  it("does nothing when the attack takes the planet", () => {
    const r = resolveTurn(state(0), { "player-1": [send(5), blockade] }, config, 5);
    expect(r.nextState.planets.e!.ownerId).toBe("player-1");
    expect(r.nextState.planets.e!.productionBlockedUntilRound).toBeUndefined();
    expect(r.events.some((x) => x.type === "BLOCKADE" || x.type === "BLOCKADE_WASTED")).toBe(false);
  });
});
