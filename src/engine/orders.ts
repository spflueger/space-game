import type { GameConfig } from "../config.js";
import type {
  BuyCardOrder,
  FlyOrder,
  GameState,
  Order,
  PlayCardOrder,
  RelocateCapitalOrder,
  RetreatOrder,
  SendForcesOrder,
} from "../types.js";
import { cardActionCost, cardDef, countCards, playEffects } from "./cards.js";
import { allyBonuses } from "./ally.js";
import { cardKeywords, keywordHandler, moveKey, type ValidateContext } from "./keywords.js";
import { CAPITAL_RELOCATION_COST, relocationRejection } from "./capital.js";
import { isTradeRow, tradeBuyPrice } from "./tradeRow.js";
import { DEFAULT_MAX_FLIGHT_ROUNDS, flightLimit, flightTooLong, isLaneFlight, knownPlanets, onMap } from "./deepSpace.js";

/**
 * Card orders: no action of their own (a card may use actions through its Action keyword). A
 * capital relocation is checked with them, because it is paid from the same Credits.
 */
type CardOrder = PlayCardOrder | BuyCardOrder | RelocateCapitalOrder;

/** Validation settings of the Command Deck. */
type CardValidationConfig = Partial<
  Pick<
    GameConfig,
    | "maxGeneratePerPlanet"
    | "siegeBlocksPlanet"
    | "cardProductionPerPlanet"
    | "capitalProductionRadius"
    | "cardMode"
    | "marketMode"
    | "marketDeck"
  >
>;

export interface OrderRejection {
  order: Order;
  reason: string;
}

export interface ValidationResult {
  valid: boolean;
  acceptedOrders: Order[];
  rejectedOrders: OrderRejection[];
}

/** The settings an action budget needs. */
export type ActionBudgetConfig = Pick<GameConfig, "actionsPerPlanet"> &
  Partial<Pick<GameConfig, "actionBudgetMode" | "fixedActions" | "baseActions" | "planetsPerAction">>;

/**
 * Calculates a player's action budget for the current round from the planets owned at round
 * start: actionsPerPlanet per planet; with actionBudgetMode "fixed" (DDR-005 §3) `fixedActions`;
 * with "deck" (DDR-010 §2) `baseActions` + 1 per `planetsPerAction` planets. Always 0 without
 * planets.
 */
export function actionBudget(state: Pick<GameState, "planets">, playerId: string, config: ActionBudgetConfig): number {
  const ownedPlanetCount = Object.values(state.planets).filter((p) => p.ownerId === playerId).length;
  if (ownedPlanetCount === 0) return 0;
  const mode = config.actionBudgetMode ?? "perPlanet";
  if (mode === "fixed") return config.fixedActions ?? 3;
  if (mode === "deck") return (config.baseActions ?? 3) + Math.floor(ownedPlanetCount / Math.max(1, config.planetsPerAction ?? 4));
  return ownedPlanetCount * config.actionsPerPlanet;
}

/** The settings that decide what an order costs. */
export type OrderCostConfig = Partial<Pick<GameConfig, "retreatCostsAction" | "strandedOrderCostsAction">>;

/**
 * Actions an order uses from the budget: a RETREAT only with retreatCostsAction (DDR-003 §6), a
 * Fly only with strandedOrderCostsAction (DDR-012 §4), buys and relocations never, a card play its
 * action cost minus the actions it gives (DDR-010 §2, can be negative), every other order 1.
 */
export function orderActionCost(order: Order, config: OrderCostConfig): number {
  if (order.type === "PLAY_CARD") return cardActionCost(order.cardId) - (playEffects(order.cardId, order.mode).gainActions ?? 0);
  if (order.type === "BUY_CARD" || order.type === "RELOCATE_CAPITAL") return 0;
  if (order.type === "RETREAT") return config.retreatCostsAction === true ? 1 : 0;
  if (order.type === "FLY") return config.strandedOrderCostsAction === true ? 1 : 0;
  return 1;
}

