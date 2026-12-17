import { describe, it, expect } from "vitest";
import {
  DEFAULT_CONFIG,
  MAX_PLANET_COUNT,
  normalizePlanetCount,
  planetCountOptions,
  validateConfig,
  type GameConfig,
} from "./config.js";
import { createInitialState, isMapFair } from "./map/index.js";

describe("planet count options (SPEC §4)", () => {
  it("steps by the player count: 4 players go 20 → 24 → 28 → 32", () => {
    const four = planetCountOptions(4);
    expect(four.slice(four.indexOf(20), four.indexOf(20) + 4)).toEqual([20, 24, 28, 32]);
    expect(four).not.toContain(21);
    expect(four).not.toContain(22);
    expect(planetCountOptions(3).slice(0, 4)).toEqual([6, 9, 12, 15]);
    expect(planetCountOptions(2).slice(0, 4)).toEqual([4, 6, 8, 10]);
  });

  it("offers only multiples of the player count, up to the 100-planet limit", () => {
    for (const players of [2, 3, 4]) {
      const options = planetCountOptions(players);
      expect(options.every((n) => n % players === 0)).toBe(true);
      expect(Math.max(...options)).toBe(Math.floor(MAX_PLANET_COUNT / players) * players);
      expect(Math.min(...options)).toBe(players * 2);
    }
  });

  it("normalizes any value to the closest valid count", () => {
    expect(normalizePlanetCount(21, 4)).toBe(20);
    expect(normalizePlanetCount(22, 4)).toBe(24); // tie rounds up
    expect(normalizePlanetCount(23, 4)).toBe(24);
    expect(normalizePlanetCount(13, 3)).toBe(12);
    expect(normalizePlanetCount(13, 2)).toBe(14);
    expect(normalizePlanetCount(101, 3)).toBe(99);
    expect(normalizePlanetCount(500, 4)).toBe(100);
    expect(normalizePlanetCount(1, 4)).toBe(8);
    expect(normalizePlanetCount(Number.NaN, 2)).toBe(4);
    for (const players of [2, 3, 4]) {
      for (let n = -5; n <= 120; n++) {
        expect(planetCountOptions(players)).toContain(normalizePlanetCount(n, players));
      }
    }
  });

  it("validation rejects counts that are not multiples or outside the limits", () => {
    const errorsFor = (playerCount: number, planetCount: number) =>
      validateConfig({ ...DEFAULT_CONFIG, playerCount, planetCount }).filter((e) => e.field === "planetCount");
    expect(errorsFor(4, 21)).toHaveLength(1);
    expect(errorsFor(4, 100)).toHaveLength(0);
    expect(errorsFor(3, 99)).toHaveLength(0);
    expect(errorsFor(2, 102)).toHaveLength(1);
    expect(errorsFor(4, 104)).toHaveLength(1);
    expect(errorsFor(4, 4)).toHaveLength(1);
    expect(errorsFor(2, 4)).toHaveLength(0);
  });

  it("matchType must be casual or competitive", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, matchType: "ranked" as GameConfig["matchType"] })).toEqual([
      { field: "matchType", message: "matchType must be 'casual' or 'competitive'" },
    ]);
    expect(DEFAULT_CONFIG.matchType).toBe("casual");
  });
});

describe("map generation up to the planet limit", () => {
  it("generates fair, symmetric maps for the largest count of every player count and layout", () => {
    for (const playerCount of [2, 3, 4]) {
      const planetCount = Math.max(...planetCountOptions(playerCount));
      for (const distribution of ["scatter", "ring"] as const) {
        for (const victoryCondition of ["elimination", "hill"] as const) {
          for (const seed of [1, 2, 3]) {
            const config: GameConfig = { ...DEFAULT_CONFIG, playerCount, planetCount, distribution, victoryCondition, seed };
            const started = performance.now();
            const state = createInitialState(config);
            expect(performance.now() - started).toBeLessThan(1000);
            const sectorPlanets = Object.values(state.planets).filter((p) => p.sector !== undefined && p.id !== "hill");
            expect(sectorPlanets.length).toBe(planetCount);
            for (let s = 0; s < playerCount; s++) {
              expect(sectorPlanets.filter((p) => p.sector === s)).toHaveLength(planetCount / playerCount);
            }
            expect(isMapFair(state)).toBe(true);
          }
        }
      }
    }
  });
});

