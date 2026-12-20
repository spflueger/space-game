import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, validateConfig, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import { GALAXY_MAX_SIZE, GALAXY_MIN_SIZE, clusterSector, galaxySizes } from "./clusters.js";
import { generateLayout } from "./layout.js";

const clusters = (over: Partial<GameConfig> = {}): GameConfig => ({ ...DEFAULT_CONFIG, distribution: "clusters", ...over });

describe("galaxySizes (DDR-014 §1.2)", () => {
  it("splits any sector into galaxies of 4–9 planets that add up", () => {
    for (let n = GALAXY_MIN_SIZE; n <= 50; n++) {
      for (let seed = 1; seed <= 5; seed++) {
        const sizes = galaxySizes(n, createRng(seed * 31 + n));
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
        for (const s of sizes) {
          expect(s).toBeGreaterThanOrEqual(GALAXY_MIN_SIZE);
          expect(s).toBeLessThanOrEqual(GALAXY_MAX_SIZE);
        }
      }
    }
  });

  it("makes one small galaxy below 4 planets", () => {
    expect(galaxySizes(2, createRng(1))).toEqual([2]);
    expect(galaxySizes(3, createRng(1))).toEqual([3]);
  });

  it("mixes the sizes across seeds", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) seen.add(galaxySizes(25, createRng(seed)).join(","));
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe("clusterSector (DDR-014 §1.3–1.4)", () => {
  /** Every planet of the map in spacings, from sector 0 and its rotations. */
  const allPlanets = (n: number, players: number, gap: number, hill: boolean, seed: number) => {
    const layout = clusterSector(n, players, gap, hill, createRng(seed));
    const step = (2 * Math.PI) / players;
    return {
      layout,
      points: Array.from({ length: players }, (_, s) =>
        layout.planets.map((p) => ({ x: p.r * Math.cos(p.theta + s * step), y: p.r * Math.sin(p.theta + s * step), g: s * layout.galaxiesPerSector + p.galaxy }))
      ).flat(),
    };
  };

  it("keeps the gap between planets of different galaxies, rotated copies included", () => {
    for (const [players, n] of [[2, 18], [3, 15], [4, 25], [2, 50]] as const) {
      for (const gap of [0, 0.25, 1]) {
        const { points } = allPlanets(n, players, gap, false, 7 + n);
        for (let i = 0; i < points.length; i++) {
          for (let j = i + 1; j < points.length; j++) {
            if (points[i]!.g === points[j]!.g) continue;
            expect(Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y)).toBeGreaterThanOrEqual(gap + 0.5 - 1e-9);
          }
        }
      }
    }
  });

  it("packs galaxies closer with a smaller gap", () => {
    const extent = (gap: number) => Math.max(...clusterSector(25, 4, gap, false, createRng(3)).planets.map((p) => p.r));
    expect(extent(0.25)).toBeLessThan(extent(2));
  });

  it("leaves the centre free for the Hill", () => {
    for (const players of [2, 3, 4]) {
      const { layout } = allPlanets(20, players, 0.25, true, players);
      for (const p of layout.planets) expect(p.r).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("generateLayout with clusters", () => {
  it("is deterministic and symmetric, with each planet's galaxy", () => {
    for (const playerCount of [2, 3, 4]) {
      const config = clusters({ playerCount, planetCount: playerCount * 12, seed: 40 + playerCount });
      const { planets, sectorPlanets } = generateLayout(config);
      expect(generateLayout(config)).toEqual({ planets, sectorPlanets });
      const perSector = new Set(sectorPlanets[0]!.map((id) => planets[id]!.galaxy)).size;
      const step = (2 * Math.PI) / playerCount;
      for (let s = 0; s < playerCount; s++) {
        sectorPlanets[s]!.forEach((id, i) => {
          const p = planets[id]!;
          const base = planets[sectorPlanets[0]![i]!]!;
          // same galaxy index within the sector, own galaxy number per sector
          expect(p.galaxy).toBe(s * perSector + base.galaxy!);
          // position is sector 0's rotated by s sectors
          const bx = base.position!.x - 0.5, by = base.position!.y - 0.5;
          expect(p.position!.x).toBeCloseTo(0.5 + bx * Math.cos(s * step) - by * Math.sin(s * step), 4);
          expect(p.position!.y).toBeCloseTo(0.5 + bx * Math.sin(s * step) + by * Math.cos(s * step), 4);
        });
      }
    }
  });

  it("keeps the home at index 0 of every sector, inside the disk", () => {
    const { planets, sectorPlanets } = generateLayout(clusters({ playerCount: 3, planetCount: 45 }));
    for (let s = 0; s < 3; s++) {
      expect(planets[sectorPlanets[s]![0]!]!.ownerId).toBe(`player-${s + 1}`);
    }
    for (const p of Object.values(planets)) {
      expect(Math.hypot(p.position!.x - 0.5, p.position!.y - 0.5)).toBeLessThanOrEqual(0.45 + 1e-6);
    }
  });

  it("gives no galaxy to the other distributions", () => {
    for (const p of Object.values(generateLayout(DEFAULT_CONFIG).planets)) expect(p.galaxy).toBeUndefined();
  });

  it("stays fast at 100 planets", () => {
    const config = clusters({ playerCount: 4, planetCount: 100 });
    generateLayout(config);
    const start = performance.now();
    for (let i = 0; i < 5; i++) generateLayout({ ...config, seed: i + 1 });
    expect((performance.now() - start) / 5).toBeLessThan(15);
  });
});

describe("validateConfig for clusters", () => {
  it("accepts clusters and a galaxy gap in range", () => {
    expect(validateConfig(clusters({ galaxyGap: 0.5 }))).toEqual([]);
  });

  it("rejects a galaxy gap out of range", () => {
    for (const galaxyGap of [-0.1, 2.5, Number.NaN]) {
      expect(validateConfig(clusters({ galaxyGap })).map((e) => e.field)).toContain("galaxyGap");
    }
  });
});
