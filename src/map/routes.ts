import type { GameConfig } from "../config.js";
import type { GameState, Planet, Route } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface RouteGenerationOptions {
  planets: Record<string, Planet>;
  config: GameConfig;
}

/**
 * Distance between two 2D points.
 */
function euclideanDistance(
  p1: { position?: { x: number; y: number } },
  p2: { position?: { x: number; y: number } }
): number {
  const x1 = p1.position?.x ?? 0.5;
  const y1 = p1.position?.y ?? 0.5;
  const x2 = p2.position?.x ?? 0.5;
  const y2 = p2.position?.y ?? 0.5;
  return Math.hypot(x1 - x2, y1 - y2);
}

/**
 * Checks if the Gabriel condition holds for edge (p1, p2) given all candidate planets.
 * The Gabriel condition states that the circle with diameter p1-p2 contains no other planet.
 * Mathematically: for all other p_k, dot(p_k - p1, p_k - p2) >= 0.
 * If dot < 0, p_k lies strictly inside the diametral disk.
 */
function isGabrielEdge(
  p1: Planet,
  p2: Planet,
  allPlanets: Planet[]
): boolean {
  const x1 = p1.position?.x ?? 0.5;
  const y1 = p1.position?.y ?? 0.5;
  const x2 = p2.position?.x ?? 0.5;
  const y2 = p2.position?.y ?? 0.5;

  for (const pk of allPlanets) {
    if (pk.id === p1.id || pk.id === p2.id) continue;
    const xk = pk.position?.x ?? 0.5;
    const yk = pk.position?.y ?? 0.5;

    // Dot product: (xk - x1)(xk - x2) + (yk - y1)(yk - y2)
    const dot = (xk - x1) * (xk - x2) + (yk - y1) * (yk - y2);
    // Allow a tiny epsilon to avoid floating point precision issues on the perimeter
    if (dot < -1e-6) {
      return false; // Point pk is inside the diametral circle
    }
  }
  return true;
}

/**
 * Generate routes between planets preserving rotational symmetry.
 *
 * Algorithm (Homogeneous Gabriel & Spanning Mesh):
 * 1. Gabriel / Delaunay Intra-sector connections:
 *    Within each sector, identifies edges meeting the Gabriel condition (empty diametral disk)
 *    and connects nearest spatial neighbors, ensuring edge lengths are bounded and uniform.
 *
 * 2. Backbone connectivity:
 *    Ensures every planet in a sector has at least one intra-sector connection to avoid orphans.
 *
 * 3. Rotational Inter-sector connections:
 *    Identifies the closest inter-sector planet pairs between adjacent sectors (s, s+1)
 *    and connects them symmetrically across all player sectors, forming a connected ring backbone.
 *
 * 4. Extra Routes:
 *    Symmetric candidate edges meeting local proximity criteria can be sampled
 *    according to `config.extraRoutes` (0 to 1).
 */
