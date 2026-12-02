import type { GameConfig } from "../config.js";
import type { GameState, Planet, Route } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface RouteGenerationOptions {
  planets: Record<string, Planet>;
  config: GameConfig;
}

/** Tolerance (in squared-length units) for the Gabriel test. Positions are rounded to 6 decimals. */
const GABRIEL_EPSILON = 1e-6;
/**
 * Extra routes may be at most this many times the median backbone edge length.
 * Longer edges are only ever added when needed to connect the graph.
 */
const MAX_EXTRA_EDGE_FACTOR = 1.5;

type Point = { x: number; y: number };

function pointOf(planet: Planet): Point {
  return { x: planet.position?.x ?? 0.5, y: planet.position?.y ?? 0.5 };
}

/**
 * Gabriel condition: the circle with diameter a-b contains no other planet (boundary counts as inside).
 * A point c lies inside or on that circle exactly when (c - a) . (c - b) <= 0.
 *
 * The Gabriel graph is planar (no crossing routes), contains the minimum spanning tree (so it is
 * connected), and only links natural neighbours, which keeps edge lengths similar.
 */
function isGabrielEdge(a: Planet, b: Planet, all: Planet[]): boolean {
  const pa = pointOf(a);
  const pb = pointOf(b);
  for (const c of all) {
    if (c.id === a.id || c.id === b.id) continue;
    const pc = pointOf(c);
    const dot = (pc.x - pa.x) * (pc.x - pb.x) + (pc.y - pa.y) * (pc.y - pb.y);
    if (dot <= GABRIEL_EPSILON) return false;
  }
  return true;
}

/** An undirected edge together with all of its rotated copies (one per player sector). */
interface EdgeOrbit {
  key: string;
  /** Length of the sector-0 representative. */
  length: number;
  edges: [string, string][];
}

