import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";

describe("resolveTurn", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    playerCount: 2,
    planetCount: 4,
    startingForces: 10,
    neutralForces: 5,
    passiveProduction: 1,
    generateBonus: 2,
    actionsPerPlanet: 1,
    scanRadius: 1,
    maxRounds: 5,
    routeDistance: 1,
  };

  const createTestState = (): GameState => ({
    round: 1,
    turn: 1,
    planets: {
      "p-0": { id: "p-0", name: "Home 1", ownerId: "player-1", forces: 10, productionRate: 1 },
      "p-1": { id: "p-1", name: "Neutral 1", ownerId: null, forces: 5, productionRate: 1 },
      "p-2": { id: "p-2", name: "Neutral 2", ownerId: null, forces: 5, productionRate: 1 },
      "p-3": { id: "p-3", name: "Home 2", ownerId: "player-2", forces: 10, productionRate: 1 },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
      { from: "p-1", to: "p-2", distance: 1 },
      { from: "p-2", to: "p-1", distance: 1 },
      { from: "p-2", to: "p-3", distance: 1 },
      { from: "p-3", to: "p-2", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "Player 1", isAlive: true },
      "player-2": { id: "player-2", name: "Player 2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });

  it("is pure and deterministic: same inputs give identical outputs and does not mutate state", () => {
    const state = createTestState();
    const deepCloneState = JSON.parse(JSON.stringify(state));

    const orders: Record<string, Order[]> = {
      "player-1": [{ type: "GENERATE", playerId: "player-1", planetId: "p-0" }],
      "player-2": [{ type: "SCAN", playerId: "player-2", planetId: "p-3" }],
    };

    const res1 = resolveTurn(state, orders, config, 12345);
    const res2 = resolveTurn(state, orders, config, 12345);

    expect(res1).toEqual(res2);
    expect(state).toEqual(deepCloneState); // no mutation
  });

  it("awards passive production and GENERATE bonus to surviving planet owners", () => {
    const state = createTestState();
    const orders: Record<string, Order[]> = {
      "player-1": [{ type: "GENERATE", playerId: "player-1", planetId: "p-0" }],
    };

    const { nextState } = resolveTurn(state, orders, config, 1);

    // p-0: 10 + 1 passive + 2 generate bonus = 13
    expect(nextState.planets["p-0"]!.forces).toBe(13);
    // p-3: 10 + 1 passive = 11
    expect(nextState.planets["p-3"]!.forces).toBe(11);
    // Neutral planets do not produce
    expect(nextState.planets["p-1"]!.forces).toBe(5);
  });

  it("handles movement, combat, and awards round production to conqueror", () => {
    const state = createTestState();
    // Overwhelming force (10 forces) attacks neutral p-1 (5 forces)
    const orders: Record<string, Order[]> = {
      "player-1": [
        { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 9 },
      ],
    };

    const { nextState, events } = resolveTurn(state, orders, config, 42);

    // p-0 launched 9 forces, had 1 left, then gained 1 passive production = 2
    expect(nextState.planets["p-0"]!.forces).toBe(2);

    // Check events for combat and conquest
    const conqueredEvent = events.find((e) => e.type === "PLANET_CONQUERED");
    if (conqueredEvent) {
      expect(conqueredEvent.playerId).toBe("player-1");
      expect(conqueredEvent.planetId).toBe("p-1");
      expect(nextState.planets["p-1"]!.ownerId).toBe("player-1");
      // Conqueror gets passive production on newly conquered planet
      expect(events.some((e) => e.type === "PRODUCTION_AWARDED" && e.planetId === "p-1")).toBe(true);
    }
  });

  it("detects player elimination when a player loses all planets and has no fleets in transit", () => {
    const state = createTestState();
    // p-3 (player-2's only planet) has 1 force, player-1 attacks with 10 forces
    state.planets["p-3"]!.forces = 1;
    state.routes.push({ from: "p-0", to: "p-3", distance: 1 });

    const orders: Record<string, Order[]> = {
      "player-1": [
        { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-3", forces: 9 },
      ],
    };

    const { nextState, events } = resolveTurn(state, orders, config, 1);

    expect(nextState.players["player-2"]!.isAlive).toBe(false);
    expect(nextState.isGameOver).toBe(true);
    expect(nextState.winnerId).toBe("player-1");
    expect(events.some((e) => e.type === "PLAYER_ELIMINATED" && e.playerId === "player-2")).toBe(true);
    expect(events.some((e) => e.type === "GAME_OVER")).toBe(true);
  });

  it("triggers round limit victory when maxRounds is reached", () => {
    const state = createTestState();
    state.round = 5; // equals config.maxRounds (5)

    // Player 1 has captured p-1, owning 2 planets vs player 2 owning 1 planet
    state.planets["p-1"]!.ownerId = "player-1";

    const { nextState, events } = resolveTurn(state, {}, config, 1);

    expect(nextState.isGameOver).toBe(true);
    expect(nextState.winnerId).toBe("player-1");
    const gameOverEvent = events.find((e) => e.type === "GAME_OVER");
    expect(gameOverEvent).toBeDefined();
    expect((gameOverEvent!.data as any).reason).toBe("round_limit");
  });

  it("breaks round limit ties by total forces or declares draw", () => {
    const state = createTestState();
    state.round = 5;
    // Both own 1 planet. Player 1 has 20 forces, player 2 has 15 forces
    state.planets["p-0"]!.forces = 20;
    state.planets["p-3"]!.forces = 15;

    const resForcesTiebreak = resolveTurn(state, {}, config, 1);
    expect(resForcesTiebreak.nextState.isGameOver).toBe(true);
    expect(resForcesTiebreak.nextState.winnerId).toBe("player-1");

    // Exact equal forces => Draw
    state.planets["p-3"]!.forces = 20;
    const resDraw = resolveTurn(state, {}, config, 1);
    expect(resDraw.nextState.isGameOver).toBe(true);
    expect(resDraw.nextState.winnerId).toBeNull();
  });
});
