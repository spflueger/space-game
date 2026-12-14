import type { Fleet, GameState, Player, Route } from "../types.js";
import type { GameConfig } from "../config.js";
import { actionBudget as computeActionBudget } from "./orders.js";

export interface PlanetView {
  id: string;
  name: string;
  ownerId: string | null;
  /** Exact forces count if visible (owned by player or revealed by recent scan), otherwise null */
  forces: number | null;
  productionRate: number;
  sector?: number;
  position?: { x: number; y: number };
  /** Own planets only: true while the planet cannot produce or GENERATE (DDR-003 §7) */
  productionBlocked?: boolean;
  /** True while the planet is under siege, shown only to the players involved (DDR-003 §4) */
  contested?: boolean;
  /** Landed attacker units per player on a contested planet, shown only to the players involved */
  landed?: Record<string, number>;
}

export interface PlayerView {
  round: number;
  playerId: string;
  planets: Record<string, PlanetView>;
  routes: Route[];
  players: Record<string, Player>;
  /** Only this player's fleets in transit are included */
  fleets: Fleet[];
  isGameOver: boolean;
  winnerId: string | null;
  /** Action budget available to the player this round */
  actionBudget: number;
  /** GENERATE orders allowed per planet per round (0 = unlimited, DDR-003 §7) */
  maxGeneratePerPlanet?: number;
  /** Whether a RETREAT order uses an action (DDR-003 §6) */
  retreatCostsAction?: boolean;
  /** Where unused actions go at resolve time (DDR-003 §9); "off" = they are lost */
  autoGenerate?: GameConfig["autoGenerate"];
  /** Whether a contested planet's owner gets no production, Generate or Scan there (DDR-003 §4) */
  siegeBlocksPlanet?: boolean;
}

/**
 * Derives a fog-of-war filtered view for a specific player (SPEC §3.4).
 *
 * Rules:
 * - Topology (planets, positions, routes) is fully visible to all players.
 * - Forces on a planet are visible ONLY IF:
 *     1. The planet is owned by playerId, OR
 *     2. playerId has active scan or combat intel on it (from state.scanIntel[playerId]).
 *        An active scan is live (current forces and owner); combat intel is a snapshot.
 * - Ownership is visible for own planets and planets with active intel. Other planets show their
 *   owner only when `fogHidesOwnership` is off; under fog they show the last known owner, if any
 *   (forces stay hidden), otherwise none.
 * - Fleets in transit are visible ONLY to their owner.
 * - Pure function: returns a new object without mutating `state`.
 */
export function getPlayerView(
  state: GameState,
  playerId: string,
  config?: Partial<
    Pick<
      GameConfig,
      | "fogHidesOwnership"
      | "actionsPerPlanet"
      | "maxGeneratePerPlanet"
      | "retreatCostsAction"
      | "autoGenerate"
      | "siegeBlocksPlanet"
    >
  >
): PlayerView {
  const fogHidesOwnership = config?.fogHidesOwnership ?? false;
  const playerIntel = state.scanIntel[playerId];
  const intelForces = playerIntel?.planetForces || {};
  const intelPlanets = playerIntel?.planets || {};
  const lastKnownOwners = playerIntel?.lastKnownOwners || {};

  const planetsView: Record<string, PlanetView> = {};

  for (const [id, planet] of Object.entries(state.planets)) {
    const isOwn = planet.ownerId === playerId;
    const planetIntel = intelPlanets[id];
    const hasIntel = planetIntel !== undefined || intelForces[id] !== undefined;
    // An active scan is live: it shows the planet as it is now. Combat intel is a snapshot.
    const isLiveScan = planetIntel?.source === "scan";

    const knownForces = isOwn || isLiveScan
      ? planet.forces
      : planetIntel !== undefined
      ? planetIntel.forces
      : intelForces[id] !== undefined
      ? intelForces[id]!
      : null;

    let visibleOwnerId: string | null;
    if (isOwn) {
      visibleOwnerId = playerId;
    } else if (isLiveScan) {
      visibleOwnerId = planet.ownerId;
    } else if (hasIntel) {
      visibleOwnerId = planetIntel?.ownerId !== undefined ? planetIntel.ownerId : planet.ownerId;
    } else if (!fogHidesOwnership) {
      visibleOwnerId = planet.ownerId;
    } else {
      // Under fog: the last known owner (e.g. who took it from us), possibly stale; forces stay hidden
      visibleOwnerId = lastKnownOwners[id]?.ownerId ?? null;
    }

    planetsView[id] = {
      id: planet.id,
      name: planet.name,
      ownerId: visibleOwnerId,
      forces: knownForces,
      productionRate: planet.productionRate,
      sector: planet.sector,
      position: planet.position ? { ...planet.position } : undefined,
    };
    if (isOwn && planet.productionBlockedUntilRound !== undefined && state.round <= planet.productionBlockedUntilRound) {
      planetsView[id]!.productionBlocked = true;
    }

    // Siege (DDR-003 §4): the defender sees the landed forces, landed attackers see the defenders
    // and each other. Uninvolved players see nothing of it.
    const siege = state.sieges?.[id];
    const isLanded = (siege?.landed[playerId] ?? 0) > 0;
    if (siege && (isOwn || isLanded)) {
      const pv = planetsView[id]!;
      pv.contested = true;
      pv.landed = { ...siege.landed };
      if (isLanded) {
        pv.forces = planet.forces;
        pv.ownerId = planet.ownerId;
      }
    }
  }

  // Fleets: only own fleets
  const ownFleets = state.fleets.filter((f) => f.ownerId === playerId).map((f) => ({ ...f }));

  // Action budget: actionsPerPlanet (default 1) per planet owned at round start, as the engine validates it
  const actionBudget = computeActionBudget(state, playerId, {
    actionsPerPlanet: config?.actionsPerPlanet ?? 1,
  });

  return {
    round: state.round,
    playerId,
    planets: planetsView,
    routes: state.routes.map((r) => ({ ...r })),
    // Other players' home planet ids stay server-side (only the viewer's own is sent)
    players: Object.fromEntries(
      Object.entries(state.players).map(([id, p]) => {
        if (id === playerId || p.homePlanetId === undefined) return [id, { ...p }];
        const { homePlanetId: _hidden, ...rest } = p;
        return [id, rest];
      })
    ),
    fleets: ownFleets,
    isGameOver: state.isGameOver ?? false,
    winnerId: state.winnerId ?? null,
    actionBudget,
    maxGeneratePerPlanet: config?.maxGeneratePerPlanet ?? 0,
    retreatCostsAction: config?.retreatCostsAction ?? false,
    autoGenerate: config?.autoGenerate ?? "off",
    siegeBlocksPlanet: config?.siegeBlocksPlanet ?? true,
  };
}
