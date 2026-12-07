import type { Order, SendForcesOrder, GenerateOrder, ScanOrder } from "../types.js";
import type { PlayerView } from "../engine/view.js";

export interface OrderDraftState {
  playerId: string;
  totalBudget: number;
  spentBudget: number;
  remainingBudget: number;
  allocatedForcesByPlanet: Record<string, number>;
  orders: Order[];
}

export function createOrderDraftState(view: PlayerView): OrderDraftState {
  const allocatedForces: Record<string, number> = {};
  for (const id of Object.keys(view.planets)) {
    allocatedForces[id] = 0;
  }

  return {
    playerId: view.playerId,
    totalBudget: view.actionBudget,
    spentBudget: 0,
    remainingBudget: view.actionBudget,
    allocatedForcesByPlanet: allocatedForces,
    orders: [],
  };
}

export function addSendForcesOrder(
  state: OrderDraftState,
  view: PlayerView,
  originPlanetId: string,
  targetPlanetId: string,
  forces: number
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (state.remainingBudget <= 0) {
    return { success: false, error: "Action budget reached", nextState: state };
  }

  const origin = view.planets[originPlanetId];
  if (!origin || origin.ownerId !== state.playerId) {
    return { success: false, error: "Origin planet is not owned by player", nextState: state };
  }

  if (!Number.isInteger(forces) || forces <= 0) {
    return { success: false, error: "Forces must be a positive integer", nextState: state };
  }

  const currentAllocated = state.allocatedForcesByPlanet[originPlanetId] || 0;
  const availableForces = (origin.forces ?? 0) - currentAllocated;

  if (forces > availableForces) {
    return {
      success: false,
      error: `Cannot send ${forces} forces: only ${availableForces} available`,
      nextState: state,
    };
  }

  // Check route adjacency
  const hasRoute = view.routes.some(
    (r) => r.from === originPlanetId && r.to === targetPlanetId
  );
  if (!hasRoute) {
    return { success: false, error: "No direct route between planets", nextState: state };
  }

  const order: SendForcesOrder = {
    type: "SEND_FORCES",
    playerId: state.playerId,
    planetId: originPlanetId,
    toPlanetId: targetPlanetId,
    forces,
  };

  const nextState: OrderDraftState = {
    ...state,
    spentBudget: state.spentBudget + 1,
    remainingBudget: state.remainingBudget - 1,
    allocatedForcesByPlanet: {
      ...state.allocatedForcesByPlanet,
      [originPlanetId]: currentAllocated + forces,
    },
    orders: [...state.orders, order],
  };

  return { success: true, nextState };
}

export function addGenerateOrder(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (state.remainingBudget <= 0) {
    return { success: false, error: "Action budget reached", nextState: state };
  }

  const planet = view.planets[planetId];
  if (!planet || planet.ownerId !== state.playerId) {
    return { success: false, error: "Planet is not owned by player", nextState: state };
  }

  const order: GenerateOrder = {
    type: "GENERATE",
    playerId: state.playerId,
    planetId,
  };

  const nextState: OrderDraftState = {
    ...state,
    spentBudget: state.spentBudget + 1,
    remainingBudget: state.remainingBudget - 1,
    orders: [...state.orders, order],
  };

  return { success: true, nextState };
}

export function addScanOrder(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (state.remainingBudget <= 0) {
    return { success: false, error: "Action budget reached", nextState: state };
  }

  const planet = view.planets[planetId];
  if (!planet || planet.ownerId !== state.playerId) {
    return { success: false, error: "Planet is not owned by player", nextState: state };
  }

  const order: ScanOrder = {
    type: "SCAN",
    playerId: state.playerId,
    planetId,
  };

  const nextState: OrderDraftState = {
    ...state,
    spentBudget: state.spentBudget + 1,
    remainingBudget: state.remainingBudget - 1,
    orders: [...state.orders, order],
  };

  return { success: true, nextState };
}

export function removeDraftOrder(state: OrderDraftState, index: number): OrderDraftState {
  if (index < 0 || index >= state.orders.length) return state;

  const orderToRemove = state.orders[index]!;
  const newOrders = state.orders.filter((_, i) => i !== index);

  const newAllocated = { ...state.allocatedForcesByPlanet };
  if (orderToRemove.type === "SEND_FORCES") {
    const sendOrder = orderToRemove as SendForcesOrder;
    newAllocated[sendOrder.planetId] = Math.max(
      0,
      (newAllocated[sendOrder.planetId] || 0) - sendOrder.forces
    );
  }

  return {
    ...state,
    spentBudget: state.spentBudget - 1,
    remainingBudget: state.remainingBudget + 1,
    allocatedForcesByPlanet: newAllocated,
    orders: newOrders,
  };
}

