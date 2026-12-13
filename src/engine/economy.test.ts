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
