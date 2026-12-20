import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, validateConfig, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import { GALAXY_MAX_SIZE, GALAXY_MIN_SIZE, MAX_LINK_UNITS, clusterSector, clusterSectorSizes, galaxySizes, sectorScore, sectorTier } from "./clusters.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState } from "./index.js";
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
    // Best of 5 runs, so a busy parallel test run does not count
    const times = [1, 2, 3, 4, 5].map((seed) => {
      const start = performance.now();
      generateLayout({ ...config, seed });
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(15);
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

describe("clusters routes (DDR-014 §2)", () => {
  const segmentsCross = (a: P, b: P, c: P, d: P) => {
    const o = (p: P, q: P, r: P) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return o(a, b, c) * o(a, b, d) < -1e-12 && o(c, d, a) * o(c, d, b) < -1e-12;
  };
  type P = { x: number; y: number };
  const maps = () =>
    ([[2, 18], [3, 45], [4, 100], [2, 50]] as const).flatMap(([playerCount, planetCount]) =>
      [1, 2, 3, 4, 5].flatMap((seed) =>
        (["elimination", "hill"] as const).map((victoryCondition) => {
          const config = clusters({ playerCount, planetCount, seed, victoryCondition });
          return { config, state: createInitialState(config) };
        })
      )
    );
  const all = maps();

  it("generates fair, connected maps without crossing routes", () => {
    for (const { state } of all) {
      const pos = (id: string) => state.planets[id]!.position!;
      const normal = state.routes.filter((r) => !r.warp && r.from < r.to);
      const adj = new Map<string, string[]>();
      for (const r of normal) {
        adj.set(r.from, [...(adj.get(r.from) ?? []), r.to]);
        adj.set(r.to, [...(adj.get(r.to) ?? []), r.from]);
      }
      const seen = new Set(["p-0-0"]);
      const queue = ["p-0-0"];
      while (queue.length > 0) for (const n of adj.get(queue.pop()!) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
      expect(seen.size).toBe(Object.keys(state.planets).length);
      const planar = normal.filter((r) => r.from !== "hill" && r.to !== "hill");
      for (let i = 0; i < planar.length; i++) {
        for (let j = i + 1; j < planar.length; j++) {
          const [a, b] = [planar[i]!, planar[j]!];
          if (new Set([a.from, a.to, b.from, b.to]).size < 4) continue;
          expect(segmentsCross(pos(a.from), pos(a.to), pos(b.from), pos(b.to))).toBe(false);
        }
      }
    }
  });

  it("keeps links between galaxies within two Deep Space rounds, apart from rare connecting links", () => {
    let links = 0;
    let over = 0;
    for (const { state } of all) {
      const pos = (id: string) => state.planets[id]!.position!;
      const len = (r: { from: string; to: string }) => Math.hypot(pos(r.from).x - pos(r.to).x, pos(r.from).y - pos(r.to).y);
      const normal = state.routes.filter((r) => !r.warp && r.from < r.to && r.from !== "hill" && r.to !== "hill");
      const intra = normal.filter((r) => state.planets[r.from]!.galaxy === state.planets[r.to]!.galaxy).map(len).sort((a, b) => a - b);
      const unit = intra[Math.floor(intra.length / 2)]!;
      for (const r of normal.filter((r) => state.planets[r.from]!.galaxy !== state.planets[r.to]!.galaxy)) {
        links++;
        if (len(r) > MAX_LINK_UNITS * unit + 1e-9) over++;
      }
    }
    expect(links).toBeGreaterThan(0);
    expect(over / links).toBeLessThan(0.03);
  });

  it("gives capitals at most 4 routes, and 3 or more on almost every map", () => {
    let low = 0;
    let capitals = 0;
    for (const { state, config } of all) {
      for (let s = 0; s < config.playerCount; s++) {
        const degree = state.routes.filter((r) => !r.warp && r.from === `p-${s}-0`).length;
        expect(degree).toBeLessThanOrEqual(4);
        capitals++;
        if (degree < 3) low++;
      }
    }
    expect(low / capitals).toBeLessThan(0.05);
  });

  it("adds more links between galaxies with a higher galaxyLinks range", () => {
    const links = (galaxyLinksMin: number, galaxyLinksMax: number) => {
      const state = createInitialState(clusters({ playerCount: 2, planetCount: 50, seed: 9, galaxyLinksMin, galaxyLinksMax }));
      return state.routes.filter((r) => !r.warp && r.from < r.to && state.planets[r.from]!.galaxy !== state.planets[r.to]!.galaxy).length;
    };
    expect(links(1, 1)).toBeLessThan(links(4, 4));
  });

  it("stays fast at 100 planets", () => {
    // Generous bound like generation.test.ts: the suite runs in parallel (about 6 ms alone)
    const config = clusters({ playerCount: 4, planetCount: 100 });
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      createInitialState({ ...config, seed: i + 1 });
      expect(performance.now() - start).toBeLessThan(1500);
    }
  });

  it("validates the galaxyLinks range", () => {
    expect(validateConfig(clusters({ galaxyLinksMin: 1, galaxyLinksMax: 5 }))).toEqual([]);
    expect(validateConfig(clusters({ galaxyLinksMin: 0 })).map((e) => e.field)).toContain("galaxyLinksMin");
    expect(validateConfig(clusters({ galaxyLinksMax: 6 })).map((e) => e.field)).toContain("galaxyLinksMax");
    expect(validateConfig(clusters({ galaxyLinksMin: 3, galaxyLinksMax: 2 })).map((e) => e.field)).toContain("galaxyLinksMax");
  });
});

describe("clusters sectors and bonus tiers (DDR-014 §3)", () => {
  it("splits any sector into sizes of 2–6 that add up", () => {
    for (let n = 2; n <= 50; n++) {
      for (let seed = 1; seed <= 5; seed++) {
        const sizes = clusterSectorSizes(n, createRng(seed + n * 13));
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
        for (const s of sizes) expect(s >= 2 && s <= 6).toBe(true);
      }
    }
  });

  it("scores planets × galaxies × attack points into tiers 1–3", () => {
    expect(sectorScore(3, 1, 3)).toBe(9);
    expect(sectorTier(9)).toBe(1);
    expect(sectorTier(10)).toBe(2);
    expect(sectorTier(18)).toBe(2);
    expect(sectorTier(19)).toBe(3);
  });

  it("gives every sector of a clusters map a symmetric grouping and a tier from the formula", () => {
    for (const [playerCount, planetCount] of [[2, 18], [3, 45], [4, 100]] as const) {
      const config = clusters({ playerCount, planetCount, seed: 11, victoryCondition: "hill" });
      const state = createInitialState(config);
      const sectors = state.subSectors!.filter((ss) => ss.id !== "core");
      expect(state.subSectors!.find((ss) => ss.id === "core")!.tier).toBeUndefined();
      const perSector = sectors.length / playerCount;
      sectors.forEach((ss, i) => {
        expect(ss.planetIds.length).toBeGreaterThanOrEqual(2);
        expect(ss.planetIds.length).toBeLessThanOrEqual(6);
        // same indexes as the matching sector-0 group
        const base = sectors[i % perSector]!;
        expect(ss.planetIds.map((id) => id.split("-")[2])).toEqual(base.planetIds.map((id) => id.split("-")[2]));
        const members = new Set(ss.planetIds);
        const galaxies = new Set(ss.planetIds.map((id) => state.planets[id]!.galaxy)).size;
        const attack = new Set(state.routes.filter((r) => members.has(r.from) && !members.has(r.to)).map((r) => r.from)).size;
        expect(ss.tier).toBe(sectorTier(sectorScore(members.size, galaxies, attack)));
      });
      expect(new Set(sectors.map((ss) => ss.tier)).size).toBeGreaterThan(1);
    }
  });

  it("shows the tier in the player view, and has no tiers on other maps", () => {
    const config = clusters({ playerCount: 2, planetCount: 24 });
    const view = getPlayerView(createInitialState(config), "player-1", config);
    expect(view.subSectors!.every((ss) => ss.tier !== undefined)).toBe(true);
    expect(createInitialState(DEFAULT_CONFIG).subSectors!.every((ss) => ss.tier === undefined)).toBe(true);
  });
});
