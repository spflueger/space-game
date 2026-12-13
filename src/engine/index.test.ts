import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { getPlayerView } from "./view.js";
import { CLASSIC_RULES, DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";

describe("resolveTurn", () => {
  // These tests cover the Classic rules (DDR-002 dice, no sieges); DDR-003 options are tested in
  // siege.test.ts and economy.test.ts
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    ...CLASSIC_RULES,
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
  describe("last known owner and live scans", () => {
    const fog = { ...config, fogHidesOwnership: true, scanDuration: 2, scanRadius: 2 };
    // player-3 at p-0, player-1 holds p-1 (weak) and p-3, player-2 at p-2 (strong)
    const createThreePlayerState = (): GameState => {
      const base = createTestState();
      return {
        ...base,
        planets: {
          "p-0": { id: "p-0", name: "Home 3", ownerId: "player-3", forces: 50, productionRate: 1 },
          "p-1": { id: "p-1", name: "Outpost 1", ownerId: "player-1", forces: 1, productionRate: 1 },
          "p-2": { id: "p-2", name: "Home 2", ownerId: "player-2", forces: 30, productionRate: 1 },
          "p-3": { id: "p-3", name: "Home 1", ownerId: "player-1", forces: 10, productionRate: 1 },
        },
        players: {
          ...base.players,
          "player-3": { id: "player-3", name: "Player 3", isAlive: true },
        },
      };
    };
    const send = (playerId: string, from: string, to: string, forces: number): Order => ({
      type: "SEND_FORCES",
      playerId,
      planetId: from,
      toPlanetId: to,
      forces,
    });
    const idle = (state: GameState, rounds: number): GameState => {
      let current = state;
      for (let i = 0; i < rounds; i++) {
        current = resolveTurn(current, {}, fog, current.round).nextState;
      }
      return current;
    };
    const lostPlanetView = (state: GameState) => getPlayerView(state, "player-1", fog).planets["p-1"]!;

    it("shows the loser the new owner without forces, and never expires", () => {
      const lost = resolveTurn(createThreePlayerState(), { "player-2": [send("player-2", "p-2", "p-1", 29)] }, fog, 1)
        .nextState;
      expect(lost.planets["p-1"]!.ownerId).toBe("player-2");
      expect(lost.scanIntel["player-1"]?.lastKnownOwners?.["p-1"]).toEqual({ round: 1, ownerId: "player-2" });
      expect(lost.scanIntel["player-1"]?.planets?.["p-1"]).toBeUndefined();
      expect(lostPlanetView(lost)).toMatchObject({ ownerId: "player-2", forces: null });

      // Far beyond scanDuration: still remembered
      expect(lostPlanetView(idle(lost, 5))).toMatchObject({ ownerId: "player-2", forces: null });
    });

    it("stays stale when a third player takes the planet, until newer intel replaces it", () => {
      const lost = resolveTurn(createThreePlayerState(), { "player-2": [send("player-2", "p-2", "p-1", 29)] }, fog, 1)
        .nextState;
      const retaken = resolveTurn(lost, { "player-3": [send("player-3", "p-0", "p-1", 50)] }, fog, 2).nextState;
      expect(retaken.planets["p-1"]!.ownerId).toBe("player-3");
      expect(lostPlanetView(retaken)).toMatchObject({ ownerId: "player-2", forces: null });

      // player-1 scans from p-3 (radius 2 reaches p-1): fresh intel replaces the last known owner
      const scanned = resolveTurn(
        retaken,
        { "player-1": [{ type: "SCAN", playerId: "player-1", planetId: "p-3" }] },
        fog,
        3
      ).nextState;
      expect(scanned.scanIntel["player-1"]?.lastKnownOwners?.["p-1"]).toBeUndefined();
      expect(lostPlanetView(scanned).ownerId).toBe("player-3");
      expect(lostPlanetView(scanned).forces).not.toBeNull();

      // When the scan expires, the owner it showed last stays known; the old snapshot does not come back
      const expired = idle(scanned, 2);
      expect(expired.scanIntel["player-1"]?.planets?.["p-1"]).toBeUndefined();
      expect(lostPlanetView(expired)).toMatchObject({ ownerId: "player-3", forces: null });
    });

    it("replaces the loser's own scan intel and records the final owner after all battles", () => {
      const state = createThreePlayerState();
      // player-1 scanned its own outpost last round
      state.scanIntel = {
        "player-1": {
          round: 0,
          planetForces: { "p-1": 1 },
          planets: { "p-1": { round: 0, forces: 1, ownerId: "player-1" } },
        },
      };
      // player-2 takes p-1 first (seat order), then player-3 takes it from player-2
      const result = resolveTurn(
        state,
        {
          "player-2": [send("player-2", "p-2", "p-1", 5)],
          "player-3": [send("player-3", "p-0", "p-1", 50)],
        },
        fog,
        1
      ).nextState;
      expect(result.planets["p-1"]!.ownerId).toBe("player-3");
      expect(result.scanIntel["player-1"]?.planets?.["p-1"]).toBeUndefined();
      expect(result.scanIntel["player-1"]?.lastKnownOwners?.["p-1"]).toEqual({ round: 1, ownerId: "player-3" });
      // player-2 lost its fresh conquest too, but as an attacker it has full combat intel instead
      expect(result.scanIntel["player-2"]?.lastKnownOwners?.["p-1"]).toBeUndefined();
      expect(result.scanIntel["player-2"]?.planets?.["p-1"]?.ownerId).toBe("player-3");
    });

    it("shows live forces and owner while a scan is active", () => {
      const state = createThreePlayerState();
      // player-2 scans from p-2 (radius 2 covers p-0, p-1, p-3)
      const scanned = resolveTurn(
        state,
        { "player-2": [{ type: "SCAN", playerId: "player-2", planetId: "p-2" }] },
        fog,
        1
      ).nextState;
      const viewP1 = (s: GameState) => getPlayerView(s, "player-2", fog).planets["p-1"]!;
      expect(viewP1(scanned)).toMatchObject({ ownerId: "player-1", forces: 2 });

      // Next round player-3 takes p-1 and player-1 generates at p-3: the active scan shows both
      const next = resolveTurn(
        scanned,
        {
          "player-3": [send("player-3", "p-0", "p-1", 40)],
          "player-1": [{ type: "GENERATE", playerId: "player-1", planetId: "p-3" }],
        },
        fog,
        2
      ).nextState;
      expect(next.planets["p-1"]!.ownerId).toBe("player-3");
      expect(viewP1(next)).toMatchObject({ ownerId: "player-3", forces: next.planets["p-1"]!.forces });
      const homeView = getPlayerView(next, "player-2", fog).planets["p-3"]!;
      expect(homeView.forces).toBe(next.planets["p-3"]!.forces);
      expect(homeView.forces).toBe(14); // 10 + 2x passive + 2 generate
    });

    it("leaves the last owner seen by a scan when it expires, and keeps it indefinitely", () => {
      const scanned = resolveTurn(
        createThreePlayerState(),
        { "player-2": [{ type: "SCAN", playerId: "player-2", planetId: "p-2" }] },
        fog,
        1
      ).nextState;
      // Round 2: player-3 takes p-1 while the scan is active (planning round 2 and 3)
      const taken = resolveTurn(scanned, { "player-3": [send("player-3", "p-0", "p-1", 40)] }, fog, 2).nextState;
      expect(taken.planets["p-1"]!.ownerId).toBe("player-3");
      // Round 3 resolves, the scan expires: the owner seen while planning round 3 is kept
      const expired = idle(taken, 1);
      expect(expired.scanIntel["player-2"]?.planets?.["p-1"]).toBeUndefined();
      expect(expired.scanIntel["player-2"]?.lastKnownOwners?.["p-1"]).toEqual({ round: 3, ownerId: "player-3" });
      const later = idle(expired, 4);
      expect(getPlayerView(later, "player-2", fog).planets["p-1"]).toMatchObject({ ownerId: "player-3", forces: null });
      expect(getPlayerView(later, "player-2", fog).planets["p-0"]).toMatchObject({ ownerId: "player-3", forces: null });
    });

    it("keeps combat intel as a snapshot and leaves its owner when it expires", () => {
      // player-2 attacks player-1's p-3 with too few forces: the defense holds
      const state = createThreePlayerState();
      const fought = resolveTurn(state, { "player-2": [send("player-2", "p-2", "p-3", 1)] }, fog, 1).nextState;
      expect(fought.planets["p-3"]!.ownerId).toBe("player-1");
      const snapshotForces = fought.planets["p-3"]!.forces;
      const p3 = (s: GameState) => getPlayerView(s, "player-2", fog).planets["p-3"]!;
      expect(p3(fought)).toMatchObject({ ownerId: "player-1", forces: snapshotForces });

      // Production grows p-3, but the combat snapshot does not follow it
      const next = idle(fought, 1);
      expect(next.planets["p-3"]!.forces).toBe(snapshotForces + 1);
      expect(p3(next).forces).toBe(snapshotForces);

      // After expiry: owner kept, forces hidden. Planets never seen stay unknown.
      const expired = idle(next, 1);
      expect(p3(expired)).toMatchObject({ ownerId: "player-1", forces: null });
      expect(getPlayerView(expired, "player-2", fog).planets["p-0"]).toMatchObject({ ownerId: null, forces: null });
    });

    it("drops the last known owner when the planet is the player's again", () => {
      const state = createThreePlayerState();
      state.scanIntel = {
        "player-1": { round: 0, planetForces: {}, planets: {}, lastKnownOwners: { "p-1": { round: 0, ownerId: "player-2" } } },
      };
      state.planets["p-1"] = { ...state.planets["p-1"]!, ownerId: "player-1" };
      const next = resolveTurn(state, {}, fog, 1).nextState;
      expect(next.scanIntel["player-1"]?.lastKnownOwners?.["p-1"]).toBeUndefined();
    });
  });
});
