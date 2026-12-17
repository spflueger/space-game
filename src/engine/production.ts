import type { GameConfig } from "../config.js";
import type { GenerateOrder, Planet, Route, ScanIntel, ScanOrder } from "../types.js";

export interface ProductionResult {
  updatedPlanets: Record<string, Planet>;
  /** Forces gained by planet id */
  productionGainedByPlanet: Record<string, number>;
}

/**
 * Applies passive production and GENERATE actions to planets.
 *
 * Rules:
 * - Every owned planet gains its `productionRate` forces (or config.passiveProduction).
 * - Neutral planets do NOT gain passive production.
 * - Every valid GENERATE order adds `generateBonus` forces.
 * - If a planet changed ownership during this round's combat (conqueredPlanetIds),
 *   any GENERATE action ordered on it by its previous owner is void: it does not benefit
 *   the new owner, nor the previous owner.
 */
export function applyProduction(
  planets: Record<string, Planet>,
  generateOrders: GenerateOrder[],
  conqueredPlanetIds: Set<string>,
  config: Pick<GameConfig, "passiveProduction" | "generateBonus">,
  /** Planets that produce nothing this round: after a conquest or while contested (DDR-003) */
  blockedPlanetIds: ReadonlySet<string> = new Set(),
  /**
   * Planets that get passive production (DDR-009 §5 production network); null = every owned
   * planet. GENERATE and card production are not affected.
   */
  passiveEligible: ReadonlySet<string> | null = null
): ProductionResult {
  const updatedPlanets: Record<string, Planet> = {};
  const productionGainedByPlanet: Record<string, number> = {};

  for (const [id, planet] of Object.entries(planets)) {
    updatedPlanets[id] = { ...planet };
    productionGainedByPlanet[id] = 0;
  }

  // 1. Passive production for current owners
  for (const planet of Object.values(updatedPlanets)) {
    if (planet.ownerId !== null && !blockedPlanetIds.has(planet.id) && (passiveEligible === null || passiveEligible.has(planet.id))) {
      const rate = planet.productionRate ?? config.passiveProduction;
      planet.forces += rate;
      productionGainedByPlanet[planet.id] = (productionGainedByPlanet[planet.id] || 0) + rate;
    }
  }

  // 2. GENERATE bonus
  for (const order of generateOrders) {
    // If the planet was conquered this round, the GENERATE action is void
    if (conqueredPlanetIds.has(order.planetId) || blockedPlanetIds.has(order.planetId)) {
      continue;
    }

    const planet = updatedPlanets[order.planetId];
    if (planet && planet.ownerId === order.playerId) {
      // A card's Produce carries its own amount (DDR-004 §4)
      const amount = order.amount ?? config.generateBonus;
      planet.forces += amount;
      productionGainedByPlanet[order.planetId] = (productionGainedByPlanet[order.planetId] || 0) + amount;
    }
  }

  return { updatedPlanets, productionGainedByPlanet };
}

/**
 * Resolves SCAN orders, collecting visible planet forces for each player for the upcoming round.
 *
 * Rules:
 * - SCAN reveals exact forces on every planet within `scanRadius` route-hops of the origin planet.
 * - Origin planet itself is within 0 hops.
 * - A SCAN from a planet that was lost / conquered in this round's combat is void.
 * - Returns a map of playerId -> ScanIntel.
 */
export function resolveScans(
  planets: Record<string, Planet>,
  routes: Route[],
  scanOrders: ScanOrder[],
  conqueredPlanetIds: Set<string>,
  currentRound: number,
  config: Pick<GameConfig, "scanRadius">,
  /** Route steps of one Scan order (DDR-007 §3 equipment); default the setting */
  radiusOf: (order: ScanOrder) => number = () => config.scanRadius
): Record<string, ScanIntel> {
  // Build adjacency graph
  const adj: Record<string, string[]> = {};
  for (const id of Object.keys(planets)) {
    adj[id] = [];
  }
  for (const route of routes) {
    if (adj[route.from]) {
      adj[route.from].push(route.to);
    }
  }

  // Helper BFS to find all planets within `scanRadius` hops
  function getPlanetsWithinRadius(originId: string, radius: number): string[] {
    const visited = new Set<string>([originId]);
    const queue: Array<{ id: string; dist: number }> = [{ id: originId, dist: 0 }];

    while (queue.length > 0) {
      const { id, dist } = queue.shift()!;
      if (dist < radius) {
        for (const neighbor of adj[id] || []) {
          if (!visited.has(neighbor)) {
            visited.add(neighbor);
            queue.push({ id: neighbor, dist: dist + 1 });
          }
        }
      }
    }
    return Array.from(visited);
  }

  const scanIntelByPlayer: Record<string, ScanIntel> = {};

  for (const order of scanOrders) {
    // If planet was conquered this round, SCAN is void
    if (conqueredPlanetIds.has(order.planetId)) {
      continue;
    }

    const origin = planets[order.planetId];
    if (!origin || origin.ownerId !== order.playerId) {
      continue;
    }

    if (!scanIntelByPlayer[order.playerId]) {
      scanIntelByPlayer[order.playerId] = {
        round: currentRound,
        planetForces: {},
        planets: {},
      };
    }

    const intel = scanIntelByPlayer[order.playerId]!;
    if (!intel.planets) {
      intel.planets = {};
    }
    const scannedIds = getPlanetsWithinRadius(order.planetId, radiusOf(order));
    for (const pId of scannedIds) {
      const targetPlanet = planets[pId];
      if (targetPlanet) {
        intel.planetForces[pId] = targetPlanet.forces;
        intel.planets[pId] = {
          round: currentRound,
          forces: targetPlanet.forces,
          ownerId: targetPlanet.ownerId,
          source: "scan",
        };
      }
    }
  }

  return scanIntelByPlayer;
}