class UnionFind {
  private parent = new Map<string, string>();
  constructor(ids: string[]) {
    for (const id of ids) this.parent.set(id, id);
  }
  find(id: string): string {
    let root = id;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = id;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent.set(ra, rb);
    return true;
  }
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}---${b}` : `${b}---${a}`;
}

/**
 * Generate routes between planets. The result is connected, planar, rotationally symmetric,
 * and every route links two natural neighbours.
 *
 * 1. Candidates: the Gabriel graph over **all** planets. Each edge is decided once, on its
 *    sector-0 representative, and copied to every sector by rotation, so symmetry is exact.
 * 2. Backbone: Kruskal over the candidate orbits (shortest first). This is a minimum spanning
 *    structure, so no planet is isolated and every planet reaches every other planet.
 * 3. Extra routes: `extraRoutes` (0 to 1) is the share of the remaining candidate orbits that are
 *    added (seeded random choice). Only edges up to {@link MAX_EXTRA_EDGE_FACTOR} times the median
 *    backbone length are eligible, so lengths stay uniform.
 * 4. Safety net: if the graph is somehow still disconnected (degenerate geometry), the shortest
 *    symmetric edges between components are added.
 *
 * All edges have the uniform `routeDistance`.
 */
export function generateRoutes(planets: Record<string, Planet>, config: GameConfig): Route[] {
  const { playerCount, planetCount, extraRoutes, routeDistance, seed } = config;
  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;
  const planetList = Object.values(planets);
  const ids = planetList.map((p) => p.id);

  const parseId = (id: string): { sector: number; index: number } => {
    const [, sector, index] = id.split("-");
    return { sector: Number(sector), index: Number(index) };
  };

  /** All rotated copies of the edge a-b, where a is in sector 0. */
  const orbitOf = (aId: string, bId: string): EdgeOrbit => {
    const a = parseId(aId);
    const b = parseId(bId);
    const delta = (b.sector - a.sector + playerCount) % playerCount;
    const edges: [string, string][] = [];
    for (let s = 0; s < playerCount; s++) {
      edges.push([`p-${s}-${a.index}`, `p-${(s + delta) % playerCount}-${b.index}`]);
    }
    const key = edges.map(([x, y]) => edgeKey(x, y)).sort()[0]!;
    const pa = pointOf(planets[aId]!);
    const pb = pointOf(planets[bId]!);
    return { key, length: Math.hypot(pa.x - pb.x, pa.y - pb.y), edges };
  };

  // 1. Candidate orbits: Gabriel edges, evaluated from sector-0 representatives.
  const gabriel = new Map<string, EdgeOrbit>();
  const allOrbits = new Map<string, EdgeOrbit>();
  for (let i = 0; i < planetsPerSector; i++) {
    const aId = `p-0-${i}`;
    for (const b of planetList) {
      if (b.id === aId) continue;
      const orbit = orbitOf(aId, b.id);
      if (!allOrbits.has(orbit.key)) allOrbits.set(orbit.key, orbit);
      if (!gabriel.has(orbit.key) && isGabrielEdge(planets[aId]!, b, planetList)) {
        gabriel.set(orbit.key, orbit);
      }
    }
  }

  const byLength = (a: EdgeOrbit, b: EdgeOrbit): number => a.length - b.length || a.key.localeCompare(b.key);
  const chosen = new Map<string, EdgeOrbit>();
  const uf = new UnionFind(ids);

  const addOrbit = (orbit: EdgeOrbit): void => {
    chosen.set(orbit.key, orbit);
    for (const [x, y] of orbit.edges) uf.union(x, y);
  };
  const joinsComponents = (orbit: EdgeOrbit): boolean => orbit.edges.some(([x, y]) => uf.find(x) !== uf.find(y));

  // 2. Backbone (Kruskal over symmetric edge groups).
  const sortedGabriel = [...gabriel.values()].sort(byLength);
  const backboneLengths: number[] = [];
  for (const orbit of sortedGabriel) {
    if (joinsComponents(orbit)) {
      addOrbit(orbit);
      backboneLengths.push(orbit.length);
    }
  }

  // 3. Extra routes among the remaining short Gabriel edges.
  const median = backboneLengths.length > 0 ? backboneLengths[Math.floor(backboneLengths.length / 2)]! : 0;
  const extras = sortedGabriel.filter((o) => !chosen.has(o.key) && o.length <= median * MAX_EXTRA_EDGE_FACTOR);
  for (let i = extras.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = extras[i]!;
    extras[i] = extras[j]!;
    extras[j] = tmp;
  }
  const extraCount = Math.round(extras.length * extraRoutes);
  for (let i = 0; i < extraCount; i++) addOrbit(extras[i]!);

  // 4. Safety net for degenerate geometry: connect remaining components with the shortest edges.
  const fallback = [...allOrbits.values()].sort(byLength);
  for (const orbit of fallback) {
    if (!chosen.has(orbit.key) && joinsComponents(orbit)) addOrbit(orbit);
  }

  // Convert to bidirectional Route objects
  const edgeSet = new Set<string>();
  for (const orbit of chosen.values()) {
    for (const [x, y] of orbit.edges) {
      if (x !== y) edgeSet.add(edgeKey(x, y));
    }
  }

  const routes: Route[] = [];
  for (const edge of edgeSet) {
    const [from, to] = edge.split("---") as [string, string];
    routes.push({ from, to, distance: routeDistance });
    routes.push({ from: to, to: from, distance: routeDistance });
  }

  routes.sort((a, b) => {
    if (a.from !== b.from) return a.from.localeCompare(b.from);
    return a.to.localeCompare(b.to);
  });

  return routes;
}

/**
 * Check if a map is fair:
 * 1. The route graph is fully connected (all planets reachable from any planet).
 * 2. Every player's home planet has an identical sorted shortest-path distance profile
 *    to all other planets and to all other home planets.
 */
export function isMapFair(state: Pick<GameState, "planets" | "routes">): boolean {
  const planetIds = Object.keys(state.planets);
  if (planetIds.length === 0) return false;

  // Build adjacency list
  const adj: Record<string, string[]> = {};
  for (const id of planetIds) {
    adj[id] = [];
  }
  for (const r of state.routes) {
    if (adj[r.from]) {
      adj[r.from].push(r.to);
    }
  }

  // BFS distance calculator
  function computeDistances(startId: string): Record<string, number> {
    const dist: Record<string, number> = {};
    const queue: string[] = [startId];
    dist[startId] = 0;

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const d = dist[curr]!;
      for (const neighbor of adj[curr] || []) {
        if (dist[neighbor] === undefined) {
          dist[neighbor] = d + 1;
          queue.push(neighbor);
        }
      }
    }
    return dist;
  }

  // 1. Connectivity check: from first planet, all planets must be reached
  const firstDist = computeDistances(planetIds[0]!);
  if (Object.keys(firstDist).length !== planetIds.length) {
    return false;
  }

  // 2. Identify home planets (planets with ownerId !== null)
  const homePlanets = Object.values(state.planets).filter((p) => p.ownerId !== null);
  if (homePlanets.length < 2) {
    return false;
  }

  // Profiles for each home planet:
  // a) Sorted distances to all other planets
  // b) Sorted distances to all other home planets
  let baselineAllDistances: number[] | null = null;
  let baselineHomeDistances: number[] | null = null;

  for (const home of homePlanets) {
    const dist = computeDistances(home.id);

    const allDists = planetIds.map((pId) => dist[pId]!).sort((a, b) => a - b);
    const homeDists = homePlanets
      .filter((h) => h.id !== home.id)
      .map((h) => dist[h.id]!)
      .sort((a, b) => a - b);

    if (baselineAllDistances === null) {
      baselineAllDistances = allDists;
      baselineHomeDistances = homeDists;
    } else {
      if (allDists.length !== baselineAllDistances.length) return false;
      for (let i = 0; i < allDists.length; i++) {
        if (allDists[i] !== baselineAllDistances[i]) return false;
      }
      if (homeDists.length !== baselineHomeDistances!.length) return false;
      for (let i = 0; i < homeDists.length; i++) {
        if (homeDists[i] !== baselineHomeDistances![i]) return false;
      }
    }
  }

  return true;
}