/**
 * Returns the count of GENERATE orders currently drafted on a planet.
 */
export function getPlanetGenerateCount(
  state: OrderDraftState | null,
  planetId: string
): number {
  if (!state) return 0;
  return state.orders.filter(
    (o) => o.planetId === planetId && o.type === "GENERATE"
  ).length;
}

/**
 * Returns the currently active bubble action ("GENERATE" | "SCAN") for a planet, or null if none.
 */
export function getPlanetActiveBubbleAction(
  state: OrderDraftState | null,
  planetId: string
): "GENERATE" | "SCAN" | null {
  if (!state) return null;
  const order = state.orders.find(
    (o) => o.planetId === planetId && (o.type === "GENERATE" || o.type === "SCAN")
  );
  if (!order) return null;
  return order.type as "GENERATE" | "SCAN";
}

export interface ToggleBubbleActionResult {
  success: boolean;
  error?: string;
  nextState: OrderDraftState;
  action: "applied" | "switched" | "cancelled" | "stacked" | "decremented";
}

/**
 * Handles clicking a quick-action bubble (GENERATE or SCAN) with support for stacking GENERATE orders:
 *
 * 1. For SCAN:
 *    - If SCAN is already active, cancels it (toggle off).
 *    - If GENERATE was active (single or stacked), cancels all GENERATE orders (refunds budget) and applies SCAN.
 *    - If nothing was active, applies SCAN within budget.
 *
 * 2. For GENERATE:
 *    - If SCAN was active, cancels SCAN and applies 1 GENERATE.
 *    - If GENERATE is already active:
 *        - If remainingBudget > 0: stacks another GENERATE order.
 *        - If remainingBudget === 0: resets/cancels all GENERATE orders on this planet (refunds budget so you can easily unassign).
 *    - If no bubble action was active:
 *        - If remainingBudget > 0: applies 1 GENERATE.
 *        - If remainingBudget === 0: returns error "Action budget reached".
 */
export function toggleOrSwitchBubbleAction(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string,
  targetAction: "GENERATE" | "SCAN"
): ToggleBubbleActionResult {
  const planet = view.planets[planetId];
  if (!planet || planet.ownerId !== state.playerId) {
    return {
      success: false,
      error: "Planet is not owned by player",
      nextState: state,
      action: "cancelled",
    };
  }

  // Check what is currently on this planet
  const existingScanIdx = state.orders.findIndex(
    (o) => o.planetId === planetId && o.type === "SCAN"
  );
  const existingGenCount = state.orders.filter(
    (o) => o.planetId === planetId && o.type === "GENERATE"
  ).length;

  if (targetAction === "SCAN") {
    // If SCAN was already active -> toggle off / cancel
    if (existingScanIdx !== -1) {
      const nextState = removeDraftOrder(state, existingScanIdx);
      return { success: true, nextState, action: "cancelled" };
    }

    // If GENERATE was active -> cancel all GENERATE orders first, refunding budget
    let cleanState = state;
    while (true) {
      const idx = cleanState.orders.findIndex(
        (o) => o.planetId === planetId && o.type === "GENERATE"
      );
      if (idx === -1) break;
      cleanState = removeDraftOrder(cleanState, idx);
    }

    // Now apply SCAN
    const addRes = addScanOrder(cleanState, view, planetId);
    if (!addRes.success) {
      return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
    }
    return {
      success: true,
      nextState: addRes.nextState,
      action: existingGenCount > 0 ? "switched" : "applied",
    };
  }

  // targetAction === "GENERATE"
  // 1. If SCAN was active -> cancel SCAN and apply 1 GENERATE
  if (existingScanIdx !== -1) {
    const cleanState = removeDraftOrder(state, existingScanIdx);
    const addRes = addGenerateOrder(cleanState, view, planetId);
    if (!addRes.success) {
      return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
    }
    return { success: true, nextState: addRes.nextState, action: "switched" };
  }

  // 2. If GENERATE is already active:
  if (existingGenCount > 0) {
    // If budget remains, stack another GENERATE order
    if (state.remainingBudget > 0) {
      const addRes = addGenerateOrder(state, view, planetId);
      if (!addRes.success) {
        return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
      }
      return { success: true, nextState: addRes.nextState, action: "stacked" };
    }

    // If no budget remains, wrap around: cancel/reset all GENERATE on this planet
    let resetState = state;
    while (true) {
      const idx = resetState.orders.findIndex(
        (o) => o.planetId === planetId && o.type === "GENERATE"
      );
      if (idx === -1) break;
      resetState = removeDraftOrder(resetState, idx);
    }
    return { success: true, nextState: resetState, action: "cancelled" };
  }

  // 3. No bubble action was active -> add first GENERATE
  const addRes = addGenerateOrder(state, view, planetId);
  if (!addRes.success) {
    return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
  }
  return { success: true, nextState: addRes.nextState, action: "applied" };
}

