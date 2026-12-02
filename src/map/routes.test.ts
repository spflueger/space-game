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

    const routesDiffSeed = generateRoutes(layout.planets, { ...DEFAULT_CONFIG, seed: 42 });
    expect(routes1).not.toEqual(routesDiffSeed);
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
      { playerCount: 2, planetCount: 6, extraRoutes: 1, seed: 8 },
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

  it("ensures no isolated nodes and bounded edge lengths", () => {
    const config: GameConfig = { ...DEFAULT_CONFIG, playerCount: 3, planetCount: 15 };
    const { planets } = generateLayout(config);
    const routes = generateRoutes(planets, config);

    // Adjacency check
    const degrees: Record<string, number> = {};
    for (const pId of Object.keys(planets)) {
      degrees[pId] = 0;
    }
    for (const r of routes) {
      degrees[r.from] = (degrees[r.from] ?? 0) + 1;
    }

    // Every node must have at least 1 connection (no orphans)
    for (const [id, deg] of Object.entries(degrees)) {
      expect(deg, `planet ${id} should not be isolated`).toBeGreaterThanOrEqual(1);
    }

    // Every edge should connect proximate spatial neighbors (edge lengths < 0.65 in [0, 1] space)
    for (const r of routes) {
      const p1 = planets[r.from]!;
      const p2 = planets[r.to]!;
      const dist = Math.hypot(p1.position!.x - p2.position!.x, p1.position!.y - p2.position!.y);
      expect(dist, `route ${r.from}->${r.to} length should be bounded`).toBeLessThan(0.65);
    }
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
