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
  action: "applied" | "switched" | "cancelled";
}

/**
 * Toggles or switches quick-action bubble orders (GENERATE or SCAN) for a planet:
 * - If the target action is already active on the planet, cancels it (toggles off).
 * - If another bubble action is already active on the planet, cancels it (refunds budget) and applies the new target action.
 * - If no bubble action is active on the planet, applies the target action within budget.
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

  // Find any existing bubble orders on this planet and remove them, refunding budget
  let cleanState = state;
  let existingAction: "GENERATE" | "SCAN" | null = null;

  while (true) {
    const idx = cleanState.orders.findIndex(
      (o) => o.planetId === planetId && (o.type === "GENERATE" || o.type === "SCAN")
    );
    if (idx === -1) break;
    existingAction = cleanState.orders[idx]!.type as "GENERATE" | "SCAN";
    cleanState = removeDraftOrder(cleanState, idx);
  }

  // 1. If user clicked the same action that was already active -> toggle off / cancelled
  if (existingAction === targetAction) {
    return {
      success: true,
      nextState: cleanState,
      action: "cancelled",
    };
  }

  // 2. Otherwise apply the target action on cleanState (which now has refunded budget)
  const addRes =
    targetAction === "GENERATE"
      ? addGenerateOrder(cleanState, view, planetId)
      : addScanOrder(cleanState, view, planetId);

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
    action: existingAction !== null ? "switched" : "applied",
  };
}

