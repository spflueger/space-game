import { describe, it, expect } from "vitest";
import { createInitialState } from "./index.js";
import { generateLayout } from "./layout.js";
import {
  CAPITAL_MAX_ROUTES,
  CAPITAL_MIN_ROUTES,
  MAX_WARP_PLANETS_PER_PLAYER,
  WARP_MIN_HOME_DISTANCE,
  addWarpRoutes,
  generateRoutes,
  isMapFair,
  normalAdjacency,
  warpCandidateIndexes,
} from "./routes.js";
import { CAPITAL_PLACEMENTS, DEFAULT_CONFIG, planetCountOptions, type CapitalPlacement, type GameConfig } from "../config.js";
import type { GameState, Planet, Route } from "../types.js";

/**
 * Balanced map generation (SPEC §4): dead-end Warp planets, capital placement, capital links,
 * extra route groups, and validation across 2–4 players up to 100 planets.
 */

const sectorOf = (id: string) => Number(id.split("-")[1]);
const indexOf = (id: string) => Number(id.split("-")[2]);
const rotate = (id: string, players: number, by = 1) => (/^p-\d+-\d+$/.test(id) ? `p-${(sectorOf(id) + by) % players}-${indexOf(id)}` : id);

/** BFS steps over the given undirected adjacency. */
function steps(adj: Map<string, Set<string>>, from: string): Map<string, number> {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    for (const n of adj.get(queue[i]!) ?? []) {
      if (!dist.has(n)) {
        dist.set(n, dist.get(queue[i]!)! + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

/** Every structural check of a generated map; returns the list of problems (empty = balanced). */
function mapProblems(state: GameState, config: GameConfig): string[] {
  const problems: string[] = [];
  const players = config.playerCount;
  const ids = Object.keys(state.planets);
  const sectorIds = ids.filter((id) => id !== "hill");
  if (sectorIds.length !== config.planetCount) problems.push(`planet count ${sectorIds.length}`);
  for (let s = 0; s < players; s++) {
    if (sectorIds.filter((id) => sectorOf(id) === s).length !== config.planetCount / players) problems.push(`sector ${s} size`);
  }
  // Position symmetry: rotating sector s by one sector angle gives sector s+1
  const angle = (2 * Math.PI) / players;
  for (const id of sectorIds) {
    const p = state.planets[id]!.position!;
    const q = state.planets[rotate(id, players)]!.position!;
    const x = 0.5 + (p.x - 0.5) * Math.cos(angle) - (p.y - 0.5) * Math.sin(angle);
    const y = 0.5 + (p.x - 0.5) * Math.sin(angle) + (p.y - 0.5) * Math.cos(angle);
    if (Math.hypot(x - q.x, y - q.y) > 1e-4) problems.push(`${id} not rotated`);
  }
  // Route symmetry (normal, extra and Warp alike), no duplicates
  const keys = state.routes.map((r) => `${r.from}>${r.to}${r.warp ? "~" : ""}`);
  if (new Set(keys).size !== keys.length) problems.push("duplicate route");
  const have = new Set(keys);
  for (const r of state.routes) {
    if (!have.has(`${rotate(r.from, players)}>${rotate(r.to, players)}${r.warp ? "~" : ""}`)) problems.push(`${r.from}>${r.to} not symmetric`);
    if (!have.has(`${r.to}>${r.from}${r.warp ? "~" : ""}`)) problems.push(`${r.from}>${r.to} one-way`);
  }
  // Reachability over normal routes alone, and fairness of the whole graph
  const adj = normalAdjacency(ids, state.routes);
  if (steps(adj, ids[0]!).size !== ids.length) problems.push("not connected");
  if (!isMapFair(state)) problems.push("unfair");
  // Warp: dead ends only, at most 2 per player, linked to their own group, away from capitals
  const homes = sectorIds.filter((id) => indexOf(id) === 0);
  const warps = sectorIds.filter((id) => state.planets[id]!.warp);
  if (warps.length > MAX_WARP_PLANETS_PER_PLAYER * players) problems.push(`${warps.length} Warp planets`);
  for (let s = 0; s < players; s++) {
    if (warps.filter((id) => sectorOf(id) === s).length > MAX_WARP_PLANETS_PER_PLAYER) problems.push(`sector ${s} Warp limit`);
  }
  for (const id of warps) {
    if (adj.get(id)!.size !== 1) problems.push(`${id} Warp but not a dead end`);
    for (const h of homes) if ((steps(adj, h).get(id) ?? 99) < WARP_MIN_HOME_DISTANCE) problems.push(`${id} too close to ${h}`);
  }
  for (const r of state.routes.filter((r) => r.warp)) {
    if (!state.planets[r.from]!.warp || !state.planets[r.to]!.warp) problems.push(`${r.from}~${r.to} not between Warp planets`);
    if (indexOf(r.from) !== indexOf(r.to)) problems.push(`${r.from}~${r.to} links two groups`);
    if (homes.includes(r.to)) problems.push(`${r.from}~${r.to} lands on a capital`);
  }
  // Capitals: never linked directly, the same route count for everyone
  for (const h of homes) {
    for (const n of adj.get(h)!) if (homes.includes(n)) problems.push(`${h}-${n} capitals linked`);
    if (adj.get(h)!.size !== adj.get(homes[0]!)!.size) problems.push(`${h} route count differs`);
  }
  return problems;
}

const build = (over: Partial<GameConfig>): { state: GameState; config: GameConfig } => {
  const config = { ...DEFAULT_CONFIG, ...over } as GameConfig;
  return { state: createInitialState(config), config };
};

describe("dead-end Warp planets", () => {
  /** A small hand-made symmetric map: two sectors, each a line home - a - b with c hanging off a */
  const handMade = (): { planets: Record<string, Planet>; routes: Route[] } => {
    const planets: Record<string, Planet> = {};
    const routes: Route[] = [];
    const link = (a: string, b: string) => routes.push({ from: a, to: b, distance: 1 }, { from: b, to: a, distance: 1 });
    for (const s of [0, 1]) {
      for (let i = 0; i < 6; i++) {
        planets[`p-${s}-${i}`] = { id: `p-${s}-${i}`, name: `${s}${i}`, ownerId: i === 0 ? `player-${s + 1}` : null, forces: 5, productionRate: 1, sector: s };
      }
      link(`p-${s}-0`, `p-${s}-1`);
      link(`p-${s}-1`, `p-${s}-2`);
      link(`p-${s}-2`, `p-${s}-3`); // 3: dead end 3 steps from home
      link(`p-${s}-2`, `p-${s}-4`); // 4: dead end 3 steps from home
      link(`p-${s}-0`, `p-${s}-5`); // 5: dead end next to the home: never a Warp planet
    }
    link("p-0-1", "p-1-1");
    return { planets, routes };
  };

  it("detects dead ends by normal routes and converts them into linked Warp planets", () => {
    const { planets, routes } = handMade();
    expect(warpCandidateIndexes(Object.keys(planets), routes, 2)).toEqual([3, 4]);
    const warpIds = addWarpRoutes(planets, routes, { playerCount: 2, routeDistance: 1 });
    expect(warpIds).toEqual(["p-0-3", "p-0-4", "p-1-3", "p-1-4"]);
    expect(planets["p-0-5"]!.warp).toBeUndefined();
    const warpRoutes = routes.filter((r) => r.warp).map((r) => `${r.from}>${r.to}`).sort();
    expect(warpRoutes).toEqual(["p-0-3>p-1-3", "p-0-4>p-1-4", "p-1-3>p-0-3", "p-1-4>p-0-4"]);
    // Warp routes are not normal connections: the dead ends stay dead ends
    expect(warpCandidateIndexes(Object.keys(planets), routes, 2)).toEqual([3, 4]);
  });

  it("keeps at most 2 Warp planets per player (4, 6, 8 for 2, 3, 4 players)", () => {
    for (const playerCount of [2, 3, 4]) {
      let most = 0;
      for (const perSector of [4, 6, 10, 16, 25]) {
        if (playerCount * perSector > 100) continue;
        for (let seed = 1; seed <= 12; seed++) {
          for (const extraRoutes of [0, 4]) {
            const { state } = build({ playerCount, planetCount: playerCount * perSector, seed, extraRoutes, distribution: seed % 2 ? "scatter" : "ring" });
            const warps = Object.values(state.planets).filter((p) => p.warp).length;
            expect(warps).toBeLessThanOrEqual(MAX_WARP_PLANETS_PER_PLAYER * playerCount);
            expect(warps % playerCount).toBe(0);
            most = Math.max(most, warps);
          }
        }
      }
      // The limit is reached on some maps, so the cap is what holds them back
      expect(most).toBe(MAX_WARP_PLANETS_PER_PLAYER * playerCount);
    }
  });

  it("repairs extra dead ends with short symmetric links, so only Warp planets are dead ends", () => {
    let repaired = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const config = { ...DEFAULT_CONFIG, planetCount: 24, seed, extraRoutes: 0 } as GameConfig;
      const { planets } = generateLayout(config);
      const routes = generateRoutes(planets, config);
      const adj = normalAdjacency(Object.keys(planets), routes);
      const deadEnds = Object.keys(planets).filter((id) => adj.get(id)!.size === 1);
      const kept = new Set(warpCandidateIndexes(Object.keys(planets), routes, 2));
      expect(deadEnds.every((id) => kept.has(indexOf(id))), `seed ${seed}`).toBe(true);
      // A spanning tree of 24 planets alone would leave many more dead ends
      repaired += routes.length / 2 - 23;
    }
    expect(repaired).toBeGreaterThan(30);
  });

  it("builds symmetric Warp groups: a pair for 2 players, a ring through every sector for 3–4", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { state } = build({ playerCount, planetCount: playerCount * 8, seed });
        const warps = Object.values(state.planets).filter((p) => p.warp);
        for (const w of warps) {
          const targets = state.routes.filter((r) => r.warp && r.from === w.id).map((r) => sectorOf(r.to)).sort();
          const expected = playerCount === 2 ? [1 - sectorOf(w.id)] : [(sectorOf(w.id) + playerCount - 1) % playerCount, (sectorOf(w.id) + 1) % playerCount].sort();
          expect(targets, `${playerCount}p seed ${seed} ${w.id}`).toEqual(expected);
        }
      }
    }
  });

  it("never lands a Warp jump next to a starting capital", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { state } = build({ playerCount, planetCount: playerCount * 6, seed, capitalPlacement: CAPITAL_PLACEMENTS[seed % 4] });
        const adj = normalAdjacency(Object.keys(state.planets), state.routes);
        for (const r of state.routes.filter((x) => x.warp)) {
          for (const n of adj.get(r.to)!) expect(indexOf(n), `${r.to} next to a capital`).not.toBe(0);
        }
      }
    }
  });
});

