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
  describe("action events (battle log)", () => {
    const logConfig: GameConfig = { ...config, actionsPerPlanet: 3 };

    it("logs a stacked GENERATE as one event per planet, attributed to the actor", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-1": [
          { type: "GENERATE", playerId: "player-1", planetId: "p-0" },
          { type: "GENERATE", playerId: "player-1", planetId: "p-0" },
        ],
      };

      const { events } = resolveTurn(state, orders, logConfig, 1);
      const generate = events.filter((e) => e.type === "GENERATE_APPLIED");

      expect(generate).toHaveLength(1);
      expect(generate[0]!.playerId).toBe("player-1");
      expect(generate[0]!.planetId).toBe("p-0");
      expect(generate[0]!.data).toEqual({ count: 2, forces: 4 });
      expect(generate[0]!.description).toBe("Player 1 generated +4 forces at Home 1 (x2)");
    });

    it("logs a single GENERATE without a stack suffix", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-2": [{ type: "GENERATE", playerId: "player-2", planetId: "p-3" }],
      };

      const { events } = resolveTurn(state, orders, logConfig, 1);
      const generate = events.find((e) => e.type === "GENERATE_APPLIED");

      expect(generate!.playerId).toBe("player-2");
      expect(generate!.description).toBe("Player 2 generated +2 forces at Home 2");
    });

    it("logs GENERATE and SCAN on a planet lost this round as void", () => {
      const state = createTestState();
      // Player 2 holds an empty p-1. Player 1 occupies it while player 2 orders actions there.
      state.planets["p-1"]!.ownerId = "player-2";
      state.planets["p-1"]!.forces = 0;
      const orders: Record<string, Order[]> = {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 5 },
          { type: "SCAN", playerId: "player-1", planetId: "p-0" },
        ],
        "player-2": [
          { type: "GENERATE", playerId: "player-2", planetId: "p-1" },
          { type: "SCAN", playerId: "player-2", planetId: "p-1" },
        ],
      };

      const { events, nextState } = resolveTurn(state, orders, logConfig, 1);
      expect(nextState.planets["p-1"]!.ownerId).toBe("player-1");

      const voidGenerate = events.find((e) => e.type === "GENERATE_VOID");
      expect(voidGenerate!.playerId).toBe("player-2");
      expect(voidGenerate!.planetId).toBe("p-1");
      expect(events.some((e) => e.type === "GENERATE_APPLIED")).toBe(false);

      const voidScan = events.find((e) => e.type === "SCAN_VOID");
      expect(voidScan!.playerId).toBe("player-2");
      expect(voidScan!.planetId).toBe("p-1");

      const okScan = events.filter((e) => e.type === "SCAN_PERFORMED");
      expect(okScan).toHaveLength(1);
      expect(okScan[0]!.playerId).toBe("player-1");
      expect(okScan[0]!.description).toBe("Player 1 scanned from Home 1 (radius 1)");
    });

    it("attributes battles and conquests to the attacker", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 9 },
        ],
      };

      const { events } = resolveTurn(state, orders, logConfig, 42);
      const battle = events.find((e) => e.type === "BATTLE_RESOLVED");

      expect(battle).toBeDefined();
      expect(battle!.playerId).toBe("player-1");
      expect(battle!.planetId).toBe("p-1");
      expect(battle!.data).toMatchObject({ attackerId: "player-1", defenderId: null, attackingForces: 9 });
      expect(battle!.description).toContain("Player 1 attacked Neutral 1 (Neutral)");
      // No survivors: that would leak the defender's remaining forces.
      expect(battle!.description).not.toMatch(/remaining|survivor/i);
      expect(battle!.data).not.toHaveProperty("survivingForces");

      for (const e of events.filter((ev) => ev.type === "PLANET_CONQUERED")) {
        expect(e.playerId).toBe("player-1");
      }
    });

    it("records where an attack came from, so a defender can see it", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 9 },
        ],
      };

      const { events } = resolveTurn(state, orders, logConfig, 42);
      const battle = events.find((e) => e.type === "BATTLE_RESOLVED");
      expect(battle!.data).toMatchObject({ origins: { "p-0": 9 } });
      const conquest = events.find((e) => e.type === "PLANET_CONQUERED");
      if (conquest) expect(conquest.data).toMatchObject({ attackerId: "player-1", previousOwnerId: null });
    });

    it("describes actions with player and planet names instead of ids", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 9 },
        ],
        "player-2": [{ type: "GENERATE", playerId: "player-2", planetId: "p-3" }],
      };

      const { events } = resolveTurn(state, orders, logConfig, 42);
      expect(events.length).toBeGreaterThan(4);

      for (const e of events) {
        expect(e.description).not.toMatch(/\bp-\d+\b/);
        expect(e.description).not.toMatch(/\bplayer-\d+\b/);
      }
      const departed = events.find((e) => e.type === "FLEET_DEPARTED");
      expect(departed!.description).toBe("Player 1 dispatched 9 forces from Home 1 to Neutral 1");
    });

    it("every action event of a round has an actor, except game-level events", () => {
      const state = createTestState();
      const orders: Record<string, Order[]> = {
        "player-1": [{ type: "SCAN", playerId: "player-1", planetId: "p-0" }],
        "player-2": [{ type: "GENERATE", playerId: "player-2", planetId: "p-3" }],
      };
      const { events } = resolveTurn(state, orders, logConfig, 1);
      for (const e of events) {
        if (e.type !== "GAME_OVER") {
          expect(e.playerId, e.type).toBeDefined();
        }
      }
    });

    it("gathers combat intel for attackers and expires intel after scanDuration rounds", () => {
      const state = createTestState();
      // Player 1 sends 1 force from p-0 to attack p-1 (neutral, 5 forces)
      // Fleet arrives immediately (distance 1, routeDistance 1)
      const attackOrders: Record<string, Order[]> = {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 1 },
        ],
      };
      const configWithDuration = { ...config, scanDuration: 2 };

      // Round 1 resolves: battle occurs, player 1 loses the 1 force, neutral defense holds
      const r1 = resolveTurn(state, attackOrders, configWithDuration, 1);
      expect(r1.nextState.round).toBe(2);
      // Player 1 fought on p-1, so they have combat intel on p-1!
      const p1Intel = r1.nextState.scanIntel["player-1"];
      expect(p1Intel).toBeDefined();
      expect(p1Intel?.planets?.["p-1"]).toBeDefined();
      expect(p1Intel?.planets?.["p-1"]?.round).toBe(1);
      expect(p1Intel?.planetForces["p-1"]).toBeDefined();

      // Round 2: no orders, advances to Round 3.
      // scanDuration is 2: intel from round 1 is still visible while planning round 3
      const r2 = resolveTurn(r1.nextState, {}, configWithDuration, 2);
      expect(r2.nextState.round).toBe(3);
      expect(r2.nextState.scanIntel["player-1"]?.planets?.["p-1"]?.round).toBe(1);

      // Round 3: no orders, advances to Round 4. Two planning rounds have passed -> intel EXPIRES
      const r3 = resolveTurn(r2.nextState, {}, configWithDuration, 3);
      expect(r3.nextState.round).toBe(4);
      const expiredIntel = r3.nextState.scanIntel["player-1"]?.planets?.["p-1"];
      expect(expiredIntel).toBeUndefined();
    });

    it("keeps scan intel for exactly scanDuration planning rounds", () => {
      const state = createTestState();
      const scanOrders: Record<string, Order[]> = {
        "player-1": [{ type: "SCAN", playerId: "player-1", planetId: "p-0" }],
      };
      for (const scanDuration of [1, 2, 3]) {
        const cfg = { ...config, scanDuration };
        let current = resolveTurn(state, scanOrders, cfg, 1).nextState;
        let visibleRounds = 0;
        while (current.scanIntel["player-1"]?.planets?.["p-1"]) {
          visibleRounds++;
          current = resolveTurn(current, {}, cfg, current.round).nextState;
        }
        expect(visibleRounds, `scanDuration ${scanDuration}`).toBe(scanDuration);
      }
    });
  });
});