/**
 * Increments one GENERATE order on the given planet without wrapping around when full.
 */
export function incrementGenerateAction(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string
): ToggleBubbleActionResult {
  const planet = view.planets[planetId];
  if (!planet || planet.ownerId !== state.playerId) {
    return {
      success: false,
      error: "Planet is not owned by player",
      nextState: state,
      action: "cancelled",
    };
  }

  // If SCAN was active, cancel it first
  const existingScanIdx = state.orders.findIndex(
    (o) => o.planetId === planetId && o.type === "SCAN"
  );
  let cleanState = state;
  if (existingScanIdx !== -1) {
    cleanState = removeDraftOrder(state, existingScanIdx);
  }

  if (cleanState.remainingBudget <= 0) {
    return {
      success: false,
      error: "Action budget reached",
      nextState: state,
      action: "cancelled",
    };
  }

  const addRes = addGenerateOrder(cleanState, view, planetId);
  if (!addRes.success) {
    return {
      success: false,
      error: addRes.error,
      nextState: state,
      action: "cancelled",
    };
  }

  return {
    success: true,
    nextState: addRes.nextState,
    action: "stacked",
  };
}

/**
 * Decrements one GENERATE order on the given planet (or cancels SCAN).
 */
export function decrementBubbleAction(
  state: OrderDraftState,
  planetId: string
): ToggleBubbleActionResult {
  // Find last GENERATE or SCAN on this planet
  let lastIdx = -1;
  for (let i = state.orders.length - 1; i >= 0; i--) {
    const o = state.orders[i]!;
    if (o.planetId === planetId && (o.type === "GENERATE" || o.type === "SCAN")) {
      lastIdx = i;
      break;
    }
  }

  if (lastIdx === -1) {
    return { success: true, nextState: state, action: "cancelled" };
  }

  const nextState = removeDraftOrder(state, lastIdx);
  return { success: true, nextState, action: "decremented" };
}



/** Indexes of the queued sends from `originPlanetId` to `targetPlanetId`, oldest first. */
function sendOrderIndexes(state: OrderDraftState, originPlanetId: string, targetPlanetId: string): number[] {
  const indexes: number[] = [];
  state.orders.forEach((o, i) => {
    if (o.type === "SEND_FORCES" && o.planetId === originPlanetId && o.toPlanetId === targetPlanetId) {
      indexes.push(i);
    }
  });
  return indexes;
}

/**
 * Changes the units of a queued send by one (the +/− on a planned-order arrow).
 * - +1 adds a unit to the newest matching send, if the origin has a unit left. No extra action.
 * - −1 takes a unit from the newest matching send. A send that would drop to 0 is removed and its
 *   action refunded, but the route never drops below 1 unit in total: removing is the × button.
 */
export function adjustSendForces(
  state: OrderDraftState,
  view: PlayerView,
  originPlanetId: string,
  targetPlanetId: string,
  delta: 1 | -1
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const indexes = sendOrderIndexes(state, originPlanetId, targetPlanetId);
  if (indexes.length === 0) {
    return { success: false, error: "No queued send on this route", nextState: state };
  }
  const lastIndex = indexes[indexes.length - 1]!;
  const last = state.orders[lastIndex] as SendForcesOrder;
  const allocated = state.allocatedForcesByPlanet[originPlanetId] || 0;

  if (delta > 0) {
    const available = (view.planets[originPlanetId]?.forces ?? 0) - allocated;
    if (available <= 0) {
      return { success: false, error: "No forces left on this planet", nextState: state };
    }
  } else {
    const total = indexes.reduce((sum, i) => sum + (state.orders[i] as SendForcesOrder).forces, 0);
    if (total <= 1) {
      return { success: false, error: "At least 1 unit: use × to remove the order", nextState: state };
    }
    if (last.forces <= 1) {
      return { success: true, nextState: removeDraftOrder(state, lastIndex) };
    }
  }

  const orders = [...state.orders];
  orders[lastIndex] = { ...last, forces: last.forces + delta };
  return {
    success: true,
    nextState: {
      ...state,
      allocatedForcesByPlanet: { ...state.allocatedForcesByPlanet, [originPlanetId]: allocated + delta },
      orders,
    },
  };
}

/** Removes every queued send from `originPlanetId` to `targetPlanetId` (the × on a planned-order arrow). */
export function removeSendRoute(
  state: OrderDraftState,
  originPlanetId: string,
  targetPlanetId: string
): OrderDraftState {
  const indexes = sendOrderIndexes(state, originPlanetId, targetPlanetId);
  let next = state;
  for (const i of indexes.reverse()) {
    next = removeDraftOrder(next, i);
  }
  return next;
}
