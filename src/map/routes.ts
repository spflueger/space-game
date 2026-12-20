import { MAX_EXTRA_ROUTES, type GameConfig } from "../config.js";
import type { GameState, Planet, Route } from "../types.js";
import { createRng, type Rng } from "../utils/prng.js";
import { DEFAULT_GALAXY_LINKS_MAX, DEFAULT_GALAXY_LINKS_MIN, MAX_LINK_UNITS } from "./clusters.js";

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

/** Target number of normal routes at every starting capital. */
export const CAPITAL_MIN_ROUTES = 3;
export const CAPITAL_MAX_ROUTES = 4;
/** Most Warp planets per player (each one is a dead end of the normal route graph). */
export const MAX_WARP_PLANETS_PER_PLAYER = 2;
/** A Warp planet is at least this many normal route steps from every starting capital. */
export const WARP_MIN_HOME_DISTANCE = 2;
/** A dead end with no short link left may take one up to this many times longer (never crossing). */
const REPAIR_STRETCH = 1.15;
/** Routes a capital's links prefer to keep apart (radians), so they lead in different directions. */
const CAPITAL_MIN_ANGLE = Math.PI / 4;

/** `p-<sector>-<index>` of a sector planet, or null (e.g. the Hill). */
function parsePlanetId(id: string): { sector: number; index: number } | null {
  const m = /^p-(\d+)-(\d+)$/.exec(id);
  return m ? { sector: Number(m[1]), index: Number(m[2]) } : null;
}

type Pt = { x: number; y: number };
const orient = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
/** True when the open segments a-b and c-d properly cross (shared endpoints do not count). */
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return orient(a, b, c) * orient(a, b, d) < -1e-12 && orient(c, d, a) * orient(c, d, b) < -1e-12;
}

/** Undirected normal-route adjacency (Warp routes left out). */
export function normalAdjacency(planetIds: readonly string[], routes: readonly Route[]): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>(planetIds.map((id) => [id, new Set<string>()]));
  for (const r of routes) {
    if (r.warp || r.from === r.to) continue;
    adj.get(r.from)?.add(r.to);
    adj.get(r.to)?.add(r.from);
  }
  return adj;
}

