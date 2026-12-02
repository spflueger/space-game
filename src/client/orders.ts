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
