import type { GameConfig } from "../config.js";
import type { BuyCardOrder, DiscardCardOrder, FlyOrder, GameState, Order, PlayCardOrder, RetreatOrder, SendForcesOrder } from "../types.js";
import { DEFAULT_MAX_FLIGHT_ROUNDS, flightTooLong, knownPlanets, onMap } from "./deepSpace.js";
import { cardDef, countCards } from "./cards.js";
import { comboBonuses } from "./combos.js";
import { cardKeywords, keywordHandler, type ValidateContext } from "./keywords.js";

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
 * Calculates a player's action budget for the current round: actionsPerPlanet * planets owned at
 * round start, or with actionBudgetMode "fixed" (DDR-005 §3) `fixedActions` for every player who
 * owns a planet (0 without planets).
 */
export function actionBudget(
  state: Pick<GameState, "planets">,
  playerId: string,
  config: Pick<GameConfig, "actionsPerPlanet"> & Partial<Pick<GameConfig, "actionBudgetMode" | "fixedActions">>
): number {
  const ownedPlanetCount = Object.values(state.planets).filter(
    (p) => p.ownerId === playerId
  ).length;
  if ((config.actionBudgetMode ?? "perPlanet") === "fixed") {
    return ownedPlanetCount > 0 ? (config.fixedActions ?? 3) : 0;
  }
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
  state: Pick<GameState, "planets" | "routes"> &
    Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "fleets" | "discovered" | "space">>,
  playerId: string,
  orders: Order[],
  config: Pick<GameConfig, "actionsPerPlanet"> &
    Partial<
      Pick<
        GameConfig,
        | "maxGeneratePerPlanet"
        | "retreatCostsAction"
        | "siegeBlocksPlanet"
        | "cardMode"
        | "actionBudgetMode"
        | "fixedActions"
        | "deepSpace"
        | "strandedOrderCostsAction"
        | "maxFlightRounds"
      >
    >
): ValidationResult {
  /** Deep Space (DDR-010): sends to any known planet or point, Survey and Fly orders */
  const deep = config.deepSpace === true && state.space !== undefined;
  const known = deep ? knownPlanets({ planets: state.planets, discovered: state.discovered }, playerId) : null;
  /** Deep Space (DDR-010 §4, owner Q30): why a flight from `from` to the order's target is too long */
  const maxRounds = config.maxFlightRounds ?? DEFAULT_MAX_FLIGHT_ROUNDS;
  const tooLong = (from: { x: number; y: number } | undefined, toPlanetId: string, toPoint: { x: number; y: number } | undefined) => {
    const to = toPlanetId ? state.planets[toPlanetId]?.position : toPoint;
    return deep && from && to ? flightTooLong(from, to, toPlanetId !== "", state.space!, maxRounds) : null;
  };
  const flown = new Set<string>();
  /** Tags of the accepted sends (DDR-010 §7: card plays name them as `send:<tag>`) */
  const sendTags = new Set<string>();
  const cardMode = (config.cardMode ?? "off") === "commandDeck";
  /** Card orders cost no action; they are checked after the other orders (DDR-004 §1, §5) */
  const cardOrders: Array<PlayCardOrder | BuyCardOrder | DiscardCardOrder> = [];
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

    if (order.type === "PLAY_CARD" || order.type === "BUY_CARD" || order.type === "DISCARD_CARD") {
      if (order.playerId !== playerId) {
        rejectedOrders.push({
          order,
          reason: `Order playerId '${order.playerId}' does not match submitting player '${playerId}'`,
        });
      } else if (!cardMode) {
        rejectedOrders.push({ order, reason: "Cards are only played in the Command Deck mode" });
      } else {
        cardOrders.push(order);
      }
      continue;
    }
    if (order.type === "GENERATE" && cardMode) {
      rejectedOrders.push({ order, reason: "GENERATE does not exist in the Command Deck mode: play cards instead" });
      continue;
    }

    if (order.type === "SURVEY" && !deep) {
      rejectedOrders.push({ order, reason: "SURVEY exists only in the Deep Space mode" });
      continue;
    }
    if (order.type === "FLY") {
      const fly = order as FlyOrder;
      const flyCosts = config.strandedOrderCostsAction === true;
      const fleet = state.fleets?.find((f) => f.id === fly.fleetId);
      let reason: string | null = null;
      if (!deep) reason = "FLY exists only in the Deep Space mode";
      else if (order.playerId !== playerId) reason = `Order playerId '${order.playerId}' does not match submitting player '${playerId}'`;
      else if (!fleet || fleet.ownerId !== playerId) reason = `No own fleet '${fly.fleetId}'`;
      else if (!fleet.stranded) reason = "Only a stranded fleet can get a new target";
      else if (flown.has(fly.fleetId)) reason = "That fleet already has a new target";
      else if (fly.toPlanetId ? !known!.has(fly.toPlanetId) : !onMap(fly.toPoint)) reason = "The target must be a known planet or a point on the map";
      else if (tooLong(fleet.toPos, fly.toPlanetId, fly.toPoint)) reason = tooLong(fleet.toPos, fly.toPlanetId, fly.toPoint);
      else if (flyCosts && spent >= budget) reason = `Action budget exceeded (maximum ${budget} actions allowed)`;
      if (reason) {
        rejectedOrders.push({ order, reason });
        continue;
      }
      flown.add(fly.fleetId);
      if (flyCosts) spent++;
      acceptedOrders.push(order);
      continue;
    }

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

      // Deep Space (DDR-010 §4): any known planet, or a point on the map
      if (deep) {
        const toPlanet = sendOrder.toPlanetId;
        const bad = toPlanet
          ? !state.planets[toPlanet] || !known!.has(toPlanet)
            ? "The target must be a known planet"
            : toPlanet === order.planetId
            ? "A fleet cannot fly to its own planet"
            : null
          : !onMap(sendOrder.toPoint)
          ? "The target must be a point on the map"
          : null;
        const far = bad ? null : tooLong(state.planets[order.planetId]?.position, toPlanet, sendOrder.toPoint);
        if (far) {
          rejectedOrders.push({ order, reason: far });
          continue;
        }
        if (bad) {
          rejectedOrders.push({ order, reason: bad });
          continue;
        }
      }

      // Check destination existence
      const destPlanet = deep ? true : state.planets[sendOrder.toPlanetId];
      if (!destPlanet) {
        rejectedOrders.push({
          order,
          reason: `Destination planet '${sendOrder.toPlanetId}' does not exist`,
        });
        continue;
      }

      // Check adjacency
      if (!deep && !adjacency.has(`${order.planetId}-->${sendOrder.toPlanetId}`)) {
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

      if (sendOrder.tag !== undefined && (typeof sendOrder.tag !== "string" || sendOrder.tag === "" || sendTags.has(sendOrder.tag))) {
        rejectedOrders.push({ order, reason: `The send tag '${String(sendOrder.tag)}' is empty or already used this round` });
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
      if (sendOrder.tag) sendTags.add(sendOrder.tag);
      spent++;
      acceptedOrders.push(order);
    } else if (
      (order.type === "GENERATE" || order.type === "SCAN" || order.type === "SURVEY") &&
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
    } else if (order.type === "SCAN" || order.type === "SURVEY") {
      spent++;
      acceptedOrders.push(order);
    } else {
      rejectedOrders.push({
        order,
        reason: `Unknown order type '${(order as any).type}'`,
      });
    }
  }

  if (cardOrders.length > 0) {
    validateCardOrders(state, playerId, cardOrders, config, generateCount, acceptedOrders, rejectedOrders, deep, sendTags);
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

/**
 * Card orders of one player (DDR-004 §4, §5): plays first, then buys, so credits played this round
 * pay for this round's buys. The keyword handlers (keywords.ts) check and book each play; a play
 * is accepted only if the card is in the hand and every keyword's check passes.
 * Appends to `accepted` / `rejected`.
 */
function validateCardOrders(
  state: Pick<GameState, "planets"> & Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "fleets">>,
  playerId: string,
  cardOrders: Array<PlayCardOrder | BuyCardOrder | DiscardCardOrder>,
  config: Partial<Pick<GameConfig, "maxGeneratePerPlanet" | "siegeBlocksPlanet">>,
  generateCount: Record<string, number>,
  accepted: Order[],
  rejected: OrderRejection[],
  deepSpace: boolean,
  sendTags: ReadonlySet<string>
): void {
  const cards = state.cards?.[playerId];
  if (!cards) {
    for (const order of cardOrders) rejected.push({ order, reason: "This player has no cards" });
    return;
  }
  const ctx: ValidateContext = {
    state,
    playerId,
    config,
    generateCount,
    handLeft: countCards(cards.hand),
    credits: cards.bank,
    equipped: new Set<string>(),
    deepSpace,
    sendTags,
  };
  const acceptedPlays: PlayCardOrder[] = [];

  for (const order of cardOrders) {
    if (order.type !== "PLAY_CARD") continue;
    const def = cardDef(order.cardId);
    if (!def) {
      rejected.push({ order, reason: `Unknown card '${order.cardId}'` });
      continue;
    }
    if ((ctx.handLeft.get(def.id) ?? 0) <= 0) {
      rejected.push({ order, reason: `Card '${def.name}' is not in the hand` });
      continue;
    }
    // The played card leaves the hand first, so Scrap cannot name the card itself
    ctx.handLeft.set(def.id, ctx.handLeft.get(def.id)! - 1);
    const keywords = cardKeywords(def.effects);
    let reason: string | null = null;
    for (const key of Object.keys(def.effects)) {
      if ((def.effects[key] ?? 0) > 0 && !keywordHandler(key)) reason = `${def.name}: unknown keyword '${key}'`;
    }
    for (const { handler, amount } of keywords) {
      if (reason) break;
      const target = order.targets?.[handler.id];
      if (handler.target && !target) reason = `${def.name}: ${handler.label} needs a target`;
      else reason = handler.check?.(ctx, amount, target) ?? null;
      if (reason && !reason.startsWith(def.name)) reason = `${def.name}: ${reason}`;
    }
    if (reason) {
      ctx.handLeft.set(def.id, ctx.handLeft.get(def.id)! + 1);
      rejected.push({ order, reason });
      continue;
    }
    for (const { handler, amount } of keywords) handler.book?.(ctx, amount, order.targets?.[handler.id]);
    accepted.push(order);
    acceptedPlays.push(order);
  }
  // Colour combos (DDR-007 §4) book like plays, so a combo's Credits pay for this round's buys
  for (const bonus of comboBonuses(acceptedPlays)) bonus.handler.book?.(ctx, bonus.amount, bonus.target);

  const offers = countCards(cards.offers);
  for (const order of cardOrders) {
    if (order.type !== "BUY_CARD") continue;
    const def = cardDef(order.cardId);
    const left = offers.get(order.cardId) ?? 0;
    if (!def || left <= 0) {
      rejected.push({ order, reason: `'${order.cardId}' is not one of this round's offers` });
      continue;
    }
    if (def.cost > ctx.credits) {
      rejected.push({ order, reason: `${def.name} costs ${def.cost}, only ${ctx.credits} left` });
      continue;
    }
    offers.set(order.cardId, left - 1);
    ctx.credits -= def.cost;
    accepted.push(order);
  }

  // Voluntary discards (DDR-004 §3): any card still in the hand after the plays and Scraps
  for (const order of cardOrders) {
    if (order.type !== "DISCARD_CARD") continue;
    const left = ctx.handLeft.get(order.cardId) ?? 0;
    if (left <= 0) {
      rejected.push({ order, reason: `'${cardDef(order.cardId)?.name ?? order.cardId}' is not left in the hand to discard` });
      continue;
    }
    ctx.handLeft.set(order.cardId, left - 1);
    accepted.push(order);
  }
}
