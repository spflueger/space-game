import type { Fleet, Planet, Route, SendForcesOrder } from "../types.js";

export interface DeparturesResult {
  updatedPlanets: Record<string, Planet>;
  launchedFleets: Fleet[];
}

export interface MovementAdvanceResult {
  inTransitFleets: Fleet[];
  arrivingFleets: Fleet[];
}

export interface PlanetArrivals {
  planetId: string;
  friendlyFleets: Fleet[];
  hostileFleetsByPlayer: Record<string, Fleet[]>;
  totalFriendlyForces: number;
  totalHostileForcesByPlayer: Record<string, number>;
}

/**
 * Executes departures for accepted SEND_FORCES orders:
 * 1. Deducts forces from origin planets.
 * 2. Creates new in-transit Fleet objects with route distance.
 *
 * Does not mutate input planets.
 */
export function executeDepartures(
  planets: Record<string, Planet>,
  routes: Route[],
  orders: SendForcesOrder[],
  startFleetIdCounter = 1
): DeparturesResult {
  const updatedPlanets: Record<string, Planet> = {};
  for (const [id, planet] of Object.entries(planets)) {
    updatedPlanets[id] = { ...planet };
  }

  // Pre-index route distances: `${from}-->${to}`
  const routeDistances: Record<string, number> = {};
  for (const route of routes) {
    routeDistances[`${route.from}-->${route.to}`] = route.distance;
  }

  const launchedFleets: Fleet[] = [];
  let fleetCounter = startFleetIdCounter;

  for (const order of orders) {
    const origin = updatedPlanets[order.planetId];
    if (!origin) continue;

    const routeKey = `${order.planetId}-->${order.toPlanetId}`;
    const distance = routeDistances[routeKey] ?? 1;

    origin.forces -= order.forces;

    launchedFleets.push({
      id: `fleet-${fleetCounter++}`,
      ownerId: order.playerId,
      from: order.planetId,
      to: order.toPlanetId,
      forces: order.forces,
      remainingDistance: distance,
    });
  }

  return { updatedPlanets, launchedFleets };
}

/**
 * Advances all fleets currently in transit by 1 unit of distance.
 * Returns fleets that are still in transit and fleets that have arrived (remainingDistance <= 0).
 */
export function advanceFleets(fleets: Fleet[]): MovementAdvanceResult {
  const inTransitFleets: Fleet[] = [];
  const arrivingFleets: Fleet[] = [];

  for (const fleet of fleets) {
    const remainingDistance = fleet.remainingDistance - 1;
    const updatedFleet: Fleet = {
      ...fleet,
      remainingDistance,
    };

    if (remainingDistance <= 0) {
      arrivingFleets.push(updatedFleet);
    } else {
      inTransitFleets.push(updatedFleet);
    }
  }

  return { inTransitFleets, arrivingFleets };
}

/**
 * Groups arriving fleets by destination planet and classifies them as friendly or hostile
 * relative to the current planet owner.
 *
 * For multiple arrivals:
 * - Friendly fleets reinforce the planet's defenders.
 * - Hostile fleets from the same player are combined.
 * - Hostile fleets from different players are ordered deterministically by playerId.
 */
export function groupArrivalsByPlanet(
  planets: Record<string, Planet>,
  arrivingFleets: Fleet[]
): Record<string, PlanetArrivals> {
  const arrivalsByPlanet: Record<string, PlanetArrivals> = {};

  for (const fleet of arrivingFleets) {
    const planet = planets[fleet.to];
    if (!planet) continue;

    if (!arrivalsByPlanet[fleet.to]) {
      arrivalsByPlanet[fleet.to] = {
        planetId: fleet.to,
        friendlyFleets: [],
        hostileFleetsByPlayer: {},
        totalFriendlyForces: 0,
        totalHostileForcesByPlayer: {},
      };
    }

    const record = arrivalsByPlanet[fleet.to]!;
    const isFriendly = planet.ownerId !== null && fleet.ownerId === planet.ownerId;

    if (isFriendly) {
      record.friendlyFleets.push(fleet);
      record.totalFriendlyForces += fleet.forces;
    } else {
      if (!record.hostileFleetsByPlayer[fleet.ownerId]) {
        record.hostileFleetsByPlayer[fleet.ownerId] = [];
        record.totalHostileForcesByPlayer[fleet.ownerId] = 0;
      }
      record.hostileFleetsByPlayer[fleet.ownerId]!.push(fleet);
      record.totalHostileForcesByPlayer[fleet.ownerId]! += fleet.forces;
    }
  }

  return arrivalsByPlanet;
}
