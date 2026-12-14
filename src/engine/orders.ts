import type { GameConfig } from "../config.js";
import type { GameState, Order, RetreatOrder, SendForcesOrder } from "../types.js";

export interface OrderRejection {
  order: Order;
  reason: string;
}

export interface ValidationResult {
  valid: boolean;
  acceptedOrders: Order[];
  rejectedOrders: OrderRejection[];
}

/**
 * Calculates a player's action budget for the current round:
 * actionsPerPlanet * planets owned at round start.
 */
export function actionBudget(
  state: Pick<GameState, "planets">,
  playerId: string,
  config: Pick<GameConfig, "actionsPerPlanet">
): number {
  const ownedPlanetCount = Object.values(state.planets).filter(
    (p) => p.ownerId === playerId
  ).length;
  return ownedPlanetCount * config.actionsPerPlanet;
}

/**
 * Validates a list of orders submitted by a player.
 *
 * Rules:
 * 1. The total number of orders must not exceed the player's action budget.
 *    If total orders > budget, orders beyond the budget limit are rejected.
 * 2. Each order must originate from a planet owned by the player.
 * 3. For SEND_FORCES:
 *    - Destination planet must be directly adjacent via a route.
 *    - forces must be an integer > 0.
 *    - The sum of forces dispatched from a planet across all SEND_FORCES orders
 *      must not exceed the forces stationed on that planet.
 * 4. Multiple actions on the same planet are allowed within budget.
 */
