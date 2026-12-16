import type { Order, SendForcesOrder, GenerateOrder, ScanOrder, RetreatOrder, SurveyOrder, FlyOrder } from "../types.js";
import { fleetPoint, flightTooFar, parsePointTarget, pointOnMap } from "./deepSpace.js";
import type { PlayerView } from "../engine/view.js";
import { dropUnpaidBuys, sendRef } from "./cards.js";

/**
 * A new send tag for the draft (Deep Space, DDR-010 §7): "s1", "s2", …, one more than the highest
 * in use, so it stays unique while sends are added and removed.
 */
export function nextSendTag(orders: readonly Order[]): string {
  let max = 0;
  for (const o of orders) {
    const m = o.type === "SEND_FORCES" ? /^s(\d+)$/.exec(o.tag ?? "") : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `s${max + 1}`;
}

export interface OrderDraftState {
  playerId: string;
  totalBudget: number;
  spentBudget: number;
  remainingBudget: number;
  allocatedForcesByPlanet: Record<string, number>;
  orders: Order[];
  /** Whether a RETREAT uses an action (DDR-003 §6) */
  retreatCostsAction?: boolean;
  /** Credits in the bank at round start (Command Deck, DDR-004) */
  bank?: number;
  /** Deep Space: whether a Fly order of a stranded fleet uses an action (DDR-010 §4) */
  flyCostsAction?: boolean;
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
    ...(view.deepSpace ? { flyCostsAction: view.deepSpace.strandedOrderCostsAction } : {}),
    allocatedForcesByPlanet: allocatedForces,
    orders: [],
    retreatCostsAction: view.retreatCostsAction ?? false,
    ...(view.cards ? { bank: view.cards.bank } : {}),
  };
}

/**
 * Whether an order uses an action from the budget: a RETREAT only if the room says so; card plays
 * and buys never (DDR-004 §1).
 */
function costsAction(state: OrderDraftState, order: Order): boolean {
  if (order.type === "PLAY_CARD" || order.type === "BUY_CARD" || order.type === "DISCARD_CARD") return false;
  if (order.type === "FLY") return state.flyCostsAction ?? false;
  return order.type !== "RETREAT" || (state.retreatCostsAction ?? false);
}

/**
 * True when the player has landed units on someone else's planet (a siege): a drag or click from
 * there queues a RETREAT instead of a send (DDR-003 §6).
 */
export function isMySiegeOrigin(view: PlayerView, playerId: string, planetId: string): boolean {
  const planet = view.planets[planetId];
  return !!planet && planet.ownerId !== playerId && (planet.landed?.[playerId] ?? 0) > 0;
}

/**
 * Queues a RETREAT of the player's whole landed force from a contested planet to a neighbouring
 * planet (DDR-003 §6). A neighbour that is not the player's is attacked, or occupied if empty.
 */