/** Route steps from `start` to every reachable planet over `adj`. */
function bfs(adj: ReadonlyMap<string, ReadonlySet<string>>, start: string): Map<string, number> {
  const dist = new Map<string, number>([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    for (const n of adj.get(id) ?? []) {
      if (!dist.has(n)) {
        dist.set(n, dist.get(id)! + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

/**
 * The sector-0 indexes of the dead ends (exactly one normal route) that may become Warp planets,
 * best first, at most MAX_WARP_PLANETS_PER_PLAYER. A dead end qualifies when it is not a starting
 * capital and at least WARP_MIN_HOME_DISTANCE normal steps from every capital, so a Warp jump never
 * lands next to a capital. The farthest from the capitals come first, then the lower index. The
 * map is rotationally symmetric, so sector 0 stands for every sector.
 */
export function warpCandidateIndexes(planetIds: readonly string[], routes: readonly Route[], playerCount: number): number[] {
  const adj = normalAdjacency(planetIds, routes);
  const homes = planetIds.filter((id) => parsePlanetId(id)?.index === 0);
  const homeDist = homes.map((h) => bfs(adj, h));
  const candidates: { index: number; distance: number }[] = [];
  for (const id of planetIds) {
    const parsed = parsePlanetId(id);
    if (!parsed || parsed.sector !== 0 || parsed.index === 0) continue;
    if ((adj.get(id)?.size ?? 0) !== 1) continue;
    // Its only neighbour is a rotated copy of itself (2 players): a Warp route would repeat that route
    if ([...adj.get(id)!].some((n) => parsePlanetId(n)?.index === parsed.index)) continue;
    const distance = Math.min(...homeDist.map((d) => d.get(id) ?? Infinity));
    if (distance < WARP_MIN_HOME_DISTANCE) continue;
    // Every rotated copy must be a dead end too (always true on a symmetric map)
    let symmetric = true;
    for (let s = 1; s < playerCount; s++) {
      if ((adj.get(`p-${s}-${parsed.index}`)?.size ?? 0) !== 1) symmetric = false;
    }
    if (symmetric) candidates.push({ index: parsed.index, distance });
  }
  candidates.sort((a, b) => b.distance - a.distance || a.index - b.index);
  return candidates.slice(0, MAX_WARP_PLANETS_PER_PLAYER).map((c) => c.index);
}

/**
 * Generate the normal routes between planets. The result is connected, planar, rotationally
 * symmetric, and every route links two nearby planets.
 *
 * 1. Candidates: the Gabriel graph over **all** planets. Each edge is decided once, on its
 *    sector-0 representative, and copied to every sector by rotation, so symmetry is exact.
 *    Two starting capitals are never linked directly, so every player has room to expand.
 * 2. Backbone: Kruskal over the candidate orbits (shortest first). This is a minimum spanning
 *    structure, so no planet is isolated and every planet reaches every other planet.
 * 3. Capital links: every starting capital gets CAPITAL_MIN_ROUTES–CAPITAL_MAX_ROUTES routes where
 *    the geometry allows it, preferring short links in directions the capital has no route yet.
 * 4. Extra routes: `extraRoutes` (0–4) symmetric route groups among the remaining short Gabriel
 *    edges. Local links come first (planets already 2 steps apart, then the shortest), so they add
 *    mobility without cross-map shortcuts that would erase chokepoints. They never touch the dead
 *    ends kept for Warp planets.
 * 5. Dead-end repair: dead ends beyond the MAX_WARP_PLANETS_PER_PLAYER kept for Warp planets get
 *    one more short, non-crossing symmetric link (another dead end first).
 *
 * On a `clusters` map (DDR-014 §2) the candidates of step 1 are instead the Gabriel edges inside
 * each galaxy plus `galaxyLinksMin`–`galaxyLinksMax` links per pair of neighbouring galaxies
 * ({@link galaxyLinkCandidates}); step 2 adds every candidate that keeps the capital rules, and
 * steps 3 and 5 only use candidates or routes inside one galaxy.
 * 6. Safety net: if the graph is somehow still disconnected (degenerate geometry), the shortest
 *    symmetric edges between components are added.
 *
 * All edges have the uniform `routeDistance`. Routes of step 4 carry `extra: true`. Warp routes
 * come later ({@link addWarpRoutes}).
 */
export function generateRoutes(planets: Record<string, Planet>, config: GameConfig): Route[] {
  const { playerCount, planetCount, routeDistance, seed } = config;
  const rng = createRng(seed);
  const extraGroups = Math.max(0, Math.min(MAX_EXTRA_ROUTES, Math.round(config.extraRoutes ?? 0)));
  const planetsPerSector = planetCount / playerCount;
  const planetList = Object.values(planets);
  const ids = planetList.map((p) => p.id);
  const isHome = (id: string) => parsePlanetId(id)?.index === 0;

  /** All rotated copies of the edge a-b, where a is in sector 0. */
  const orbitOf = (aId: string, bId: string): EdgeOrbit => {
    const a = parsePlanetId(aId)!;
    const b = parsePlanetId(bId)!;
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
  const linksHomes = (orbit: EdgeOrbit) => orbit.edges.some(([x, y]) => isHome(x) && isHome(y));

  // 1. Candidate orbits: Gabriel edges, evaluated from sector-0 representatives.
  const gabriel = new Map<string, EdgeOrbit>();
  const allOrbits = new Map<string, EdgeOrbit>();
  for (let i = 0; i < planetsPerSector; i++) {
    const aId = `p-0-${i}`;
    for (const b of planetList) {
      if (b.id === aId) continue;
      const orbit = orbitOf(aId, b.id);
      if (!allOrbits.has(orbit.key)) allOrbits.set(orbit.key, orbit);
      if (!gabriel.has(orbit.key) && !linksHomes(orbit) && isGabrielEdge(planets[aId]!, b, planetList)) {
        gabriel.set(orbit.key, orbit);
      }
    }
  }

  const byLength = (a: EdgeOrbit, b: EdgeOrbit): number => a.length - b.length || a.key.localeCompare(b.key);
  // Clusters (DDR-014 §2): Gabriel inside each galaxy, chosen links between neighbouring galaxies
  const clustered = config.distribution === "clusters" && planetList.some((p) => p.galaxy !== undefined);
  if (clustered) {
    gabriel.clear();
    for (const orbit of galaxyLinkCandidates(planets, config, rng, orbitOf)) if (!linksHomes(orbit)) gabriel.set(orbit.key, orbit);
  }
  const sameGalaxy = (o: EdgeOrbit) => planets[o.edges[0]![0]]?.galaxy === planets[o.edges[0]![1]]?.galaxy;
  /** Clusters: the steps below only add candidates or routes inside one galaxy */
  const allowed = (o: EdgeOrbit) => !clustered || gabriel.has(o.key) || sameGalaxy(o);
  const chosen = new Map<string, EdgeOrbit>();
  const extraKeys = new Set<string>();
  const uf = new UnionFind(ids);
  /** Undirected adjacency of the chosen routes */
  const adj = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  const segments: [string, string][] = [];

  const addOrbit = (orbit: EdgeOrbit): void => {
    chosen.set(orbit.key, orbit);
    for (const [x, y] of orbit.edges) {
      uf.union(x, y);
      if (x === y || adj.get(x)!.has(y)) continue;
      adj.get(x)!.add(y);
      adj.get(y)!.add(x);
      segments.push([x, y]);
    }
  };
  const joinsComponents = (orbit: EdgeOrbit): boolean => orbit.edges.some(([x, y]) => uf.find(x) !== uf.find(y));
  /** The orbit adds a route between planets that are not linked yet, and no route of it crosses another */
  const fits = (orbit: EdgeOrbit): boolean => {
    if (chosen.has(orbit.key)) return false;
    const own: [string, string][] = [];
    for (const [x, y] of orbit.edges) {
      if (x === y || adj.get(x)!.has(y)) return false;
      if (!own.some(([u, v]) => (u === x && v === y) || (u === y && v === x))) own.push([x, y]);
    }
    const pt = (id: string) => pointOf(planets[id]!);
    for (const [x, y] of own) {
      for (const [u, v] of [...segments, ...own]) {
        if (u === x || u === y || v === x || v === y) continue;
        if (segmentsCross(pt(x), pt(y), pt(u), pt(v))) return false;
      }
    }
    return true;
  };
  const degree = (id: string) => adj.get(id)!.size;

  /** Whether an orbit leaves every capital at CAPITAL_MAX_ROUTES routes at most */
  const capitalRoom = (orbit: EdgeOrbit) =>
    orbit.edges.every(([x, y]) => !(isHome(x) && degree(x) >= CAPITAL_MAX_ROUTES) && !(isHome(y) && degree(y) >= CAPITAL_MAX_ROUTES));
  /**
   * Whether the capitals stay at least 3 normal steps apart with this orbit: no capital may get a
   * neighbour that another capital already has (or gets from this orbit), so every player has
   * planets of their own to expand to before the first contact.
   */
  const keepsCapitalsApart = (orbit: EdgeOrbit) => {
    const near = new Map<string, Set<string>>();
    const neighbours = (h: string) => {
      if (!near.has(h)) near.set(h, new Set(adj.get(h)));
      return near.get(h)!;
    };
    for (const [x, y] of orbit.edges) {
      if (isHome(x)) neighbours(x).add(y);
      if (isHome(y)) neighbours(y).add(x);
    }
    const homes = new Set<string>();
    for (const [x, y] of orbit.edges) for (const id of [x, y]) if (isHome(id)) homes.add(id);
    for (const h of homes) {
      for (const n of neighbours(h)) {
        if (isHome(n)) return false;
        for (let s = 0; s < playerCount; s++) {
          const other = `p-${s}-0`;
          if (other !== h && planets[other] && neighbours(other).has(n)) return false;
        }
      }
    }
    return true;
  };

  // 2. Backbone (Kruskal over symmetric edge groups). The first pass keeps every capital at
  // CAPITAL_MAX_ROUTES at most and the capitals apart; the second completes the tree if needed.
  const sortedGabriel = [...gabriel.values()].sort(byLength);
  const backboneLengths: number[] = [];
  for (const strict of [true, false]) {
    for (const orbit of sortedGabriel) {
      // Clusters keep every candidate that fits; other maps take a spanning tree
      const wanted = clustered && strict ? fits(orbit) : joinsComponents(orbit);
      if (wanted && (!strict || (capitalRoom(orbit) && keepsCapitalsApart(orbit)))) {
        addOrbit(orbit);
        backboneLengths.push(orbit.length);
      }
    }
  }
  backboneLengths.sort((a, b) => a - b);
  const median = backboneLengths.length > 0 ? backboneLengths[Math.floor(backboneLengths.length / 2)]! : 0;
  /** Longest link the steps below may add: short, like the backbone, so no cross-map shortcut */
  const idealSpacing = Math.sqrt((Math.PI * 0.45 * 0.45) / Math.max(1, planetCount));
  const maxAdded = Math.min(median * MAX_EXTRA_EDGE_FACTOR * 1.4, idealSpacing * 1.85);

  // 3. Capital links: 3–4 routes per starting capital that lead in different directions. Links
  // are added while the capital has fewer than CAPITAL_MIN_ROUTES, or its routes span less than a
  // right angle (a single corridor), and it has room for one more.
  const home = "p-0-0";
  if (planets[home]) {
    const angleTo = (id: string) => {
      const a = pointOf(planets[home]!);
      const b = pointOf(planets[id]!);
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    const angleGap = (a: number, b: number) => {
      const d = Math.abs(a - b) % (2 * Math.PI);
      return Math.min(d, 2 * Math.PI - d);
    };
    const spreadOf = (ids: string[]) => Math.max(0, ...ids.flatMap((a) => ids.map((b) => angleGap(angleTo(a), angleTo(b)))));
    const otherEnd = (o: EdgeOrbit) => (o.edges[0]![0] === home ? o.edges[0]![1] : o.edges[0]![0]);
    const options = [...allOrbits.values()]
      .filter((o) => o.edges[0]![0] === home || o.edges[0]![1] === home)
      .filter((o) => !linksHomes(o) && o.length <= maxAdded && allowed(o))
      .sort(byLength);
    const settled = () => degree(home) >= CAPITAL_MIN_ROUTES && spreadOf([...adj.get(home)!]) >= Math.PI / 2;
    while (degree(home) < CAPITAL_MAX_ROUTES && !settled()) {
      const current = [...adj.get(home)!];
      const usable = options.filter((o) => fits(o));
      const apart = usable.filter(keepsCapitalsApart);
      const pool = apart.length > 0 ? apart : degree(home) < CAPITAL_MIN_ROUTES ? usable : [];
      const minGap = (o: EdgeOrbit) => Math.min(Infinity, ...current.map((n) => angleGap(angleTo(n), angleTo(otherEnd(o)))));
      const widens = (o: EdgeOrbit) => spreadOf([...current, otherEnd(o)]) > spreadOf(current) + 1e-9;
      // A new direction first (shortest such link); else, while too few routes, the widest one
      const pick =
        pool.find((o) => minGap(o) >= CAPITAL_MIN_ANGLE && (degree(home) < CAPITAL_MIN_ROUTES || widens(o))) ??
        (degree(home) < CAPITAL_MIN_ROUTES ? [...pool].sort((a, b) => minGap(b) - minGap(a) || byLength(a, b))[0] : pool.find(widens));
      if (!pick) break;
      addOrbit(pick);
    }
  }
  const respectsCapitals = capitalRoom;

  // The dead ends that stay as Warp planets are chosen once, here, so the extra routes and the
  // repair below never change which ones they are
  const keep = new Set(warpCandidateIndexes(ids, routesOf(chosen, routeDistance), playerCount));
  const touchesKept = (orbit: EdgeOrbit) =>
    orbit.edges.some(([x, y]) => keep.has(parsePlanetId(x)!.index) || keep.has(parsePlanetId(y)!.index));

  // 4. Extra route groups: short local Gabriel edges, never at the dead ends kept for Warp planets
  if (extraGroups > 0) {
    let added = 0;
    while (added < extraGroups) {
      const ranked = sortedGabriel
        .filter((o) => o.length <= median * MAX_EXTRA_EDGE_FACTOR && !touchesKept(o) && respectsCapitals(o) && keepsCapitalsApart(o) && fits(o))
        .map((o) => {
          const [x, y] = o.edges[0]!;
          return { o, steps: bfs(adj, x).get(y) ?? Infinity };
        })
        .sort((a, b) => a.steps - b.steps || byLength(a.o, b.o));
      if (ranked.length === 0) break;
      // Seeded pick among the most local candidates, so maps differ by seed but stay local
      const local = ranked.filter((r) => r.steps === ranked[0]!.steps);
      const pick = local[rng.int(0, local.length - 1)]!.o;
      addOrbit(pick);
      extraKeys.add(pick.key);
      added++;
    }
  }

  // 5. Dead-end repair: every dead end that is not kept as a Warp planet gets one more short,
  // non-crossing symmetric link (to another such dead end first, which fixes both)
  const excessDeadEnds = () => {
    const result: string[] = [];
    for (let i = 0; i < planetsPerSector; i++) if (!keep.has(i) && degree(`p-0-${i}`) === 1) result.push(`p-0-${i}`);
    return result;
  };
  const unrepairable = new Set<string>();
  for (let guard = 0; guard < planetsPerSector * 2; guard++) {
    const excess = excessDeadEnds().filter((id) => !unrepairable.has(id));
    if (excess.length === 0) break;
    const deadEnd = excess[0]!;
    const excessIdx = new Set(excess.map((e) => parsePlanetId(e)!.index));
    const candidates = [...allOrbits.values()]
      .filter((o) => o.edges[0]![0] === deadEnd || o.edges[0]![1] === deadEnd)
      .filter((o) => !linksHomes(o) && !touchesKept(o) && respectsCapitals(o) && allowed(o) && fits(o))
      .map((o) => {
        const other = o.edges[0]![0] === deadEnd ? o.edges[0]![1] : o.edges[0]![0];
        return { o, pairs: excessIdx.has(parsePlanetId(other)!.index) && degree(other) === 1, apart: keepsCapitalsApart(o) };
      })
      .sort((a, b) => Number(b.apart) - Number(a.apart) || Number(b.pairs) - Number(a.pairs) || byLength(a.o, b.o));
    // Short links first; a longer one (still no crossing) only if no short one exists
    const pick = candidates.find((c) => c.o.length <= maxAdded) ?? candidates.find((c) => c.o.length <= maxAdded * REPAIR_STRETCH);
    if (!pick) {
      unrepairable.add(deadEnd); // degenerate geometry: this dead end stays a plain dead end
      continue;
    }
    addOrbit(pick.o);
  }

  // 6. Safety net for degenerate geometry: connect remaining components with the shortest edges.
  const fallback = [...allOrbits.values()].sort(byLength);
  for (const orbit of fallback) {
    if (!chosen.has(orbit.key) && !linksHomes(orbit) && joinsComponents(orbit)) addOrbit(orbit);
  }
  for (const orbit of fallback) {
    if (!chosen.has(orbit.key) && joinsComponents(orbit)) addOrbit(orbit);
  }

  return routesOf(chosen, routeDistance, extraKeys);
}

/**
 * Candidate routes of a `clusters` map (DDR-014 §2), as sector-0 orbits:
 * - every Gabriel edge among the planets of one galaxy (natural neighbours, connected, no crossing),
 * - for every pair of neighbouring galaxies (Gabriel graph of the galaxy centres) a seeded number
 *   in [`galaxyLinksMin`, `galaxyLinksMax`] of links, picked among the shortest planet pairs, at
 *   most MAX_LINK_UNITS median in-galaxy route lengths long, never crossing another candidate and
 *   never two links of one pair on the same planet. Pairs whose shortest link is longer get none;
 *   the safety net of `generateRoutes` links them if the map would fall apart.
 */
function galaxyLinkCandidates(
  planets: Record<string, Planet>,
  config: GameConfig,
  rng: Rng,
  orbitOf: (a: string, b: string) => EdgeOrbit
): EdgeOrbit[] {
  const { playerCount } = config;
  const list = Object.values(planets).filter((p) => p.galaxy !== undefined && parsePlanetId(p.id));
  const pt = (id: string) => pointOf(planets[id]!);
  const len = (a: string, b: string) => Math.hypot(pt(a).x - pt(b).x, pt(a).y - pt(b).y);
  /** The orbit of a-b, from the copy whose first end is in sector 0 */
  const orbit = (a: string, b: string): EdgeOrbit => {
    const pa = parsePlanetId(a)!;
    const pb = parsePlanetId(b)!;
    return orbitOf(`p-0-${pa.index}`, `p-${(pb.sector - pa.sector + playerCount) % playerCount}-${pb.index}`);
  };

  const byGalaxy = new Map<number, Planet[]>();
  for (const p of list) byGalaxy.set(p.galaxy!, [...(byGalaxy.get(p.galaxy!) ?? []), p]);
  const result = new Map<string, EdgeOrbit>();
  const segments: [string, string][] = [];
  const addOrbit = (o: EdgeOrbit) => {
    result.set(o.key, o);
    for (const [x, y] of o.edges) if (x !== y) segments.push([x, y]);
  };

  // Inside each galaxy: its Gabriel graph (sector-0 galaxies; the orbits add the rotated copies)
  const intraLengths: number[] = [];
  for (const members of byGalaxy.values()) {
    if (parsePlanetId(members[0]!.id)!.sector !== 0) continue;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        if (!isGabrielEdge(members[i]!, members[j]!, members)) continue;
        const o = orbit(members[i]!.id, members[j]!.id);
        if (!result.has(o.key)) addOrbit(o);
        intraLengths.push(o.length);
      }
    }
  }
  intraLengths.sort((a, b) => a - b);
  const unit = intraLengths.length > 0 ? intraLengths[Math.floor(intraLengths.length / 2)]! : Infinity;

  // Neighbouring galaxies: Gabriel graph of the galaxy centres
  const galaxies = [...byGalaxy.keys()].sort((a, b) => a - b);
  const centre = new Map<number, Planet>(
    galaxies.map((g) => {
      const ms = byGalaxy.get(g)!;
      const x = ms.reduce((t, p) => t + pt(p.id).x, 0) / ms.length;
      const y = ms.reduce((t, p) => t + pt(p.id).y, 0) / ms.length;
      return [g, { id: `g-${g}`, name: "", ownerId: null, forces: 0, productionRate: 0, position: { x, y } }];
    })
  );
  const centres = [...centre.values()];
  const perSector = galaxies.length / playerCount;
  const doneGalaxyPairs = new Set<string>();
  const minLinks = config.galaxyLinksMin ?? DEFAULT_GALAXY_LINKS_MIN;
  const maxLinks = Math.max(minLinks, config.galaxyLinksMax ?? DEFAULT_GALAXY_LINKS_MAX);
  const crosses = (edges: [string, string][]) =>
    edges.some(([x, y]) =>
      [...segments, ...edges].some(([u, v]) => u !== x && u !== y && v !== x && v !== y && segmentsCross(pt(x), pt(y), pt(u), pt(v)))
    );

  for (const ga of galaxies) {
    for (const gb of galaxies) {
      if (gb <= ga || !isGabrielEdge(centre.get(ga)!, centre.get(gb)!, centres)) continue;
      // One decision per rotation orbit of the galaxy pair
      const pairKey = Array.from({ length: playerCount }, (_, s) => {
        const rot = (g: number) => ((Math.floor(g / perSector) + s) % playerCount) * perSector + (g % perSector);
        const [x, y] = [rot(ga), rot(gb)].sort((a, b) => a - b);
        return `${x}-${y}`;
      }).sort()[0]!;
      if (doneGalaxyPairs.has(pairKey)) continue;
      doneGalaxyPairs.add(pairKey);

      const pairs = byGalaxy
        .get(ga)!
        .flatMap((a) => byGalaxy.get(gb)!.map((b) => ({ a: a.id, b: b.id, d: len(a.id, b.id) })))
        .sort((x, y) => x.d - y.d || x.a.localeCompare(y.a) || x.b.localeCompare(y.b))
        .filter((p) => p.d <= MAX_LINK_UNITS * unit)
        .slice(0, 7);
      const want = rng.int(minLinks, maxLinks);
      const used = new Set<string>();
      let got = 0;
      while (got < want && pairs.length > 0) {
        // Seeded pick that favours the shortest pairs
        const pick = pairs.splice(Math.floor(rng.next() * rng.next() * Math.min(pairs.length, 4)), 1)[0]!;
        if (used.has(pick.a) || used.has(pick.b)) continue;
        const o = orbit(pick.a, pick.b);
        if (result.has(o.key) || crosses(o.edges.filter(([x, y]) => x !== y))) continue;
        addOrbit(o);
        used.add(pick.a);
        used.add(pick.b);
        got++;
      }
    }
  }
  return [...result.values()];
}

/** Bidirectional routes of the chosen orbits, sorted; routes of `extraKeys` orbits carry `extra`. */
function routesOf(chosen: ReadonlyMap<string, EdgeOrbit>, routeDistance: number, extraKeys?: ReadonlySet<string>): Route[] {
  const edges = new Map<string, boolean>();
  for (const orbit of chosen.values()) {
    const extra = extraKeys?.has(orbit.key) ?? false;
    for (const [x, y] of orbit.edges) {
      if (x === y) continue;
      const key = edgeKey(x, y);
      edges.set(key, (edges.get(key) ?? true) && extra);
    }
  }
  const routes: Route[] = [];
  for (const [edge, extra] of edges) {
    const [from, to] = edge.split("---") as [string, string];
    routes.push({ from, to, distance: routeDistance, ...(extra ? { extra: true as const } : {}) });
    routes.push({ from: to, to: from, distance: routeDistance, ...(extra ? { extra: true as const } : {}) });
  }
  routes.sort((a, b) => (a.from !== b.from ? a.from.localeCompare(b.from) : a.to.localeCompare(b.to)));
  return routes;
}

/**
 * Turns the dead ends of the normal route graph into Warp planets and links them by Warp routes
 * (both directions, `warp: true`). Call it after every normal route exists (the Hill included),
 * because a dead end is a planet with exactly one normal route.
 *
 * - At most MAX_WARP_PLANETS_PER_PLAYER Warp planets per player ({@link warpCandidateIndexes}).
 * - The Warp planets of one index form one symmetric group: sector s is linked to sector s+1, so
 *   with 2 players the two copies are linked, with 3–4 players they form a ring and every Warp
 *   planet reaches both neighbouring sectors. Every player has the same Warp mobility.
 * - Warp planets are never next to a starting capital, so a jump never threatens a capital at once.
 *
 * Mutates `planets` (sets `warp`) and `routes`; returns the Warp planet ids.
 */
export function addWarpRoutes(planets: Record<string, Planet>, routes: Route[], config: Pick<GameConfig, "playerCount" | "routeDistance">): string[] {
  const { playerCount, routeDistance } = config;
  const indexes = warpCandidateIndexes(Object.keys(planets), routes, playerCount);
  const warpIds: string[] = [];
  const linked = new Set<string>();
  for (const index of indexes) {
    for (let s = 0; s < playerCount; s++) {
      const id = `p-${s}-${index}`;
      planets[id] = { ...planets[id]!, warp: true };
      warpIds.push(id);
      const next = `p-${(s + 1) % playerCount}-${index}`;
      const key = edgeKey(id, next);
      if (id === next || linked.has(key)) continue;
      linked.add(key);
      routes.push({ from: id, to: next, distance: routeDistance, warp: true }, { from: next, to: id, distance: routeDistance, warp: true });
    }
  }
  routes.sort((a, b) => (a.from !== b.from ? a.from.localeCompare(b.from) : a.to.localeCompare(b.to)) || Number(!!a.warp) - Number(!!b.warp));
  return warpIds.sort();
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