describe("capital placement", () => {
  const radius = (p: Planet) => Math.hypot(p.position!.x - 0.5, p.position!.y - 0.5);
  /** Distance from the centre of the sector-0 capital relative to the farthest planet */
  const relativeRadius = (placement: CapitalPlacement, seed: number, distribution: GameConfig["distribution"] = "scatter") => {
    const { state } = build({ capitalPlacement: placement, seed, planetCount: 24, distribution });
    const all = Object.values(state.planets).map(radius);
    return radius(state.planets["p-0-0"]!) / Math.max(...all);
  };

  it("puts the capitals at the outer edge, on an inner ring or near the centre", () => {
    for (let seed = 1; seed <= 10; seed++) {
      for (const distribution of ["scatter", "ring"] as const) {
        const outer = relativeRadius("outerEdge", seed, distribution);
        const inner = relativeRadius("innerRing", seed, distribution);
        const center = relativeRadius("nearCenter", seed, distribution);
        expect(outer, `seed ${seed} ${distribution}`).toBeGreaterThan(0.8);
        expect(outer).toBeGreaterThan(inner);
        expect(center).toBeLessThan(0.55);
        // The ring layout snaps to its rings: with few rings, Inner Ring and Near Center may share one
        if (distribution === "scatter") expect(inner).toBeGreaterThan(center);
        else expect(inner).toBeGreaterThanOrEqual(center);
      }
    }
  });

  it("Inner Ring is the default", () => {
    expect(DEFAULT_CONFIG.capitalPlacement).toBe("innerRing");
    expect(createInitialState(DEFAULT_CONFIG)).toEqual(createInitialState({ ...DEFAULT_CONFIG, capitalPlacement: "innerRing" }));
  });

  it("Random Symmetric varies with the seed but is the same for every player and reproducible", () => {
    const radii = new Set<number>();
    for (let seed = 1; seed <= 8; seed++) {
      const { state, config } = build({ capitalPlacement: "randomSymmetric", seed, playerCount: 3, planetCount: 18 });
      radii.add(Math.round(radius(state.planets["p-0-0"]!) * 1000));
      expect(mapProblems(state, config)).toEqual([]);
      expect(createInitialState(config)).toEqual(state);
    }
    expect(radii.size).toBeGreaterThan(4);
  });

  it("gives every capital 3–4 normal routes in different directions, the same for all players", () => {
    let maps = 0;
    let wide = 0;
    for (const capitalPlacement of CAPITAL_PLACEMENTS) {
      for (const playerCount of [2, 3, 4]) {
        for (const perSector of [6, 8, 12]) {
          for (let seed = 1; seed <= 8; seed++) {
            for (const distribution of ["scatter", "ring"] as const) {
              const { state } = build({ capitalPlacement, playerCount, planetCount: playerCount * perSector, seed, distribution });
              const label = `${capitalPlacement} ${playerCount}p ${perSector}/sector seed ${seed} ${distribution}`;
              const adj = normalAdjacency(Object.keys(state.planets), state.routes);
              const home = state.planets["p-0-0"]!.position!;
              const neighbours = [...adj.get("p-0-0")!];
              expect(neighbours.length, label).toBeGreaterThanOrEqual(CAPITAL_MIN_ROUTES);
              expect(neighbours.length, label).toBeLessThanOrEqual(CAPITAL_MAX_ROUTES);
              // Not a single corridor: the routes leave in clearly different directions
              const angles = neighbours.map((n) => {
                const p = state.planets[n]!.position!;
                return Math.atan2(p.y - home.y, p.x - home.x);
              });
              const spread = Math.max(...angles.flatMap((a) => angles.map((b) => Math.min(Math.abs(a - b), 2 * Math.PI - Math.abs(a - b)))));
              expect(spread, label).toBeGreaterThan(Math.PI / 3);
              maps++;
              if (spread >= Math.PI / 2) wide++;
            }
          }
        }
      }
    }
    // Nearly always at least a right angle; a rare outer-edge capital keeps 4 close backbone routes
    expect(wide / maps).toBeGreaterThan(0.99);
  });

  it("starts every player alike: equal connectivity, equal distances, capitals well apart", () => {
    for (const capitalPlacement of CAPITAL_PLACEMENTS) {
      for (const playerCount of [2, 3, 4]) {
        for (let seed = 1; seed <= 6; seed++) {
          const { state, config } = build({ capitalPlacement, playerCount, planetCount: playerCount * 6, seed });
          const label = `${capitalPlacement} ${playerCount}p seed ${seed}`;
          expect(mapProblems(state, config), label).toEqual([]);
          const adj = normalAdjacency(Object.keys(state.planets), state.routes);
          const homes = Array.from({ length: playerCount }, (_, s) => `p-${s}-0`);
          // Room for early expansion: another capital is at least 3 normal steps away
          for (const h of homes) {
            const d = steps(adj, h);
            for (const other of homes) if (other !== h) expect(d.get(other)!, label).toBeGreaterThanOrEqual(3);
          }
        }
      }
    }
  });
});