export function addRetreatOrder(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string,
  toPlanetId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const landed = view.planets[planetId]?.landed?.[state.playerId] ?? 0;
  if (landed <= 0) {
    return { success: false, error: "No landed forces to retreat on this planet", nextState: state };
  }
  if (!view.routes.some((r) => r.from === planetId && r.to === toPlanetId)) {
    return { success: false, error: "No direct route between planets", nextState: state };
  }
  if (state.orders.some((o) => o.type === "RETREAT" && o.planetId === planetId)) {
    return { success: false, error: "A retreat from this planet is already queued", nextState: state };
  }
  const order: RetreatOrder = { type: "RETREAT", playerId: state.playerId, planetId, toPlanetId };
  const cost = costsAction(state, order) ? 1 : 0;
  if (cost > 0 && state.remainingBudget <= 0) {
    return { success: false, error: "Action budget reached", nextState: state };
  }
  return {
    success: true,
    nextState: {
      ...state,
      spentBudget: state.spentBudget + cost,
      remainingBudget: state.remainingBudget - cost,
      orders: [...state.orders, order],
    },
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

  // Check route adjacency; Deep Space: any known planet or a point on the map (DDR-010 §4)
  const point = parsePointTarget(targetPlanetId);
  const hasRoute = view.deepSpace
    ? point
      ? pointOnMap(point)
      : targetPlanetId !== originPlanetId && view.planets[targetPlanetId] !== undefined
    : view.routes.some((r) => r.from === originPlanetId && r.to === targetPlanetId);
  if (!hasRoute) {
    if (view.deepSpace) return { success: false, error: "Pick a known planet or a point on the map", nextState: state };
    return { success: false, error: "No direct route between planets", nextState: state };
  }
  // Deep Space: at most the room's rounds per flight (owner Q30)
  const tooFar = view.deepSpace ? flightTooFar(view, origin.position, targetPlanetId) : null;
  if (tooFar) return { success: false, error: tooFar, nextState: state };

  const order: SendForcesOrder = {
    type: "SEND_FORCES",
    playerId: state.playerId,
    planetId: originPlanetId,
    toPlanetId: targetPlanetId,
    forces,
    // Deep Space: card plays (Assault) can name this send's fleet as `send:<tag>` (DDR-010 §7)
    ...(view.deepSpace ? { tag: nextSendTag(state.orders) } : {}),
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

/**
 * Why a GENERATE cannot be added on this planet right now (DDR-003 §7), or null if it can:
 * the planet was recently conquered, or the per-planet GENERATE cap is reached.
 */
export function generateBlockedReason(
  state: OrderDraftState | null,
  view: Pick<PlayerView, "planets"> &
    Partial<Pick<PlayerView, "maxGeneratePerPlanet" | "siegeBlocksPlanet" | "cardMode">>,
  planetId: string
): string | null {
  if (view.cardMode === "commandDeck") return "Command Deck: no Generate, play a card with Produce instead";
  const planet = view.planets[planetId];
  if (planet?.productionBlocked) return "Recently conquered: this planet cannot produce yet";
  if (planet?.contested && view.siegeBlocksPlanet !== false) return "Contested: this planet cannot produce during the siege";
  const max = view.maxGeneratePerPlanet ?? 0;
  if (max > 0 && getPlanetGenerateCount(state, planetId) >= max) {
    return `At most ${max} Generate per planet per round`;
  }
  return null;
}

/** Why a SCAN cannot be ordered from this planet right now (contested, DDR-003 §4), or null. */
export function scanBlockedReason(
  view: Pick<PlayerView, "planets"> & Partial<Pick<PlayerView, "siegeBlocksPlanet">>,
  planetId: string
): string | null {
  return view.planets[planetId]?.contested && view.siegeBlocksPlanet !== false
    ? "Contested: no scans during the siege"
    : null;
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

  const blocked = generateBlockedReason(state, view, planetId);
  if (blocked) {
    return { success: false, error: blocked, nextState: state };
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

/**
 * Deep Space Survey (DDR-010 §3): toggles a SURVEY on an own planet (1 action); it finds the
 * planets around it, without units or owners.
 */
export function toggleSurveyOrder(
  state: OrderDraftState,
  view: PlayerView,
  planetId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const existing = state.orders.findIndex((o) => o.type === "SURVEY" && o.planetId === planetId);
  if (existing !== -1) return { success: true, nextState: removeDraftOrder(state, existing) };
  if (!view.deepSpace) return { success: false, error: "Survey exists only in Deep Space", nextState: state };
  if (state.remainingBudget <= 0) return { success: false, error: "Action budget reached", nextState: state };
  if (view.planets[planetId]?.ownerId !== state.playerId) {
    return { success: false, error: "Planet is not owned by player", nextState: state };
  }
  const blocked = scanBlockedReason(view, planetId);
  if (blocked) return { success: false, error: blocked.replace("scan", "survey"), nextState: state };
  const order: SurveyOrder = { type: "SURVEY", playerId: state.playerId, planetId };
  return {
    success: true,
    nextState: {
      ...state,
      spentBudget: state.spentBudget + 1,
      remainingBudget: state.remainingBudget - 1,
      orders: [...state.orders, order],
    },
  };
}

/**
 * Deep Space: a stranded fleet flies on to a known planet or a point (DDR-010 §4). A new order for
 * the same fleet replaces the old one; free unless the room says otherwise.
 */
export function setFlyOrder(
  state: OrderDraftState,
  view: PlayerView,
  fleetId: string,
  target: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const fleet = view.fleets.find((f) => f.id === fleetId);
  if (!view.deepSpace || !fleet?.stranded) return { success: false, error: "Only a stranded fleet takes a Fly order", nextState: state };
  const point = parsePointTarget(target);
  if (point ? !pointOnMap(point) : !view.planets[target]) {
    return { success: false, error: "Pick a known planet or a point on the map", nextState: state };
  }
  const tooFar = flightTooFar(view, fleetPoint(fleet), target);
  if (tooFar) return { success: false, error: tooFar, nextState: state };
  const existing = state.orders.findIndex((o) => o.type === "FLY" && o.fleetId === fleetId);
  const base = existing === -1 ? state : removeDraftOrder(state, existing);
  const order: FlyOrder = { type: "FLY", playerId: state.playerId, planetId: "", fleetId, toPlanetId: target };
  const cost = costsAction(base, order) ? 1 : 0;
  if (cost > 0 && base.remainingBudget <= 0) return { success: false, error: "Action budget reached", nextState: state };
  return {
    success: true,
    nextState: {
      ...base,
      spentBudget: base.spentBudget + cost,
      remainingBudget: base.remainingBudget - cost,
      orders: [...base.orders, order],
    },
  };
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

  const scanBlocked = scanBlockedReason(view, planetId);
  if (scanBlocked) {
    return { success: false, error: scanBlocked, nextState: state };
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
  let newOrders = state.orders.filter((_, i) => i !== index);
  // Deep Space (DDR-010 §7): cards played on this send's fleet move to another send on the same
  // route, else they go back to the hand
  const removedRef = sendRef(orderToRemove);
  if (removedRef && orderToRemove.type === "SEND_FORCES") {
    const twin = newOrders.find(
      (o) => o.type === "SEND_FORCES" && o.planetId === orderToRemove.planetId && o.toPlanetId === orderToRemove.toPlanetId && sendRef(o)
    );
    const twinRef = twin ? sendRef(twin) : null;
    const before = newOrders.length;
    newOrders = newOrders.flatMap((o) => {
      if (o.type !== "PLAY_CARD" || !Object.values(o.targets ?? {}).includes(removedRef)) return [o];
      if (!twinRef) return [];
      const targets = Object.fromEntries(Object.entries(o.targets ?? {}).map(([k, t]) => [k, t === removedRef ? twinRef : t]));
      return [{ ...o, targets }];
    });
    if (newOrders.length < before) newOrders = dropUnpaidBuys(newOrders, state.bank ?? 0);
  }
  if (orderToRemove.type === "PLAY_CARD") {
    // Scrap targets and buys paid by this card's Credits must go too (DDR-004)
    newOrders = dropUnpaidBuys(newOrders, state.bank ?? 0);
  }

  const newAllocated = { ...state.allocatedForcesByPlanet };
  if (orderToRemove.type === "SEND_FORCES") {
    const sendOrder = orderToRemove as SendForcesOrder;
    newAllocated[sendOrder.planetId] = Math.max(
      0,
      (newAllocated[sendOrder.planetId] || 0) - sendOrder.forces
    );
  }

  const refund = costsAction(state, orderToRemove) ? 1 : 0;
  return {
    ...state,
    spentBudget: state.spentBudget - refund,
    remainingBudget: state.remainingBudget + refund,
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
 * Returns whether a SCAN order is currently drafted on a planet.
 */
export function hasPlanetScanOrder(
  state: OrderDraftState | null,
  planetId: string
): boolean {
  if (!state) return false;
  return state.orders.some(
    (o) => o.planetId === planetId && o.type === "SCAN"
  );
}

/**
 * Returns the currently active bubble action ("GENERATE" | "SCAN") for a planet, or null if none.
 * When both are active, returns "GENERATE" while hasPlanetScanOrder also returns true.
 */
export function getPlanetActiveBubbleAction(
  state: OrderDraftState | null,
  planetId: string
): "GENERATE" | "SCAN" | null {
  if (!state) return null;
  const hasGen = state.orders.some(
    (o) => o.planetId === planetId && o.type === "GENERATE"
  );
  if (hasGen) return "GENERATE";
  const hasScan = state.orders.some(
    (o) => o.planetId === planetId && o.type === "SCAN"
  );
  if (hasScan) return "SCAN";
  return null;
}

export interface ToggleBubbleActionResult {
  success: boolean;
  error?: string;
  nextState: OrderDraftState;
  action: "applied" | "switched" | "cancelled" | "stacked" | "decremented";
}

/**
 * Handles clicking a quick-action bubble (GENERATE or SCAN) with independent action management:
 *
 * 1. For SCAN:
 *    - If SCAN is already active, cancels it (toggle off).
 *    - If SCAN is not active, applies SCAN within budget without touching GENERATE orders.
 *
 * 2. For GENERATE:
 *    - Does NOT cancel or touch SCAN orders on this planet.
 *    - If GENERATE is already active:
 *        - If remainingBudget > 0: stacks another GENERATE order.
 *        - If remainingBudget === 0: resets/cancels all GENERATE orders on this planet (without touching SCAN).
 *    - If no GENERATE was active:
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
    // If SCAN was already active -> toggle off / cancel (GENERATE remains untouched)
    if (existingScanIdx !== -1) {
      const nextState = removeDraftOrder(state, existingScanIdx);
      return { success: true, nextState, action: "cancelled" };
    }

    // Apply SCAN (GENERATE remains untouched)
    const addRes = addScanOrder(state, view, planetId);
    if (!addRes.success) {
      return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
    }
    return {
      success: true,
      nextState: addRes.nextState,
      action: "applied",
    };
  }

  // targetAction === "GENERATE" (SCAN remains untouched)
  if (existingGenCount > 0) {
    // If budget remains and the per-planet cap allows it, stack another GENERATE order
    const max = view.maxGeneratePerPlanet ?? 0;
    const capReached = max > 0 && existingGenCount >= max;
    if (state.remainingBudget > 0 && !capReached) {
      const addRes = addGenerateOrder(state, view, planetId);
      if (!addRes.success) {
        return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
      }
      return { success: true, nextState: addRes.nextState, action: "stacked" };
    }

    // If no budget remains, wrap around: cancel/reset all GENERATE on this planet (SCAN remains untouched)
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

  // No GENERATE was active -> apply 1 GENERATE
  const addRes = addGenerateOrder(state, view, planetId);
  if (!addRes.success) {
    return { success: false, error: addRes.error, nextState: state, action: "cancelled" };
  }
  return { success: true, nextState: addRes.nextState, action: "applied" };
}

/**
 * Increments one GENERATE order on the given planet without wrapping around when full,
 * keeping any existing SCAN order on this planet intact.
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

  if (state.remainingBudget <= 0) {
    return {
      success: false,
      error: "Action budget reached",
      nextState: state,
      action: "cancelled",
    };
  }

  const addRes = addGenerateOrder(state, view, planetId);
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
 * Decrements one GENERATE order on the given planet without affecting SCAN orders.
 */
export function decrementGenerateAction(
  state: OrderDraftState,
  planetId: string
): ToggleBubbleActionResult {
  let lastGenIdx = -1;
  for (let i = state.orders.length - 1; i >= 0; i--) {
    const o = state.orders[i]!;
    if (o.planetId === planetId && o.type === "GENERATE") {
      lastGenIdx = i;
      break;
    }
  }

  if (lastGenIdx === -1) {
    return { success: true, nextState: state, action: "cancelled" };
  }

  const nextState = removeDraftOrder(state, lastGenIdx);
  return { success: true, nextState, action: "decremented" };
}

/**
 * Decrements one GENERATE order on the given planet (or cancels SCAN if only SCAN is present).
 */
export function decrementBubbleAction(
  state: OrderDraftState,
  planetId: string
): ToggleBubbleActionResult {
  const genCount = getPlanetGenerateCount(state, planetId);
  if (genCount > 0) {
    return decrementGenerateAction(state, planetId);
  }

  const scanIdx = state.orders.findIndex(
    (o) => o.planetId === planetId && o.type === "SCAN"
  );
  if (scanIdx !== -1) {
    const nextState = removeDraftOrder(state, scanIdx);
    return { success: true, nextState, action: "decremented" };
  }

  return { success: true, nextState: state, action: "cancelled" };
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

/**
 * Deep Space (DDR-010 §4): moves the queued sends from `originPlanetId` to `oldTarget` (a point in
 * space) to a new target, a known planet or another point on the map (dragging the arrow's end).
 * Units, allocations and actions stay as they are.
 */
export function retargetSendOrders(
  state: OrderDraftState,
  view: PlayerView,
  originPlanetId: string,
  oldTarget: string,
  newTarget: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (!view.deepSpace) return { success: false, error: "Only Deep Space flights can be moved", nextState: state };
  const indexes = sendOrderIndexes(state, originPlanetId, oldTarget);
  if (indexes.length === 0) return { success: false, error: "No queued send on this route", nextState: state };
  if (newTarget === oldTarget) return { success: true, nextState: state };
  const point = parsePointTarget(newTarget);
  const valid = point ? pointOnMap(point) : newTarget !== originPlanetId && view.planets[newTarget] !== undefined;
  if (!valid) return { success: false, error: "Pick a known planet or a point on the map", nextState: state };
  const tooFar = flightTooFar(view, view.planets[originPlanetId]?.position, newTarget);
  if (tooFar) return { success: false, error: tooFar, nextState: state };
  const orders = state.orders.map((o, i) => (indexes.includes(i) ? { ...(o as SendForcesOrder), toPlanetId: newTarget } : o));
  return { success: true, nextState: { ...state, orders } };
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

/** Removes the player's queued RETREAT from a planet (the × on its map arrow), if any. */
export function removeRetreatOrder(state: OrderDraftState, planetId: string): OrderDraftState {
  const index = state.orders.findIndex((o) => o.type === "RETREAT" && o.planetId === planetId);
  return index === -1 ? state : removeDraftOrder(state, index);
}

/**
 * Hint next to the action budget while unused actions will be spent automatically as GENERATE at
 * resolve time (DDR-003 §9), or null when the setting is off or nothing is left.
 */
export function autoGenerateHint(
  mode: PlayerView["autoGenerate"] | undefined,
  remainingBudget: number,
  isGameOver = false
): string | null {
  if (!mode || mode === "off" || remainingBudget <= 0 || isGameOver) return null;
  return mode === "farthestFromHome"
    ? "Unused actions auto-generate, farthest from home first"
    : "Unused actions auto-generate on random planets";
}
