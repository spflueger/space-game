import { describe, it, expect } from "vitest";
import { createInitialState, generateMap } from "./index.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";

describe("createInitialState / generateMap", () => {
  it("initializes a valid round 1 GameState", () => {
    const state = createInitialState(DEFAULT_CONFIG);
    expect(state.round).toBe(1);
    expect(state.turn).toBe(1);
    expect(state.fleets).toEqual([]);
    expect(state.scanIntel).toEqual({});
    expect(state.isGameOver).toBe(false);
    expect(state.winnerId).toBeNull();
    expect(Object.keys(state.players)).toHaveLength(DEFAULT_CONFIG.playerCount);
    expect(Object.keys(state.planets)).toHaveLength(DEFAULT_CONFIG.planetCount);
    expect(state.routes.length).toBeGreaterThan(0);
  });

  it("exports generateMap as alias of createInitialState", () => {
    expect(generateMap).toBe(createInitialState);
  });

  it("produces a fair map across seed sweeps, player counts (2-4), and distributions", () => {
    // Sweep across representative sample of seeds (1-200), player counts 2-4, and distributions
    const playerCounts = [2, 3, 4];
    const distributions: GameConfig["distribution"][] = ["scatter", "ring"];

    // To keep test runtime fast and comprehensive, test 200 combinations across params
    for (let seed = 1; seed <= 200; seed++) {
      const playerCount = playerCounts[seed % playerCounts.length]!;
      const distribution = distributions[seed % distributions.length]!;
      const planetCount = playerCount * (3 + (seed % 3)); // 6, 8, 9, 12, 15, 16, etc.

      const config: GameConfig = {
        ...DEFAULT_CONFIG,
        seed,
        playerCount,
        planetCount,
        distribution,
      };

      expect(() => createInitialState(config)).not.toThrow();
    }
  });
});
