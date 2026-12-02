import type { GameConfig } from "../config.js";
import type { GameState, Planet, Route } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface RouteGenerationOptions {
  planets: Record<string, Planet>;
  config: GameConfig;
}

/**
 * Generate routes between planets preserving rotational symmetry.
 *
 * 1. Intra-sector backbone:
 *    Within sector 0, connects all planets into a spanning tree / backbone (e.g. sorted by distance).
 *    Replicates identical intra-sector edges across all sectors.
 *
 * 2. Inter-sector backbone:
 *    Connects sector s to sector (s + 1) % playerCount via corresponding boundary planets,
 *    ensuring the entire graph is connected and rotationally symmetric.
 *
 * 3. Extra routes:
 *    Candidate symmetrical edges within sectors and between sectors are evaluated,
 *    and added up to `extraRoutes` proportion of remaining possible symmetric edge groups.
 *
 * 4. Bidirectional representation:
 *    Routes are represented bidirectionally (both A->B and B->A, or normalized edge sets).
 *    In our Route model, we output both directions or canonical pairs with uniform routeDistance.
 *    To support standard graph traversal, we output canonical directed edges for both directions.
 */
export function generateRoutes(planets: Record<string, Planet>, config: GameConfig): Route[] {
  const { playerCount, planetCount, extraRoutes, routeDistance, seed } = config;
  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;

  // Track undirected edges by canonical key `${minId}---${maxId}`
  const edgeSet = new Set<string>();

  const addEdge = (p1: string, p2: string): void => {
    if (p1 === p2) return;
    const key = p1 < p2 ? `${p1}---${p2}` : `${p2}---${p1}`;
    edgeSet.add(key);
  };

  // Helper to add symmetric group of edges across all sectors
  // If connection is within sector: (0, i) <-> (0, j) => for each s: (s, i) <-> (s, j)
  // If connection is inter-sector with offset delta: (0, i) <-> (delta, j) => for each s: (s, i) <-> ((s + delta) % playerCount, j)
  const addSymmetricEdge = (s1: number, i1: number, s2: number, i2: number): void => {
    const delta = (s2 - s1 + playerCount) % playerCount;
    for (let s = 0; s < playerCount; s++) {
      const fromSector = s;
      const toSector = (s + delta) % playerCount;
      addEdge(`p-${fromSector}-${i1}`, `p-${toSector}-${i2}`);
    }
  };

  // 1. Intra-sector backbone (Spanning tree for sector 0)
  // For sector 0, connect all planets in a chain or tree
  // Home planet is index 0. Connect 0 -> 1 -> 2 -> ... -> (planetsPerSector - 1)
  for (let i = 0; i < planetsPerSector - 1; i++) {
    addSymmetricEdge(0, i, 0, i + 1);
  }

  // 2. Inter-sector backbone
  // Connect sector s to sector (s + 1) % playerCount
  // If planetsPerSector >= 2, connect inner-most or last planet in sector to next sector's corresponding planet,
  // or connect (s, 1) to (s + 1, 1), etc.
  // When planetsPerSector === 1 (only home planets): connect ring 0 -> 1 -> ... -> playerCount-1 -> 0
  if (planetsPerSector === 1) {
    addSymmetricEdge(0, 0, 1, 0);
  } else {
    // Connect the last planet of sector s to the last planet of sector s+1
    const bridgeIndex = planetsPerSector - 1;
    addSymmetricEdge(0, bridgeIndex, 1, bridgeIndex);

    // If 4 players, also optionally cross-connect if needed, but ring connection 0->1->2->3->0 already connects all.
    // If planetsPerSector >= 3, also connect an intermediate planet towards the next sector
    if (planetsPerSector >= 3) {
      addSymmetricEdge(0, planetsPerSector - 2, 1, 1);
    }
  }

  // 3. Extra routes
  // Find all possible valid symmetric candidate edge groups that are not yet added
  type CandidateGroup = { s1: number; i1: number; s2: number; i2: number };
  const candidateGroups: CandidateGroup[] = [];

  // Intra-sector candidates
  for (let i = 0; i < planetsPerSector; i++) {
    for (let j = i + 1; j < planetsPerSector; j++) {
      // Check if (0, i) <-> (0, j) is already present
      const p1 = `p-0-${i}`;
      const p2 = `p-0-${j}`;
      const key = p1 < p2 ? `${p1}---${p2}` : `${p2}---${p1}`;
      if (!edgeSet.has(key)) {
        candidateGroups.push({ s1: 0, i1: i, s2: 0, i2: j });
      }
    }
  }

  // Inter-sector candidates (for each delta from 1 to Math.floor(playerCount / 2))
  for (let delta = 1; delta <= Math.floor(playerCount / 2); delta++) {
    for (let i = 0; i < planetsPerSector; i++) {
      for (let j = 0; j < planetsPerSector; j++) {
        // In 2-player mode, (0, i) <-> (1, j) is symmetric with (1, i) <-> (0, j) if i == j or reversed.
        const p1 = `p-0-${i}`;
        const p2 = `p-${delta}-${j}`;
        const key = p1 < p2 ? `${p1}---${p2}` : `${p2}---${p1}`;
        if (!edgeSet.has(key)) {
          // Avoid duplicate group in 2-player when i > j
          if (playerCount === 2 && delta === 1 && i > j) {
            continue;
          }
          candidateGroups.push({ s1: 0, i1: i, s2: delta, i2: j });
        }
      }
    }
  }

  // Shuffle candidate groups deterministically using rng
  for (let i = candidateGroups.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const temp = candidateGroups[i]!;
    candidateGroups[i] = candidateGroups[j]!;
    candidateGroups[j] = temp;
  }

  const numExtraToTake = Math.floor(candidateGroups.length * extraRoutes);
  for (let idx = 0; idx < numExtraToTake; idx++) {
    const cand = candidateGroups[idx]!;
    addSymmetricEdge(cand.s1, cand.i1, cand.s2, cand.i2);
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