/** A player's planning numbers for a list of accepted orders (ADR-002: the server's answer). */
export interface OrderPlanning {
  /** Action budget of the round, before +Actions plays and locked plays */
  budget: number;
  /** Actions still free after the orders (locked plays included) */
  actionsLeft: number;
  /** Forces still free per own planet after the sends */
  forcesLeft: Record<string, number>;
}

/**
 * The planning numbers of accepted orders (as validateOrders returns them, locked plays
 * included), so the client can show what the server holds instead of keeping its own copy.
 */
export function orderPlanning(
  state: Pick<GameState, "planets">,
  playerId: string,
  acceptedOrders: readonly Order[],
  config: ActionBudgetConfig & OrderCostConfig
): OrderPlanning {
  const budget = actionBudget(state, playerId, config);
  const spent = acceptedOrders.reduce((n, o) => n + orderActionCost(o, config), 0);
  const forcesLeft: Record<string, number> = {};
  for (const planet of Object.values(state.planets)) {
    if (planet.ownerId === playerId) forcesLeft[planet.id] = planet.forces;
  }
  for (const o of acceptedOrders) {
    if (o.type === "SEND_FORCES" && forcesLeft[o.planetId] !== undefined) forcesLeft[o.planetId] = forcesLeft[o.planetId]! - o.forces;
  }
  return { budget, actionsLeft: budget - spent, forcesLeft };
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
    Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "players" | "beacons" | "tradeRow" | "fleets" | "discovered" | "space">>,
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
        | "baseActions"
        | "planetsPerAction"
        | "deepSpace"
        | "strandedOrderCostsAction"
        | "maxFlightRounds"
      >
    > &
    CardValidationConfig
): ValidationResult {
  // +Actions plays (DDR-010 §2) raise the budget for every order of the round, and their own
  // action cost is set aside before the other orders. Start from every such play in the list; when
  // one is rejected, run again with only the accepted ones (the set only shrinks, so this ends).
  // Locked plays (DDR-010 §3) were paid while planning: their cost is set aside too.
  const gain = (o: Order): number => (o.type === "PLAY_CARD" ? (playEffects(o.cardId, o.mode).gainActions ?? 0) : 0);
  const gives = (o: Order): o is PlayCardOrder => gain(o) > 0;
  const lockedCost = orders.reduce((n, o) => n + (o.type === "PLAY_CARD" && o.locked && gain(o) === 0 ? cardActionCost(o.cardId) : 0), 0);
  let gainPlays = orders.filter(gives);
  for (;;) {
    const bonus = gainPlays.reduce((n, o) => n + (playEffects(o.cardId, o.mode).gainActions ?? 0), 0);
    const reserve = lockedCost + gainPlays.reduce((n, o) => n + cardActionCost(o.cardId), 0);
    const result = validateOrdersWithBonus(state, playerId, orders, config, bonus, reserve);
    const accepted = result.acceptedOrders.filter(gives);
    if (accepted.length >= gainPlays.length) return result;
    gainPlays = accepted;
  }
}