describe("extra route groups", () => {
  it("adds 0–4 symmetric groups of short, local, non-duplicate routes", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 10; seed++) {
        const counts = [0, 1, 2, 3, 4].map((extraRoutes) => {
          const { state, config } = build({ playerCount, planetCount: playerCount * 10, seed, extraRoutes });
          expect(mapProblems(state, config), `${playerCount}p seed ${seed} extra ${extraRoutes}`).toEqual([]);
          const extra = state.routes.filter((r) => r.extra && r.from < r.to);
          // One group = one route per sector (a 2-player group through the centre may coincide)
          expect(extra.length % playerCount === 0 || playerCount === 2).toBe(true);
          return extra.length / playerCount;
        });
        expect(counts[0]).toBe(0);
        for (let i = 1; i < counts.length; i++) expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
        expect(counts[4]!).toBeLessThanOrEqual(4);
        expect(counts[4]!).toBeGreaterThan(0);
      }
    }
  });

  it("does not remove the Warp planets the map would have without extra routes", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 20; seed++) {
        const warps = (extraRoutes: number) =>
          Object.values(build({ playerCount, planetCount: playerCount * 9, seed, extraRoutes }).state.planets)
            .filter((p) => p.warp)
            .map((p) => p.id)
            .sort();
        expect(warps(4), `${playerCount}p seed ${seed}`).toEqual(warps(0));
      }
    }
  });

  it("links nearby planets only, never across the map", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { state } = build({ planetCount: 30, seed, extraRoutes: 4 });
      const len = (r: Route) => {
        const a = state.planets[r.from]!.position!;
        const b = state.planets[r.to]!.position!;
        return Math.hypot(a.x - b.x, a.y - b.y);
      };
      const normal = state.routes.filter((r) => !r.warp && !r.extra).map(len).sort((a, b) => a - b);
      const median = normal[Math.floor(normal.length / 2)]!;
      for (const r of state.routes.filter((x) => x.extra)) expect(len(r)).toBeLessThanOrEqual(median * 1.6);
    }
  });
});