export function generateRoutes(planets: Record<string, Planet>, config: GameConfig): Route[] {
  const { playerCount, planetCount, extraRoutes, routeDistance, seed } = config;
  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;
  const planetList = Object.values(planets);

  // Track undirected edges by canonical key `${minId}---${maxId}`
  const edgeSet = new Set<string>();

  const addEdge = (p1Id: string, p2Id: string): void => {
    if (p1Id === p2Id) return;
    const key = p1Id < p2Id ? `${p1Id}---${p2Id}` : `${p2Id}---${p1Id}`;
    edgeSet.add(key);
  };

  const addSymmetricEdge = (s1: number, i1: number, s2: number, i2: number): void => {
    const delta = (s2 - s1 + playerCount) % playerCount;
    for (let s = 0; s < playerCount; s++) {
      const fromSector = s;
      const toSector = (s + delta) % playerCount;
      addEdge(`p-${fromSector}-${i1}`, `p-${toSector}-${i2}`);
    }
  };

  // 1. Intra-sector backbone & Gabriel graph for sector 0
  const sector0Planets = planetList.filter((p) => p.sector === 0);

  // When planetsPerSector === 1, there are no intra-sector edges
  if (planetsPerSector > 1) {
    // Check all pairs in sector 0
    const intraCandidates: { i: number; j: number; dist: number; isGabriel: boolean }[] = [];
    for (let i = 0; i < planetsPerSector; i++) {
      for (let j = i + 1; j < planetsPerSector; j++) {
        const p1 = planets[`p-0-${i}`]!;
        const p2 = planets[`p-0-${j}`]!;
        const dist = euclideanDistance(p1, p2);
        const gabriel = isGabrielEdge(p1, p2, sector0Planets);
        intraCandidates.push({ i, j, dist, isGabriel: gabriel });
      }
    }

    // Add all Gabriel edges in sector 0 symmetrically
    for (const cand of intraCandidates) {
      if (cand.isGabriel) {
        addSymmetricEdge(0, cand.i, 0, cand.j);
      }
    }

    // Ensure intra-sector connectivity: connect any orphan planet to its nearest neighbor in sector 0
    const getSector0Degree = (idx: number): number => {
      let deg = 0;
      for (let j = 0; j < planetsPerSector; j++) {
        if (j === idx) continue;
        const k = idx < j ? `p-0-${idx}---p-0-${j}` : `p-0-${j}---p-0-${idx}`;
        if (edgeSet.has(k)) deg++;
      }
      return deg;
    };

    for (let i = 0; i < planetsPerSector; i++) {
      if (getSector0Degree(i) === 0) {
        // Find nearest neighbor in sector 0
        let bestJ = -1;
        let minDist = Infinity;
        for (let j = 0; j < planetsPerSector; j++) {
          if (i === j) continue;
          const d = euclideanDistance(planets[`p-0-${i}`]!, planets[`p-0-${j}`]!);
          if (d < minDist) {
            minDist = d;
            bestJ = j;
          }
        }
        if (bestJ !== -1) {
          addSymmetricEdge(0, i, 0, bestJ);
        }
      }
    }
  }

  // 2. Inter-sector bridge connections
  // Between sector 0 and sector 1, find pairs with shortest Euclidean distance
  if (playerCount > 1) {
    if (planetsPerSector === 1) {
      // Connect in a ring: 0 -> 1 -> 2 -> ... -> playerCount-1 -> 0
      addSymmetricEdge(0, 0, 1, 0);
    } else {
      // Find candidate boundary bridges between sector 0 and sector 1
      const bridgeCandidates: { i: number; j: number; dist: number }[] = [];
      for (let i = 0; i < planetsPerSector; i++) {
        for (let j = 0; j < planetsPerSector; j++) {
          const p1 = planets[`p-0-${i}`]!;
          const p2 = planets[`p-1-${j}`]!;
          const dist = euclideanDistance(p1, p2);
          bridgeCandidates.push({ i, j, dist });
        }
      }
      bridgeCandidates.sort((a, b) => a.dist - b.dist);

      // Add the closest bridge symmetrically (connects s to s+1)
      if (bridgeCandidates.length > 0) {
        const primaryBridge = bridgeCandidates[0]!;
        addSymmetricEdge(0, primaryBridge.i, 1, primaryBridge.j);

        // For larger maps (>= 3 planets per sector), add a second closest bridge to avoid single point of failure
        if (planetsPerSector >= 3 && bridgeCandidates.length > 1) {
          // Find a bridge involving different indices if possible
          const secondBridge =
            bridgeCandidates.find((b) => b.i !== primaryBridge.i || b.j !== primaryBridge.j) ||
            bridgeCandidates[1]!;
          addSymmetricEdge(0, secondBridge.i, 1, secondBridge.j);
        }
      }
    }
  }

  // 3. Extra routes: sample from remaining candidate edges if extraRoutes > 0
  if (extraRoutes > 0 && planetsPerSector > 1) {
    type CandidateGroup = { s1: number; i1: number; s2: number; i2: number; dist: number };
    const candidates: CandidateGroup[] = [];

    // Intra-sector candidates
    for (let i = 0; i < planetsPerSector; i++) {
      for (let j = i + 1; j < planetsPerSector; j++) {
        const k = `p-0-${i}---p-0-${j}`;
        if (!edgeSet.has(k)) {
          const d = euclideanDistance(planets[`p-0-${i}`]!, planets[`p-0-${j}`]!);
          candidates.push({ s1: 0, i1: i, s2: 0, i2: j, dist: d });
        }
      }
    }

    // Adjacent inter-sector candidates
    for (let i = 0; i < planetsPerSector; i++) {
      for (let j = 0; j < planetsPerSector; j++) {
        const k = `p-0-${i}---p-1-${j}`;
        if (!edgeSet.has(k)) {
          // Avoid duplicate group in 2-player when i > j
          if (playerCount === 2 && i > j) continue;
          const d = euclideanDistance(planets[`p-0-${i}`]!, planets[`p-1-${j}`]!);
          candidates.push({ s1: 0, i1: i, s2: 1, i2: j, dist: d });
        }
      }
    }

    // Filter candidates to proximate neighbors to keep edge lengths uniform (dist <= 0.45)
    const localCandidates = candidates.filter((c) => c.dist <= 0.45);

    // Shuffle deterministically using rng to allow seed-driven route selection
    for (let i = localCandidates.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const temp = localCandidates[i]!;
      localCandidates[i] = localCandidates[j]!;
      localCandidates[j] = temp;
    }

    const numToTake = Math.floor(localCandidates.length * extraRoutes);
    for (let idx = 0; idx < numToTake; idx++) {
      const cand = localCandidates[idx]!;
      addSymmetricEdge(cand.s1, cand.i1, cand.s2, cand.i2);
    }
  }

  // Convert edgeSet to bidirectional Route objects
  const routes: Route[] = [];
  for (const edge of edgeSet) {
    const [from, to] = edge.split("---") as [string, string];
    routes.push({ from, to, distance: routeDistance });
    routes.push({ from: to, to: from, distance: routeDistance });
  }

  // Sort routes deterministically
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
