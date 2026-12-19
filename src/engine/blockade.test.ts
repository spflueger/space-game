import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { DEFAULT_CONFIG, NEW_RULES, CLASSIC_RULES, type GameConfig } from "../config.js";
import type { GameState, Order, PlayerCards } from "../types.js";
import { DEFAULT_MARKET_DECK, cardDef } from "./cards.js";

/** Blockade card (DDR-011) and sieges off by default. */
describe("Blockade (DDR-011)", () => {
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
    passiveProduction: 1,
    actionsPerPlanet: 3,
    // Every planet produces (no capital network), so the block is visible in the unit counts
    capitalProductionRadius: -1,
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

  it("sieges are off by default: the New rules fight battles to the end", () => {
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

  it("is a 2-Credit military card with 1 copy in the default market deck (balance pass 2026-12-19)", () => {
    expect(cardDef("blockade")).toMatchObject({ cost: 2, colour: "military", effects: { blockade: 1 } });
    expect(DEFAULT_MARKET_DECK.blockade).toBe(1);
  });

  it("blocks Produce cards on the planet next round", () => {
    const r = resolveTurn(state(30), { "player-1": [send(3), blockade] }, config, 5);
    const s2 = r.nextState;
    s2.cards!["player-2"]!.hand = ["supply"];
    const produce: Order = { type: "PLAY_CARD", playerId: "player-2", planetId: "e", cardId: "supply", targets: { produce: "e" } } as Order;
    const v = validateOrders(s2, "player-2", [produce], config);
    expect(v.rejectedOrders).toHaveLength(1);
    expect(v.rejectedOrders[0]!.reason).toContain("blockaded");
  });
});