describe("validation across player counts and map sizes", () => {
  it("produces balanced 2-, 3- and 4-player maps for every planet count, layout and placement", () => {
    for (const playerCount of [2, 3, 4]) {
      for (const planetCount of planetCountOptions(playerCount).filter((n, i, all) => i % 3 === 0 || n === all[all.length - 1])) {
        for (const distribution of ["scatter", "ring"] as const) {
          const capitalPlacement = CAPITAL_PLACEMENTS[(planetCount + playerCount) % 4]!;
          const { state, config } = build({ playerCount, planetCount, distribution, capitalPlacement, seed: planetCount });
          expect(mapProblems(state, config), `${playerCount}p ${planetCount} ${distribution} ${capitalPlacement}`).toEqual([]);
        }
      }
    }
  });

  it("keeps the Hill mode balanced too", () => {
    for (const playerCount of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const { state, config } = build({ playerCount, planetCount: playerCount * 7, seed, victoryCondition: "hill" });
        expect(state.planets.hill).toBeDefined();
        expect(mapProblems(state, config)).toEqual([]);
      }
    }
  });

  it("generates 100-planet maps quickly and reproducibly from the seed", () => {
    for (const playerCount of [2, 4]) {
      for (const capitalPlacement of CAPITAL_PLACEMENTS) {
        const config = { ...DEFAULT_CONFIG, playerCount, planetCount: 100, seed: 77, capitalPlacement, extraRoutes: 4 } as GameConfig;
        const started = performance.now();
        const a = createInitialState(config);
        expect(performance.now() - started).toBeLessThan(1500);
        expect(createInitialState(config)).toEqual(a);
        expect(mapProblems(a, config)).toEqual([]);
        expect(createInitialState({ ...config, seed: 78 })).not.toEqual(a);
      }
    }
  });
});