function validateOrdersWithBonus(
  state: Pick<GameState, "planets" | "routes"> &
    Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "players" | "beacons" | "tradeRow" | "fleets" | "discovered" | "space">>,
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
        | "baseActions"
        | "planetsPerAction"
        | "deepSpace"
        | "strandedOrderCostsAction"
        | "maxFlightRounds"
      >
    > &
    CardValidationConfig,
  bonusActions: number,
  reservedActions: number
): ValidationResult {
  /** Deep Space (DDR-012): sends to any known planet or point, Survey and Fly orders */
  const deep = config.deepSpace === true && state.space !== undefined;
  const known = deep ? knownPlanets({ planets: state.planets, discovered: state.discovered }, playerId) : null;
  /** Deep Space (DDR-012 §4, owner Q30): why a flight from `from` to the order's target is too long */
  const maxRounds = config.maxFlightRounds ?? DEFAULT_MAX_FLIGHT_ROUNDS;
  const tooLong = (from: { x: number; y: number } | undefined, toPlanetId: string, toPoint: { x: number; y: number } | undefined, onLane = false) => {
    const to = toPlanetId ? state.planets[toPlanetId]?.position : toPoint;
    return deep && from && to ? flightTooLong(from, to, toPlanetId !== "", state.space!, flightLimit(maxRounds, onLane)) : null;
  };
  const flown = new Set<string>();
  /** Tags of the accepted sends (DDR-012 §7: card plays name them as `send:<tag>`) */
  const sendTags = new Set<string>();
  const cardMode = (config.cardMode ?? "off") === "commandDeck";
  /** Card orders are checked after the other orders, with the actions left (DDR-004 §5, DDR-010 §2) */
  const cardOrders: CardOrder[] = [];
  /** Planets that got a Muster this round (DDR-009 §6: once per planet) */
  const mustered = new Set<string>();
  const budget = actionBudget(state, playerId, config) + bonusActions;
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

  // Build adjacency set for fast lookup: `${from}-->${to}`; Warp routes also by themselves
  const adjacency = new Set<string>();
  const warpRoutes = new Set<string>();
  for (const route of state.routes) {
    adjacency.add(`${route.from}-->${route.to}`);
    if (route.warp) warpRoutes.add(`${route.from}-->${route.to}`);
  }

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i]!;

    if (
      order.type === "PLAY_CARD" ||
      order.type === "BUY_CARD" ||
      order.type === "RELOCATE_CAPITAL"
    ) {
      if (order.playerId !== playerId) {
        rejectedOrders.push({
          order,
          reason: `Order playerId '${order.playerId}' does not match submitting player '${playerId}'`,
        });
      } else if (!cardMode) {
        rejectedOrders.push({
          order,
          reason:
            order.type === "RELOCATE_CAPITAL"
              ? "Capital relocation costs Credits, which exist only in the Command Deck mode"
              : "Cards are only played in the Command Deck mode",
        });
      } else {
        cardOrders.push(order);
      }
      continue;
    }
    if (order.type === "GENERATE" && cardMode) {
      rejectedOrders.push({ order, reason: "GENERATE does not exist in the Command Deck mode: play cards or Muster instead" });
      continue;
    }
    if (order.type === "MUSTER" && !cardMode) {
      rejectedOrders.push({ order, reason: "Muster exists only in the Command Deck mode: use GENERATE" });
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

    // Rule 1: Action budget limit, without the actions set aside for +Actions plays (DDR-010 §2)
    if (costsAction && spent >= budget - reservedActions) {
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
      const reason = retreatRejection(state, playerId, order as RetreatOrder, adjacency, retreatedFrom, warpRoutes);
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

      // Deep Space (DDR-012 §4): any known planet, or a point on the map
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
        // A flight along a shown lane may take up to 2 rounds (DDR-014 §4)
        const lane = !bad && !!toPlanet && isLaneFlight(state, playerId, order.planetId, toPlanet);
        const far = bad ? null : tooLong(state.planets[order.planetId]?.position, toPlanet, sendOrder.toPoint, lane);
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

      // A Warp route is usable only from a Warp planet the mover controls (origin checked above)
      if (warpRoutes.has(`${order.planetId}-->${sendOrder.toPlanetId}`) && !originPlanet.warp) {
        rejectedOrders.push({ order, reason: "A Warp route can only be used from a Warp planet you control" });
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
      (order.type === "GENERATE" || order.type === "SCAN" || order.type === "MUSTER" || order.type === "SURVEY") &&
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
    } else if (order.type === "MUSTER") {
      // Muster (DDR-009 §6): once per planet, its own limit, not the card-production counter
      const blockedUntil = originPlanet.productionBlockedUntilRound;
      if (blockedUntil !== undefined && round <= blockedUntil) {
        rejectedOrders.push({
          order,
          reason: `Planet '${order.planetId}' cannot produce until round ${blockedUntil + 1} (recently conquered)`,
        });
        continue;
      }
      if (mustered.has(order.planetId)) {
        rejectedOrders.push({ order, reason: "At most one Muster per planet per round" });
        continue;
      }
      mustered.add(order.planetId);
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
    const moves = new Set(
      acceptedOrders.filter((o): o is SendForcesOrder => o.type === "SEND_FORCES").map((o) => moveKey(o.planetId, o.toPlanetId))
    );
    validateCardOrders(state, playerId, cardOrders, config, generateCount, acceptedOrders, rejectedOrders, {
      actionsLeft: Math.max(0, budget - spent),
      moves,
      deepSpace: deep,
      sendTags,
    });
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
  retreatedFrom: Set<string>,
  warpRoutes: ReadonlySet<string> = new Set()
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
  // A Warp route needs a Warp planet the player controls; a besieging force does not control it
  if (warpRoutes.has(`${order.planetId}-->${order.toPlanetId}`)) {
    return "A Warp route can only be used from a Warp planet you control";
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
  state: Pick<GameState, "planets"> &
    Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "routes" | "players" | "beacons" | "tradeRow" | "fleets">>,
  playerId: string,
  cardOrders: CardOrder[],
  config: CardValidationConfig,
  generateCount: Record<string, number>,
  accepted: Order[],
  rejected: OrderRejection[],
  extra: { actionsLeft: number; moves: Set<string>; deepSpace: boolean; sendTags: ReadonlySet<string> }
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
    cardProduction: {},
    actionsLeft: extra.actionsLeft,
    moves: extra.moves,
    stealthed: new Set<string>(),
    beaconPlayed: false,
    deepSpace: extra.deepSpace,
    sendTags: extra.sendTags,
  };
  const acceptedPlays: PlayCardOrder[] = [];
  // Locked plays first (paid while planning, DDR-010 §3), then plays that give actions, so their
  // actions are there for the others (DDR-010 §2)
  const gain = (o: CardOrder) => (o.type === "PLAY_CARD" ? (playEffects(o.cardId, o.mode).gainActions ?? 0) : 0);
  const isLocked = (o: CardOrder) => o.type === "PLAY_CARD" && o.locked === true;
  const playsFirst = [
    ...cardOrders.filter(isLocked),
    ...cardOrders.filter((o) => !isLocked(o) && gain(o) > 0),
    ...cardOrders.filter((o) => !isLocked(o) && gain(o) === 0),
  ];

  for (const order of playsFirst) {
    if (order.type !== "PLAY_CARD") continue;
    const def = cardDef(order.cardId);
    if (!def) {
      rejected.push({ order, reason: `Unknown card '${order.cardId}'` });
      continue;
    }
    // A locked play's card already left the hand (DDR-010 §3)
    const inHand = order.locked !== true;
    if (inHand && (ctx.handLeft.get(def.id) ?? 0) <= 0) {
      rejected.push({ order, reason: `Card '${def.name}' is not in the hand` });
      continue;
    }
    if (order.mode !== undefined && order.mode !== "primary" && order.mode !== "secondary") {
      rejected.push({ order, reason: `${def.name}: unknown effect '${String(order.mode)}'` });
      continue;
    }
    if (order.mode === "secondary" && !def.secondary) {
      rejected.push({ order, reason: `${def.name} has no alternative effect` });
      continue;
    }
    // The played card leaves the hand first, so Scrap cannot name the card itself
    if (inHand) ctx.handLeft.set(def.id, ctx.handLeft.get(def.id)! - 1);
    // One effect per play (DDR-009 §1): the primary one or the alternative, never both
    const effects = playEffects(def.id, order.mode);
    const keywords = cardKeywords(effects);
    let reason: string | null = null;
    for (const key of Object.keys(effects)) {
      if ((effects[key] ?? 0) > 0 && !keywordHandler(key)) reason = `${def.name}: unknown keyword '${key}'`;
    }
    for (const { handler, amount } of keywords) {
      if (reason) break;
      const target = order.targets?.[handler.id];
      if (handler.target && !target) reason = `${def.name}: ${handler.label} needs a target`;
      else reason = handler.check?.(ctx, amount, target) ?? null;
      if (reason && !reason.startsWith(def.name)) reason = `${def.name}: ${reason}`;
    }
    // A Draw play resolves at once while planning and locks (DDR-010 §3): never as a normal order
    if (!reason && !order.locked && (effects.draw ?? 0) > 0) reason = `${def.name}: a Draw card is played at once, not as an order`;
    // Its action cost (DDR-010 §2); the budget already holds the +Actions of the round's plays
    const cost = cardActionCost(def.id);
    if (!reason && cost > ctx.actionsLeft) {
      reason = `${def.name}: needs ${cost} action${cost === 1 ? "" : "s"}, ${ctx.actionsLeft} left`;
    }
    if (reason) {
      if (inHand) ctx.handLeft.set(def.id, ctx.handLeft.get(def.id)! + 1);
      rejected.push({ order, reason });
      continue;
    }
    ctx.actionsLeft -= cost;
    for (const { handler, amount } of keywords) handler.book?.(ctx, amount, order.targets?.[handler.id]);
    accepted.push(order);
    acceptedPlays.push(order);
  }
  // Ally bonuses (DDR-010 §5) book like plays, so their Credits pay for this round's buys
  for (const bonus of allyBonuses(acceptedPlays)) bonus.handler.book?.(ctx, bonus.amount, bonus.target);

  // Capital relocation (SPEC §3.11): paid from the same Credits, before the buys
  let relocating = false;
  for (const order of cardOrders) {
    if (order.type !== "RELOCATE_CAPITAL") continue;
    const reason = relocationRejection(state, playerId, order, ctx.credits, relocating);
    if (reason) {
      rejected.push({ order, reason });
      continue;
    }
    relocating = true;
    ctx.credits -= CAPITAL_RELOCATION_COST;
    accepted.push(order);
  }

  // Trade row (DDR-010 §7): bids on row slots and fixed-price consumables, all within the Credits
  if (isTradeRow(config)) {
    const bidSlots = new Set<number>();
    for (const order of cardOrders) {
      if (order.type !== "BUY_CARD") continue;
      const r = tradeBuyPrice(state.tradeRow, config.marketDeck ?? {}, order, bidSlots);
      if ("reason" in r) {
        rejected.push({ order, reason: r.reason });
        continue;
      }
      if (r.price > ctx.credits) {
        rejected.push({ order, reason: `${cardDef(order.cardId)!.name}: ${r.price} Credits, only ${ctx.credits} left` });
        continue;
      }
      if (order.slot !== undefined) bidSlots.add(order.slot);
      ctx.credits -= r.price;
      accepted.push(order);
    }
    return;
  }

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
}

/**
 * The two phases of a Command Deck round (DDR-013 §1): `command` for map orders and card plays,
 * `market` for buys. The round resolves once, after the market phase, with both phases' orders.
 */
export type RoundPhase = "command" | "market";

/** Whether the room plays a market phase: only with the Command Deck (DDR-013 §4). */
export function hasMarketPhase(config: Partial<Pick<GameConfig, "cardMode">>): boolean {
  return (config.cardMode ?? "off") === "commandDeck";
}

/**
 * The orders a player holds after a submission in `phase` (DDR-013 §1). In the command phase the
 * submission replaces everything except buys, which wait for the market. In the market phase the
 * command orders are locked: the held ones stay, and only the submitted buys are taken.
 */
export function phaseOrders(phase: RoundPhase, held: readonly Order[], submitted: readonly Order[]): Order[] {
  if (phase === "command") return submitted.filter((o) => o.type !== "BUY_CARD");
  return [...held.filter((o) => o.type !== "BUY_CARD"), ...submitted.filter((o) => o.type === "BUY_CARD")];
}