export function validateOrders(
  state: Pick<GameState, "planets" | "routes"> & Partial<Pick<GameState, "round" | "sieges">>,
  playerId: string,
  orders: Order[],
  config: Pick<GameConfig, "actionsPerPlanet"> &
    Partial<Pick<GameConfig, "maxGeneratePerPlanet" | "retreatCostsAction" | "siegeBlocksPlanet">>
): ValidationResult {
  const budget = actionBudget(state, playerId, config);
  const acceptedOrders: Order[] = [];
  const rejectedOrders: OrderRejection[] = [];

  // Track forces allocated per origin planet
  const allocatedForces: Record<string, number> = {};
  // GENERATE orders accepted per planet, for the cap (DDR-003 §7)
  const generateCount: Record<string, number> = {};
  const maxGenerate = config.maxGeneratePerPlanet ?? 0;
  const round = state.round ?? 0;
  /** Actions spent so far: a RETREAT is free unless retreatCostsAction (DDR-003 §6) */
  let spent = 0;
  const retreatCosts = config.retreatCostsAction ?? false;
  const retreatedFrom = new Set<string>();

  // Build adjacency set for fast lookup: `${from}-->${to}`
  const adjacency = new Set<string>();
  for (const route of state.routes) {
    adjacency.add(`${route.from}-->${route.to}`);
  }

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i]!;

    const costsAction = order.type !== "RETREAT" || retreatCosts;

    // Rule 1: Action budget limit
    if (costsAction && spent >= budget) {
      rejectedOrders.push({
        order,
        reason: `Action budget exceeded (maximum ${budget} actions allowed)`,
      });
      continue;
    }

    // Check player ownership of order
    if (order.playerId !== playerId) {
      rejectedOrders.push({
        order,
        reason: `Order playerId '${order.playerId}' does not match submitting player '${playerId}'`,
      });
      continue;
    }

    if (order.type === "RETREAT") {
      const reason = retreatRejection(state, playerId, order as RetreatOrder, adjacency, retreatedFrom);
      if (reason) {
        rejectedOrders.push({ order, reason });
        continue;
      }
      retreatedFrom.add(order.planetId);
      if (costsAction) spent++;
      acceptedOrders.push(order);
      continue;
    }

    // Rule 2: Origin planet exists and is owned by the player
    const originPlanet = state.planets[order.planetId];
    if (!originPlanet) {
      rejectedOrders.push({
        order,
        reason: `Planet '${order.planetId}' does not exist`,
      });
      continue;
    }

    if (originPlanet.ownerId !== playerId) {
      rejectedOrders.push({
        order,
        reason: `Player '${playerId}' does not own planet '${order.planetId}'`,
      });
      continue;
    }

    // Specific order validation
    if (order.type === "SEND_FORCES") {
      const sendOrder = order as SendForcesOrder;

      // Check destination existence
      const destPlanet = state.planets[sendOrder.toPlanetId];
      if (!destPlanet) {
        rejectedOrders.push({
          order,
          reason: `Destination planet '${sendOrder.toPlanetId}' does not exist`,
        });
        continue;
      }

      // Check adjacency
      if (!adjacency.has(`${order.planetId}-->${sendOrder.toPlanetId}`)) {
        rejectedOrders.push({
          order,
          reason: `No route exists between '${order.planetId}' and '${sendOrder.toPlanetId}'`,
        });
        continue;
      }

      // Check positive integer forces
      if (
        !Number.isInteger(sendOrder.forces) ||
        sendOrder.forces <= 0
      ) {
        rejectedOrders.push({
          order,
          reason: `Forces to send must be a positive integer, got ${sendOrder.forces}`,
        });
        continue;
      }

      // Check available forces on origin planet
      const currentAllocated = allocatedForces[order.planetId] || 0;
      if (currentAllocated + sendOrder.forces > originPlanet.forces) {
        rejectedOrders.push({
          order,
          reason: `Insufficient forces on planet '${order.planetId}': requires ${currentAllocated + sendOrder.forces}, available ${originPlanet.forces}`,
        });
        continue;
      }

      allocatedForces[order.planetId] = currentAllocated + sendOrder.forces;
      spent++;
      acceptedOrders.push(order);
    } else if (
      (order.type === "GENERATE" || order.type === "SCAN") &&
      (config.siegeBlocksPlanet ?? true) &&
      isContested(state, order.planetId)
    ) {
      rejectedOrders.push({
        order,
        reason: `Planet '${order.planetId}' is contested: no ${order.type} during the siege`,
      });
      continue;
    } else if (order.type === "GENERATE") {
      const blockedUntil = originPlanet.productionBlockedUntilRound;
      if (blockedUntil !== undefined && round <= blockedUntil) {
        rejectedOrders.push({
          order,
          reason: `Planet '${order.planetId}' cannot produce until round ${blockedUntil + 1} (recently conquered)`,
        });
        continue;
      }
      const count = generateCount[order.planetId] ?? 0;
      if (maxGenerate > 0 && count >= maxGenerate) {
        rejectedOrders.push({
          order,
          reason: `At most ${maxGenerate} GENERATE per planet per round`,
        });
        continue;
      }
      generateCount[order.planetId] = count + 1;
      spent++;
      acceptedOrders.push(order);
    } else if (order.type === "SCAN") {
      spent++;
      acceptedOrders.push(order);
    } else {
      rejectedOrders.push({
        order,
        reason: `Unknown order type '${(order as any).type}'`,
      });
    }
  }

  return {
    valid: rejectedOrders.length === 0,
    acceptedOrders,
    rejectedOrders,
  };
}

/** True while a planet is under siege (DDR-003 §4). */
export function isContested(state: Partial<Pick<GameState, "sieges">>, planetId: string): boolean {
  const siege = state.sieges?.[planetId];
  return !!siege && Object.values(siege.landed).some((n) => n > 0);
}

/** Why a RETREAT is invalid, or null (DDR-003 §6). */
function retreatRejection(
  state: Pick<GameState, "planets"> & Partial<Pick<GameState, "sieges">>,
  playerId: string,
  order: RetreatOrder,
  adjacency: Set<string>,
  retreatedFrom: Set<string>
): string | null {
  if (!state.planets[order.planetId]) return `Planet '${order.planetId}' does not exist`;
  if ((state.sieges?.[order.planetId]?.landed[playerId] ?? 0) <= 0) {
    return `No landed forces of '${playerId}' on '${order.planetId}' to retreat`;
  }
  if (retreatedFrom.has(order.planetId)) return `Already retreating from '${order.planetId}'`;
  if (!state.planets[order.toPlanetId]) return `Destination planet '${order.toPlanetId}' does not exist`;
  if (!adjacency.has(`${order.planetId}-->${order.toPlanetId}`)) {
    return `No route exists between '${order.planetId}' and '${order.toPlanetId}'`;
  }
  return null;
}
