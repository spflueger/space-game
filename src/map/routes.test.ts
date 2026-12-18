import { describe, it, expect } from "vitest";
import { generateLayout } from "./layout.js";
import { generateRoutes, isMapFair } from "./routes.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { Planet, Route } from "../types.js";

describe("generateRoutes and isMapFair", () => {
  it("generates deterministic routes for same seed", () => {
    const layout = generateLayout(DEFAULT_CONFIG);
    const routes1 = generateRoutes(layout.planets, DEFAULT_CONFIG);
    const routes2 = generateRoutes(layout.planets, DEFAULT_CONFIG);
    expect(routes1).toEqual(routes2);

    // Another seed gives another map (the layout differs, the routes follow it)
    const other = { ...DEFAULT_CONFIG, seed: 42 };
    expect(routes1).not.toEqual(generateRoutes(generateLayout(other).planets, other));
  });

  it("produces fair connected maps across various seeds, player counts, and distributions", () => {
    const testCases: Partial<GameConfig>[] = [
      { playerCount: 2, planetCount: 12, distribution: "scatter", seed: 1 },
      { playerCount: 2, planetCount: 12, distribution: "ring", seed: 2 },
      { playerCount: 3, planetCount: 12, distribution: "scatter", seed: 3 },
      { playerCount: 3, planetCount: 15, distribution: "ring", seed: 4 },
      { playerCount: 4, planetCount: 16, distribution: "scatter", seed: 5 },
      { playerCount: 4, planetCount: 16, distribution: "ring", seed: 6 },
      { playerCount: 2, planetCount: 6, extraRoutes: 0, seed: 7 },
      { playerCount: 2, planetCount: 6, extraRoutes: 4, seed: 8 },
    ];

    for (const testCase of testCases) {
      const config: GameConfig = { ...DEFAULT_CONFIG, ...testCase };
      const { planets } = generateLayout(config);
      const routes = generateRoutes(planets, config);

      expect(isMapFair({ planets, routes })).toBe(true);
    }
  });

  it("detects disconnected maps as unfair", () => {
    const planets: Record<string, Planet> = {
      "p-0-0": { id: "p-0-0", name: "H1", ownerId: "player-1", forces: 10, productionRate: 1 },
      "p-0-1": { id: "p-0-1", name: "N1", ownerId: null, forces: 5, productionRate: 1 },
      "p-1-0": { id: "p-1-0", name: "H2", ownerId: "player-2", forces: 10, productionRate: 1 },
      "p-1-1": { id: "p-1-1", name: "N2", ownerId: null, forces: 5, productionRate: 1 },
    };
    // No routes between sector 0 and sector 1
    const routes: Route[] = [
      { from: "p-0-0", to: "p-0-1", distance: 1 },
      { from: "p-0-1", to: "p-0-0", distance: 1 },
      { from: "p-1-0", to: "p-1-1", distance: 1 },
      { from: "p-1-1", to: "p-1-0", distance: 1 },
    ];

    expect(isMapFair({ planets, routes })).toBe(false);
  });

  describe("geometry (sweep over seeds, player counts, planet counts, distributions, extraRoutes)", () => {
    type Pt = { x: number; y: number };
    const orient = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    /** True when the open segments a-b and c-d properly cross (shared endpoints do not count). */
    const crosses = (a: Pt, b: Pt, c: Pt, d: Pt): boolean =>
      orient(a, b, c) * orient(a, b, d) < -1e-12 && orient(c, d, a) * orient(c, d, b) < -1e-12;

    const idealSpacing = (planetCount: number): number => Math.sqrt((Math.PI * 0.45 * 0.45) / planetCount);

    const sweep: GameConfig[] = [];
    for (const distribution of ["scatter", "ring"] as const) {
      for (const playerCount of [2, 3, 4]) {
        for (const perSector of [2, 3, 4, 6, 8]) {
          for (const extraRoutes of [0, 2, 4]) {
            for (let seed = 1; seed <= 10; seed++) {
              sweep.push({
                ...DEFAULT_CONFIG,
                distribution,
                playerCount,
                planetCount: playerCount * perSector,
                extraRoutes,
                seed,
              });
            }
          }
        }
      }
    }

    const build = (config: GameConfig) => {
      const { planets } = generateLayout(config);
      const routes = generateRoutes(planets, config);
      const undirected = routes.filter((r) => r.from < r.to);
      const label = `${config.distribution} players=${config.playerCount} planets=${config.planetCount} extra=${config.extraRoutes} seed=${config.seed}`;
      return { planets, routes, undirected, label };
    };

    it("the crossing check itself detects crossings (guards against a vacuous test)", () => {
      expect(crosses({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 0 })).toBe(true);
      expect(crosses({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(false);
      expect(crosses({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 0 })).toBe(false);
    });

    it("has no crossing routes", () => {
      for (const config of sweep) {
        const { planets, undirected, label } = build(config);
        for (let i = 0; i < undirected.length; i++) {
          for (let j = i + 1; j < undirected.length; j++) {
            const a = undirected[i]!;
            const b = undirected[j]!;
            if (a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to) continue;
            const crossing = crosses(
              planets[a.from]!.position!,
              planets[a.to]!.position!,
              planets[b.from]!.position!,
              planets[b.to]!.position!
            );
            expect(crossing, `${label}: ${a.from}-${a.to} crosses ${b.from}-${b.to}`).toBe(false);
          }
        }
      }
    });

    it("connects every planet to every other planet and leaves none isolated", () => {
      for (const config of sweep) {
        const { planets, routes, label } = build(config);
        const ids = Object.keys(planets);
        const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
        for (const r of routes) adj.get(r.from)!.push(r.to);

        for (const id of ids) {
          expect(adj.get(id)!.length, `${label}: ${id} isolated`).toBeGreaterThanOrEqual(1);
        }
        const seen = new Set<string>([ids[0]!]);
        const stack = [ids[0]!];
        while (stack.length > 0) {
          for (const next of adj.get(stack.pop()!)!) {
            if (!seen.has(next)) {
              seen.add(next);
              stack.push(next);
            }
          }
        }
        expect(seen.size, `${label}: graph not connected`).toBe(ids.length);
        expect(isMapFair({ planets, routes }), `${label}: unfair`).toBe(true);
      }
    });

    it("uses routes of similar length (no cross-map shortcuts)", () => {
      for (const config of sweep) {
        const { planets, undirected, label } = build(config);
        const lengths = undirected.map((r) =>
          Math.hypot(
            planets[r.from]!.position!.x - planets[r.to]!.position!.x,
            planets[r.from]!.position!.y - planets[r.to]!.position!.y
          )
        );
        const sorted = [...lengths].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)]!;
        expect(Math.max(...lengths) / median, `${label}: longest vs median`).toBeLessThanOrEqual(2.2);
        expect(Math.max(...lengths) / idealSpacing(config.planetCount), `${label}: longest vs ideal`).toBeLessThanOrEqual(1.9);
      }
    });

    it("is rotationally symmetric: rotating every route by one sector gives the same route set", () => {
      for (const config of sweep) {
        const { routes, label } = build(config);
        const have = new Set(routes.map((r) => `${r.from}>${r.to}`));
        const rotate = (id: string): string => {
          const [, s, i] = id.split("-");
          return `p-${(Number(s) + 1) % config.playerCount}-${i}`;
        };
        for (const r of routes) {
          expect(have.has(`${rotate(r.from)}>${rotate(r.to)}`), `${label}: ${r.from}>${r.to} not mirrored`).toBe(true);
        }
      }
    });

    it("extraRoutes adds routes on top of the connecting backbone", () => {
      const countAt = (extraRoutes: number): number =>
        build({ ...DEFAULT_CONFIG, planetCount: 20, seed: 4, extraRoutes }).undirected.length;
      const planetCount = 20;
      expect(countAt(0)).toBeGreaterThanOrEqual(planetCount - 1); // at least a spanning tree
      expect(countAt(4)).toBeGreaterThan(countAt(0));
      expect(countAt(2)).toBeGreaterThanOrEqual(countAt(0));
      expect(countAt(2)).toBeLessThanOrEqual(countAt(4));
    });
  });

  it("detects asymmetric maps as unfair", () => {
    // 3 planets in a line: H1 <-> N <-> H2, but H1 is directly connected to N and also extra node
    const planets: Record<string, Planet> = {
      "p-0-0": { id: "p-0-0", name: "H1", ownerId: "player-1", forces: 10, productionRate: 1 },
      "p-0-1": { id: "p-0-1", name: "N1", ownerId: null, forces: 5, productionRate: 1 },
      "p-1-0": { id: "p-1-0", name: "H2", ownerId: "player-2", forces: 10, productionRate: 1 },
    };
    // H1 is connected to N1 and H2, but H2 is only connected to H1
    const routes: Route[] = [
      { from: "p-0-0", to: "p-0-1", distance: 1 },
      { from: "p-0-1", to: "p-0-0", distance: 1 },
      { from: "p-0-0", to: "p-1-0", distance: 1 },
      { from: "p-1-0", to: "p-0-0", distance: 1 },
    ];

    expect(isMapFair({ planets, routes })).toBe(false);
  });
});
