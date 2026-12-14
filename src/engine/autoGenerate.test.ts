import { describe, it, expect } from "vitest";
import { autoGenerateOrders } from "./autoGenerate.js";
import { resolveTurn } from "./index.js";
import { CLASSIC_RULES, DEFAULT_CONFIG, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order } from "../types.js";

/** Auto GENERATE from unused actions (DDR-003 §9). */
describe("autoGenerate (DDR-003 §9)", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    ...CLASSIC_RULES,
    actionsPerPlanet: 1,
    maxGeneratePerPlanet: 1,
    autoGenerate: "farthestFromHome",
  };

  // A chain h - a - b - c of player-1's planets (0..3 hops from home h), plus x owned by player-2
  const state = (): GameState => ({
    round: 5,
    turn: 5,
    planets: {
      h: { id: "h", name: "H", ownerId: "player-1", forces: 5, productionRate: 1 },
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-1", forces: 5, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-1", forces: 5, productionRate: 1 },
      x: { id: "x", name: "X", ownerId: "player-2", forces: 5, productionRate: 1 },
    },
    routes: [
      ["h", "a"],
      ["a", "b"],
      ["b", "c"],
      ["c", "x"],
    ].flatMap(([f, t]) => [
      { from: f!, to: t!, distance: 1 },
      { from: t!, to: f!, distance: 1 },
    ]),
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true, homePlanetId: "h" },
      "player-2": { id: "player-2", name: "P2", isAlive: true, homePlanetId: "x" },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });
  const scan = (planetId: string): Order => ({ type: "SCAN", playerId: "player-1", planetId });
  const gen = (planetId: string): Order => ({ type: "GENERATE", playerId: "player-1", planetId });
  const auto = (s: GameState, accepted: Order[], c: Partial<GameConfig> = {}, seed = 1) =>
    autoGenerateOrders(s, "player-1", accepted, { ...config, ...c }, createRng(seed)).map((o) => o.planetId);

  it("spends every unused action at resolve time, logged as auto Generate", () => {
    const { events, nextState } = resolveTurn(state(), {}, config, 3);
    const autoEvents = events.filter((e) => e.type === "GENERATE_APPLIED" && e.data?.auto === true);
    // Both players left all their actions unused
    expect(autoEvents.map((e) => e.planetId).sort()).toEqual(["a", "b", "c", "h", "x"]);
    expect(autoEvents.filter((e) => e.playerId === "player-1")).toHaveLength(4);
    expect(autoEvents[0]!.description).toContain("auto");
    // 5 + 1 passive + 2 Generate on every planet of player-1
    expect(nextState.planets.c!.forces).toBe(8);
  });

  it("only fills the actions that are left, farthest from home first", () => {
    expect(auto(state(), [scan("h"), scan("a")])).toEqual(["c", "b"]);
    expect(auto(state(), [scan("h")])).toEqual(["c", "b", "a"]);
  });

  it("measures from the original home planet, even after it was lost", () => {
    const s = state();
    s.planets.h!.ownerId = "player-2";
    // a is now 1 hop from the lost home h, c is 3 hops: c first
    expect(auto(s, [])).toEqual(["c", "b", "a"]);
  });

  it("respects the Generate cap, counting the player's own Generates", () => {
    // Cap 1: c already has a Generate, so the 2 unused actions go to b and a
    expect(auto(state(), [gen("c"), scan("h")])).toEqual(["b", "a"]);
  });

  it("skips contested and production-blocked planets, and drops what cannot be placed", () => {
    const s = state();
    s.sieges = { c: { landed: { "player-2": 2 }, rotation: ["player-2"], nextStart: 0 } };
    s.planets.b!.productionBlockedUntilRound = 5;
    // 4 actions, only a and h are eligible with cap 1: 2 actions are lost
    expect(auto(s, [])).toEqual(["a", "h"]);
  });

  it("without a cap gives every planet one Generate before stacking", () => {
    const s = state();
    s.planets.h!.ownerId = "player-2";
    s.planets.a!.ownerId = "player-2";
    // player-1 owns b and c: budget 2 with 3 actions per planet = 6
    const out = auto(s, [], { maxGeneratePerPlanet: 0, actionsPerPlanet: 3 });
    expect(out).toEqual(["c", "b", "c", "b", "c", "b"]);
  });

  it("random mode is seeded: same seed, same planets", () => {
    const one = auto(state(), [scan("h"), scan("a")], { autoGenerate: "random" }, 9);
    const two = auto(state(), [scan("h"), scan("a")], { autoGenerate: "random" }, 9);
    expect(one).toEqual(two);
    expect(one).toHaveLength(2);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const p of auto(state(), [scan("h"), scan("a"), scan("b")], { autoGenerate: "random" }, seed)) seen.add(p);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("off keeps today's behaviour: unused actions are lost", () => {
    const off = { ...config, autoGenerate: "off" } as GameConfig;
    expect(auto(state(), [], { autoGenerate: "off" })).toEqual([]);
    const { events } = resolveTurn(state(), {}, off, 3);
    expect(events.some((e) => e.type === "GENERATE_APPLIED")).toBe(false);
  });

  it("does not shift the battle dice", () => {
    const attack: Record<string, Order[]> = {
      "player-2": [{ type: "SEND_FORCES", playerId: "player-2", planetId: "x", toPlanetId: "c", forces: 4 }],
    };
    const battle = (c: GameConfig) =>
      resolveTurn(state(), attack, c, 11).events.find((e) => e.type === "BATTLE_RESOLVED")!.data;
    expect(battle(config)).toEqual(battle({ ...config, autoGenerate: "off" }));
  });
});
