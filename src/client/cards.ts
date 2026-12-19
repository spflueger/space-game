import type { BuyCardOrder, CardPlayMode, Order, PlayCardOrder } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import type { OrderDraftState } from "./orders.js";
import {
  CARD_CATEGORY_HELP,
  CARD_COLOUR_NAMES,
  RESOURCE_NAME,
  cardActionCost,
  cardCategory,
  cardDef,
  cardText,
  countCards,
  playCredits,
  playEffects,
  playNetActions,
  type CardCategory,
  type CardColour,
  type EquipDestroy,
} from "../engine/cards.js";
import { allyBonuses, allyText } from "../engine/ally.js";
import { equipEffect, equipRoundsText, equipText, roundsLeftText } from "../engine/equip.js";
import { CAPITAL_RELOCATION_COST, capitalOf } from "../engine/capital.js";
import {
  FLEET_REF,
  SEND_REF,
  cardKeywords,
  keywordHandler,
  moveKey,
  parseFleetRef,
  targetKindOf,
  type KeywordHandler,
  type TargetKind,
} from "../engine/keywords.js";

/**
 * Client side of the Command Deck (DDR-004): which cards are still in the hand while orders are
 * drafted, the credits left for buys, card targeting and the map markers of queued card plays.
 * Playing and buying cost no action. The server validates everything again.
 */

/** The keywords of a card's effect (primary or alternative) that need a target, in pick order. */
export function cardTargets(cardId: string, mode?: CardPlayMode): KeywordHandler[] {
  return cardKeywords(playEffects(cardId, mode))
    .map((k) => k.handler)
    .filter((h) => !!h.target);
}

/**
 * A card play being targeted: the card, its effect and the targets picked so far, keyed by keyword
 * id. `choosing`: the card has two effects and the player still picks one (DDR-009 §1).
 */
export interface CardTargeting {
  cardId: string;
  targets: Record<string, string>;
  mode?: CardPlayMode;
  choosing?: boolean;
  /** A Draw play picked by click waits for an explicit confirm: it locks (DDR-010 §3) */
  confirming?: boolean;
  /**
   * The copy that was clicked or dragged: its index in `view.cards.hand` (with two copies of a card,
   * the right one must not select the left one). Unset: the first copy left.
   */
  slot?: number;
  /** The same for the hand cards picked as targets (Scrap), keyed by keyword id */
  targetSlots?: Record<string, number>;
}

/** A card of the hand left in the draft, with its index in `view.cards.hand`. */
export interface HandCard {
  id: string;
  slot: number;
}

/**
 * Which hand copies the drafted card plays use (client only, never sent): identical copies are the
 * same rules-wise, but the bar must remove, highlight and animate the copy the player picked.
 * Orders without an entry (e.g. restored after a reload) take the first free copy.
 */
const orderSlots = new WeakMap<Order, { card?: number; targets?: Record<string, number> }>();

/** Remembers the hand copies a queued play uses (see `orderSlots`). */
export function setOrderSlots(order: Order, slots: { card?: number; targets?: Record<string, number> }): void {
  orderSlots.set(order, slots);
}

/** The next keyword the player has to pick a target for, or null when the play is complete. */
export function nextCardTarget(t: CardTargeting): KeywordHandler | null {
  if (t.choosing) return null;
  return cardTargets(t.cardId, t.mode).find((h) => !t.targets[h.id]) ?? null;
}

export const TARGET_PROMPT: Readonly<Record<TargetKind, string>> = {
  ownPlanet: "click one of your planets",
  attackPlanet: "click the planet you attack",
  handCard: "click another card in your hand",
  otherPlanet: "click a planet that is not yours",
  adjacentPlanet: "click a planet next to one of yours",
  move: "click the destination of one of your queued moves",
  fleet: "click one of your fleets or a flight arrow",
};

/**
 * The words of the target banner over the map (SPEC §3.8.1) while a play waits for a target:
 * the card's name and what to pick, "tap" with touch input; in Deep Space an Assault names a fleet
 * (DDR-012 §7). Null when no target is needed.
 */
export function targetBannerText(
  t: CardTargeting | null,
  touch: boolean,
  deepSpace = false
): { card: string; prompt: string } | null {
  if (!t) return null;
  const need = nextCardTarget(t);
  const kind = need ? targetKindOf(need, deepSpace) : undefined;
  if (!need || !kind) return null;
  const pick = TARGET_PROMPT[kind].replace(/^click/, touch ? "Tap" : "Click");
  const locks = isInstantPlay(t.cardId, t.mode) ? " · draws at once, cannot be undone" : "";
  return { card: cardDef(t.cardId)?.name ?? t.cardId, prompt: `${need.label}: ${pick}${locks}` };
}

/** The biggest queued Move of the draft to `planetId` (Stealth target, DDR-009 §2), as moveKey. */
export function moveTargetTo(orders: readonly Order[], planetId: string): string | null {
  const sends = orders
    .filter((o): o is Extract<Order, { type: "SEND_FORCES" }> => o.type === "SEND_FORCES" && o.toPlanetId === planetId)
    .sort((a, b) => b.forces - a.forces);
  return sends[0] ? moveKey(sends[0].planetId, sends[0].toPlanetId) : null;
}

/** The targeting with `planetId` as its next target (a Move target is stored as moveKey). */
export function withPlanetTarget(orders: readonly Order[], t: CardTargeting, planetId: string): CardTargeting {
  const need = nextCardTarget(t);
  if (!need) return t;
  const value = need.target === "move" ? (moveTargetTo(orders, planetId) ?? planetId) : planetId;
  return { ...t, targets: { ...t.targets, [need.id]: value } };
}

/** The kind of target the next keyword of the play needs in this view's mode (DDR-012 §7), or null. */
export function nextTargetKind(view: Pick<PlayerView, "deepSpace">, t: CardTargeting): TargetKind | null {
  const need = nextCardTarget(t);
  return need ? (targetKindOf(need, !!view.deepSpace) ?? null) : null;
}

/** The fleet target of a queued send (Deep Space): `send:<tag>`, or null for an untagged send. */
export function sendRef(order: Order): string | null {
  return order.type === "SEND_FORCES" && order.tag ? `${SEND_REF}${order.tag}` : null;
}

/** The fleet target of an own fleet in space: `fleet:<id>`. */
export function fleetRef(fleetId: string): string {
  return `${FLEET_REF}${fleetId}`;
}

/**
 * Where a fleet a card targets flies (DDR-012 §7), e.g. "fleet → Sector 1-2" or "fleet → deep
 * space"; null when `ref` is no fleet reference.
 */
export function fleetRefLabel(
  view: Pick<PlayerView, "planets"> & Partial<Pick<PlayerView, "fleets">>,
  orders: readonly Order[],
  ref: string
): string | null {
  const r = parseFleetRef(ref);
  if (!r) return null;
  let to = "";
  if (r.kind === "send") {
    const send = orders.find((o) => o.type === "SEND_FORCES" && o.tag === r.id);
    to = send?.type === "SEND_FORCES" ? send.toPlanetId : "";
  } else {
    const fly = orders.find((o) => o.type === "FLY" && o.fleetId === r.id);
    to = fly?.type === "FLY" ? fly.toPlanetId : (view.fleets?.find((f) => f.id === r.id)?.to ?? "");
  }
  const planet = to ? view.planets[to] : undefined;
  return `fleet → ${planet ? planet.name : "deep space"}`;
}

/**
 * Queued Assault per fleet reference (`send:<tag>`, `fleet:<id>`), Ally bonuses included
 * (DDR-010 §5, DDR-012 §7): what the fleet will destroy before its battle, not how many cards.
 */
export function queuedFleetAssault(orders: readonly Order[]): Map<string, number> {
  const result = new Map<string, number>();
  const add = (ref: string | undefined, n: number) => {
    if (n > 0 && ref && parseFleetRef(ref)) result.set(ref, (result.get(ref) ?? 0) + n);
  };
  for (const o of orders) {
    if (o.type === "PLAY_CARD") add(o.targets?.assault, playEffects(o.cardId, o.mode)?.assault ?? 0);
  }
  for (const b of allyBonuses(draftedPlays(orders))) if (b.handler.id === "assault") add(b.target, b.amount);
  return result;
}

/** The hand minus the cards already played or named for Scrap in the draft. */
export function handLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): string[] {
  return handLeftSlots(view, orders).map((c) => c.id);
}

/**
 * The hand minus the cards already played or named for Scrap in the draft, each with its index in
 * `view.cards.hand`. A play takes the copy it remembers (`setOrderSlots`) if that copy is still
 * free, else the first free copy of the card.
 */
export function handLeftSlots(view: Pick<PlayerView, "cards">, orders: readonly Order[]): HandCard[] {
  const hand = view.cards?.hand ?? [];
  const taken = hand.map(() => false);
  const unslotted: string[] = [];
  const take = (id: string, slot: number | undefined) => {
    if (slot !== undefined && hand[slot] === id && !taken[slot]) taken[slot] = true;
    else unslotted.push(id);
  };
  // Locked plays (DDR-010 §3): their cards already left the hand, their hand-card targets go too
  for (const o of view.cards?.locked ?? []) {
    for (const [k, t] of Object.entries(o.targets ?? {})) {
      if (keywordHandler(k)?.target === "handCard") take(t, undefined);
    }
  }
  for (const o of orders) {
    if (o.type !== "PLAY_CARD") continue;
    const slots = orderSlots.get(o);
    take(o.cardId, slots?.card);
    for (const [k, t] of Object.entries(o.targets ?? {})) {
      if (keywordHandler(k)?.target === "handCard") take(t, slots?.targets?.[k]);
    }
  }
  for (const id of unslotted) {
    const i = hand.findIndex((h, j) => h === id && !taken[j]);
    if (i >= 0) taken[i] = true;
  }
  return hand.map((id, slot) => ({ id, slot })).filter((c) => !taken[c.slot]);
}

/** The hand copy a targeting play highlights: the one clicked or dragged, else the first one left; or null. */
export function selectedHandSlot(hand: readonly HandCard[], t: CardTargeting | null): number | null {
  if (!t) return null;
  const card = hand.find((c) => c.slot === t.slot && c.id === t.cardId) ?? hand.find((c) => c.id === t.cardId);
  return card?.slot ?? null;
}

/**
 * Bank + Credits (and Tax) of the drafted plays and their Ally bonuses (DDR-010 §5) − Pay of the drafted
 * plays (Mercenary Contract, DDR-009 §11) − prices of the drafted buys.
 */
export function creditsLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): number {
  let credits = view.cards?.bank ?? 0;
  const locked = view.cards?.locked ?? [];
  for (const o of [...locked, ...orders]) {
    if (o.type === "PLAY_CARD") {
      const e = playEffects(o.cardId, o.mode);
      credits += playCredits(e, view.cards?.ownedPlanets ?? 0) - (e.pay ?? 0);
    }
    if (o.type === "BUY_CARD") credits -= o.bid ?? cardDef(o.cardId)?.cost ?? 0;
    if (o.type === "RELOCATE_CAPITAL") credits -= CAPITAL_RELOCATION_COST;
  }
  for (const b of allyBonuses([...locked, ...draftedPlays(orders)])) if (b.handler.id === "credits") credits += b.amount;
  return credits;
}

function draftedPlays(orders: readonly Order[]): PlayCardOrder[] {
  return orders.filter((o): o is PlayCardOrder => o.type === "PLAY_CARD");
}

/** This round's offers minus the ones already bought in the draft. */
export function offersLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): string[] {
  const left = [...(view.cards?.offers ?? [])];
  for (const o of orders) {
    if (o.type !== "BUY_CARD") continue;
    const i = left.indexOf(o.cardId);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
}

/** Produce uses per planet in the draft (they count toward the per-planet production-card limit). */
function produceCount(orders: readonly Order[], planetId: string): number {
  return orders.filter((o) => o.type === "PLAY_CARD" && o.targets?.produce === planetId).length;
}

/** Why `planetId` cannot be the next target of the card play, or null. */
export function cardTargetError(
  view: PlayerView,
  orders: readonly Order[],
  t: CardTargeting,
  planetId: string
): string | null {
  const need = nextCardTarget(t);
  // Deep Space (DDR-012 §7): Assault goes on an own fleet or a queued send, never on a planet
  if (need && targetKindOf(need, !!view.deepSpace) === "fleet") {
    const ref = parseFleetRef(planetId);
    const hint = `In Deep Space, ${need.label} goes on one of your fleets or a flight arrow`;
    if (!ref) return hint;
    if (ref.kind === "send") return orders.some((o) => o.type === "SEND_FORCES" && o.tag === ref.id) ? null : hint;
    return view.fleets.some((f) => f.id === ref.id && f.ownerId === view.playerId) ? null : hint;
  }
  const planet = view.planets[planetId];
  if (!need || need.target === "handCard") return "Pick a card from your hand, not a planet";
  if (!planet) return "Unknown planet";
  if (need.target === "ownPlanet") {
    if (planet.ownerId !== view.playerId) return `${need.label} needs one of your planets`;
    if (need.id === "equip") {
      // At most one equip card per planet (DDR-007 §1), also counting this draft's plays
      if (planet.equipment) return `${planet.name} already has equipment`;
      if (orders.some((o) => o.type === "PLAY_CARD" && o.targets?.equip === planetId)) return `An equip card is already queued for ${planet.name}`;
    }
    if (need.id === "produce" || need.id === "hire") {
      if (planet.productionBlocked) return "Recently conquered: this planet cannot produce yet";
      if (planet.contested && view.siegeBlocksPlanet !== false) return "Contested: this planet cannot produce during the siege";
    }
    if (need.id === "produce") {
      // DDR-009 §4: own counter for production cards; Muster and Mercenary Contract do not count
      const max = view.cardProductionPerPlanet ?? view.maxGeneratePerPlanet ?? 0;
      if (max > 0 && produceCount(orders, planetId) >= max) return `At most ${max} production cards per planet per round`;
    }
    if (need.id === "outpost") {
      if (planetId === capitalOf(view.players[view.playerId])) return "Forward Outpost needs a planet other than your capital";
    }
    return null;
  }
  if (need.target === "otherPlanet") {
    return planet.ownerId === view.playerId ? `${need.label} needs a planet that is not yours` : null;
  }
  if (need.target === "adjacentPlanet") {
    const next = view.routes.some((r) => r.to === planetId && view.planets[r.from]?.ownerId === view.playerId);
    return next ? null : `${need.label} needs a planet next to one of yours`;
  }
  if (need.target === "move") {
    const key = moveTargetTo(orders, planetId);
    if (!key) return "Stealth needs the destination of one of your queued moves";
    const taken = orders.some((o) => o.type === "PLAY_CARD" && o.targets?.stealth === key);
    return taken ? "That move already has Stealth" : null;
  }
  if (planet.ownerId === view.playerId && (planet.landed?.[view.playerId] ?? 0) <= 0) {
    return `${need.label} needs a planet you attack`;
  }
  return null;
}

/** Why `cardId` from the hand cannot be the next (card) target, or null. */
export function cardHandTargetError(
  view: PlayerView,
  orders: readonly Order[],
  t: CardTargeting,
  cardId: string,
  /** The clicked copy's index in `view.cards.hand`, if known */
  slot?: number
): string | null {
  const need = nextCardTarget(t);
  if (!need || need.target !== "handCard") return "Pick a planet on the map";
  if (slot !== undefined && slot === t.slot) return "Pick another card of your hand (not the one you play)";
  const left = handLeft(view, orders);
  left.splice(left.indexOf(t.cardId), 1);
  for (const [k, c] of Object.entries(t.targets)) if (keywordHandler(k)?.target === "handCard") left.splice(left.indexOf(c), 1);
  return left.includes(cardId) ? null : "Pick another card of your hand (not the one you play)";
}

/** Adds a finished card play to the draft (no action cost). */
export function addPlayCardOrder(
  state: OrderDraftState,
  view: PlayerView,
  t: CardTargeting
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const left = handLeft(view, state.orders);
  if (!left.includes(t.cardId)) {
    return { success: false, error: "That card is no longer in your hand", nextState: state };
  }
  if (nextCardTarget(t) !== null) return { success: false, error: "Pick all targets first", nextState: state };
  left.splice(left.indexOf(t.cardId), 1);
  for (const [k, c] of Object.entries(t.targets)) {
    if (keywordHandler(k)?.target !== "handCard") continue;
    if (!left.includes(c)) return { success: false, error: "The card to scrap is not in your hand", nextState: state };
    left.splice(left.indexOf(c), 1);
  }
  const firstPlanet = Object.values(t.targets).find((x) => view.planets[x]) ?? "";
  const order: PlayCardOrder = {
    type: "PLAY_CARD",
    playerId: state.playerId,
    planetId: firstPlanet,
    cardId: t.cardId,
    targets: { ...t.targets },
    ...(t.mode === "secondary" ? { mode: "secondary" as const } : {}),
  };
  if (t.slot !== undefined || t.targetSlots) setOrderSlots(order, { card: t.slot, targets: t.targetSlots });
  // A play uses its action cost and gives its +Actions (DDR-010 §2); Pay needs the Credits
  const e = playEffects(t.cardId, t.mode);
  const actions = playNetActions(t.cardId, t.mode);
  if (actions > state.remainingBudget) {
    return { success: false, error: `Needs ${actions} action${actions === 1 ? "" : "s"}, ${state.remainingBudget} left`, nextState: state };
  }
  const credits = creditsLeft(view, state.orders);
  if ((e.pay ?? 0) > credits) {
    return { success: false, error: `Needs ${e.pay} ${RESOURCE_NAME}, you have ${credits}`, nextState: state };
  }
  const orders = [...state.orders, order];
  return {
    success: true,
    nextState: {
      ...state,
      orders,
      spentBudget: state.spentBudget + actions,
      remainingBudget: state.remainingBudget - actions,
    },
  };
}

/**
 * Adds a buy (no action cost). Personal market: one of this round's offers. Trade row (DDR-010 §7):
 * with a `slot`, a blind bid on that row card at its printed cost (raise it with changeBid);
 * without, an always-available consumable at its price.
 */
export function addBuyCardOrder(
  state: OrderDraftState,
  view: PlayerView,
  cardId: string,
  slot?: number
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const def = cardDef(cardId);
  const row = view.tradeRow;
  if (row) {
    if (!def) return { success: false, error: "Unknown card", nextState: state };
    if (slot === undefined ? !row.consumables.includes(cardId) : row.row[slot] !== cardId) {
      return { success: false, error: "That card is not in the trade row", nextState: state };
    }
    if (slot !== undefined && bidOn(state.orders, slot)) {
      return { success: false, error: `You already bid on ${def.name}`, nextState: state };
    }
  } else if (!def || !offersLeft(view, state.orders).includes(cardId)) {
    return { success: false, error: "That card is not on offer", nextState: state };
  }
  const credits = creditsLeft(view, state.orders);
  if (def.cost > credits) {
    return { success: false, error: `${def.name} costs ${def.cost}, you have ${credits}`, nextState: state };
  }
  const order: BuyCardOrder = {
    type: "BUY_CARD",
    playerId: state.playerId,
    planetId: "",
    cardId,
    ...(row && slot !== undefined ? { slot, bid: def.cost } : {}),
  };
  return { success: true, nextState: { ...state, orders: [...state.orders, order] } };
}

/** The drafted bid on one trade-row slot (DDR-010 §7), if any. */
export function bidOn(orders: readonly Order[], slot: number): BuyCardOrder | undefined {
  return orders.find((o): o is BuyCardOrder => o.type === "BUY_CARD" && o.slot === slot);
}

/**
 * Raises or lowers the drafted bid on a trade-row slot by `delta`: never below the printed cost,
 * never above the Credits left.
 */
export function changeBid(
  state: OrderDraftState,
  view: PlayerView,
  slot: number,
  delta: number
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const order = bidOn(state.orders, slot);
  const def = order && cardDef(order.cardId);
  if (!order || !def) return { success: false, error: "No bid on that card", nextState: state };
  const current = order.bid ?? def.cost;
  const bid = current + delta;
  if (bid < def.cost) return { success: false, error: `A bid on ${def.name} must be at least ${def.cost}`, nextState: state };
  if (bid - current > creditsLeft(view, state.orders)) {
    return { success: false, error: `Not enough ${RESOURCE_NAME} to bid ${bid}`, nextState: state };
  }
  return {
    success: true,
    nextState: { ...state, orders: state.orders.map((o) => (o === order ? { ...order, bid } : o)) },
  };
}

/**
 * After an order was removed: drops the latest buys while the credits are below 0 (a removed
 * Credits card can leave buys unpaid; the server would refuse the whole set).
 */
export function dropUnpaidBuys(orders: Order[], bank: number, ownedPlanets = 0): Order[] {
  const result = [...orders];
  const credits = () => creditsLeft({ cards: { bank, ownedPlanets } as PlayerView["cards"] }, result);
  while (credits() < 0) {
    let i = result.length - 1;
    while (i >= 0 && result[i]!.type !== "BUY_CARD") i--;
    // No buy left: a play that pays Credits (Mercenary Contract) goes instead
    if (i < 0) {
      i = result.length - 1;
      while (i >= 0) {
        const o = result[i]!;
        if (o.type === "PLAY_CARD" && (playEffects(o.cardId, o.mode).pay ?? 0) > 0) break;
        i--;
      }
    }
    // Then a capital relocation (SPEC §3.11), which is paid from the same Credits
    if (i < 0) i = result.findIndex((o) => o.type === "RELOCATE_CAPITAL");
    if (i < 0) break;
    result.splice(i, 1);
  }
  return result;
}

/** A small map marker of a queued card play (DDR-004: produce in green, assault in red). */
export interface CardMarker {
  planetId: string;
  x: number;
  y: number;
  radius: number;
  produce: number;
  assault: number;
  /** A queued equip card for this planet (DDR-007) */
  equip?: string;
}

export function cardMarkers(
  orders: readonly Order[],
  points: Readonly<Record<string, { x: number; y: number; radius: number }>>
): CardMarker[] {
  const byPlanet = new Map<string, CardMarker>();
  const at = (planetId: string) => {
    let m = byPlanet.get(planetId);
    if (!m) {
      const p = points[planetId];
      if (!p) return null;
      m = { planetId, x: p.x, y: p.y, radius: p.radius, produce: 0, assault: 0 };
      byPlanet.set(planetId, m);
    }
    return m;
  };
  for (const o of orders) {
    if (o.type !== "PLAY_CARD") continue;
    const e = playEffects(o.cardId, o.mode);
    const produce = o.targets?.produce ?? o.targets?.hire;
    const assault = o.targets?.assault;
    if (produce && (e.produce ?? 0) + (e.hire ?? 0) > 0) {
      const m = at(produce);
      if (m) m.produce += (e.produce ?? 0) + (e.hire ?? 0);
    }
    if (assault && (e.assault ?? 0) > 0) {
      const m = at(assault);
      if (m) m.assault += e.assault!;
    }
    const equip = o.targets?.equip;
    if (equip && (e.equip ?? 0) > 0) {
      const m = at(equip);
      if (m) m.equip = o.cardId;
    }
  }
  return [...byPlanet.values()];
}

/** A map badge of an equip card lying on a planet (DDR-007 §5): only where the view shows it. */
export interface EquipmentBadge {
  planetId: string;
  x: number;
  y: number;
  radius: number;
  cardId: string;
  lives: number;
  /** Missing: it stays until it is destroyed */
  roundsLeft?: number;
  /** A remembered sighting: the round a scan last saw it (DDR-010 §4) */
  lastSeenRound?: number;
  own: boolean;
  /** Hover text: card, effect, lives, rounds, last seen */
  title: string;
}

/** Hover text of an equipment badge, e.g. "Laser Tower: Defender's edge · 4 lives · 3 rounds left". */
export function equipmentBadgeTitle(eq: Pick<EquipmentBadge, "cardId" | "lives" | "roundsLeft" | "lastSeenRound">): string {
  const parts = [equipEffect(eq.cardId)?.short, eq.lives > 0 ? `${eq.lives} ${eq.lives === 1 ? "life" : "lives"}` : "", roundsLeftText(eq.roundsLeft)];
  const text = `${cardDef(eq.cardId)?.name ?? eq.cardId}: ${parts.filter((p) => p).join(" · ")}`;
  return eq.lastSeenRound !== undefined ? `${text} (last seen in round ${eq.lastSeenRound})` : text;
}

export function equipmentBadges(
  view: Pick<PlayerView, "planets" | "playerId">,
  points: Readonly<Record<string, { x: number; y: number; radius: number }>>
): EquipmentBadge[] {
  const badges: EquipmentBadge[] = [];
  for (const [id, p] of Object.entries(view.planets).sort(([a], [b]) => a.localeCompare(b))) {
    const pt = points[id];
    if (!p.equipment || !pt) continue;
    const eq = p.equipment;
    badges.push({
      planetId: id,
      x: pt.x,
      y: pt.y,
      radius: pt.radius,
      cardId: eq.cardId,
      lives: eq.lives,
      ...(eq.roundsLeft !== undefined ? { roundsLeft: eq.roundsLeft } : {}),
      ...(eq.lastSeenRound !== undefined ? { lastSeenRound: eq.lastSeenRound } : {}),
      own: eq.ownerId === view.playerId,
      title: equipmentBadgeTitle(eq),
    });
  }
  return badges;
}

/** Counts of a card list as "2× Supply, Trade" for compact display. */
export function summarizeCards(ids: readonly string[]): string {
  return [...countCards(ids).entries()]
    .map(([id, n]) => `${n > 1 ? `${n}× ` : ""}${cardDef(id)?.name ?? id}`)
    .join(", ");
}

/** Whether a play of this card resolves at once on the server and locks (Draw, DDR-010 §3). */
export function isInstantPlay(cardId: string, mode?: CardPlayMode): boolean {
  return (playEffects(cardId, mode).draw ?? 0) > 0;
}

/**
 * Checks a fully targeted Draw play against the draft like a queued play (hand, actions, Credits)
 * and returns the order to send to the server's instant play, or why it cannot be played.
 */
export function instantPlayOrder(
  state: OrderDraftState,
  view: PlayerView,
  t: CardTargeting
): { ok: true; order: PlayCardOrder } | { ok: false; error: string } {
  const res = addPlayCardOrder(state, view, t);
  if (!res.success) return { ok: false, error: res.error ?? "Card play failed" };
  return { ok: true, order: res.nextState.orders[res.nextState.orders.length - 1] as PlayCardOrder };
}

/**
 * An icon bubble at the top of a card face (DDR-010 §5): action cost, category, destruction type
 * of an equip card, Ally. `how` explains it on hover or tap.
 */
export interface CardBubble {
  kind: "actions" | "role" | "category" | "destroy" | "ally";
  icon: string;
  /** Short text next to the icon, may be "" */
  label: string;
  how: string;
  /** Compact explanation for the zoom note that points at the bubble, e.g. "Costs 1 action" */
  short: string;
}

const CATEGORY_ICON: Readonly<Record<CardCategory, string>> = { permanent: "↻", consumable: "✕", equipment: "🛡" };

const CATEGORY_SHORT: Readonly<Record<CardCategory, string>> = {
  permanent: "Permanent: back to your discard pile",
  consumable: "Consumable: leaves the game when played",
  equipment: "Equipment: installed on the map",
};

const ROLE_ICON: Readonly<Record<CardColour, string>> = {
  military: "⚔",
  industry: "⚙",
  commerce: "◈",
  intel: "👁",
};

const DESTROY_BUBBLE: Readonly<Record<EquipDestroy, { icon: string; how: (lives: number) => string; short: (lives: number) => string }>> = {
  lives: {
    icon: "♥",
    short: (n) => `${n} lives, then destroyed`,
    how: (n) => `${n} lives: they take the hits on your defenders first. Destroyed (out of the game) at 0 lives or when the planet is lost.`,
  },
  planetLost: { icon: "⚑", short: () => "Destroyed when the planet is lost", how: () => "Destroyed (out of the game) only when the planet changes owner." },
  attacked: { icon: "⚔", short: () => "Destroyed when its planet is attacked", how: () => "Destroyed (out of the game) at the start of the first battle on its planet, before it acts there." },
};

/** The icon bubbles of a card, in face order. */
export function cardBubbles(cardId: string): CardBubble[] {
  const def = cardDef(cardId);
  if (!def) return [];
  const acts = cardActionCost(cardId);
  const category = cardCategory(cardId);
  const bubbles: CardBubble[] = [
    {
      kind: "actions",
      icon: "⚡",
      label: String(acts),
      how: acts === 0 ? "Free to play: uses no action." : `Uses ${acts} action${acts === 1 ? "" : "s"} when played.`,
      short: acts === 0 ? "Free: uses no action" : `Costs ${acts} action${acts === 1 ? "" : "s"}`,
    },
    {
      kind: "role",
      icon: ROLE_ICON[def.colour],
      label: "",
      how: `${CARD_COLOUR_NAMES[def.colour]} card.`,
      short: `${CARD_COLOUR_NAMES[def.colour]} card`,
    },
    { kind: "category", icon: CATEGORY_ICON[category], label: "", how: CARD_CATEGORY_HELP[category], short: CATEGORY_SHORT[category] },
  ];
  if (def.equip) {
    const d = DESTROY_BUBBLE[def.equip.destroy];
    const lives = def.equip.lives ?? 0;
    bubbles.push({ kind: "destroy", icon: d.icon, label: def.equip.destroy === "lives" ? String(lives) : "", how: d.how(lives), short: d.short(lives) });
  }
  const ally = allyText(cardId);
  if (ally) {
    bubbles.push({
      kind: "ally",
      icon: "✚",
      label: "",
      how: def.allyOtherCards
        ? `${ally}: once more when you play another ${CARD_COLOUR_NAMES[def.colour]} card that is not a ${def.name} in the same round.`
        : `${ally}: once more when you play another ${CARD_COLOUR_NAMES[def.colour]} card in the same round, with the same targets.`,
      short: def.allyOtherCards ? ally : `${ally} with another ${CARD_COLOUR_NAMES[def.colour]} card`,
    });
  }
  return bubbles;
}

/** The short text of a card face: the bubbles carry category, destruction type and lives. */
export function cardFaceText(cardId: string): string {
  const def = cardDef(cardId);
  if (!def?.equip) return cardText(cardId);
  const short = [equipEffect(cardId)?.short ?? def.equip.effect, equipRoundsText(def.equip)].filter((t) => t !== "").join(" · ");
  return cardText(cardId).replace(equipText(cardId), short);
}

/** CSS selector of a hand card tile: the copy at `slot` if known, else the first copy. */
export function handCardSelector(cardId: string, slot?: number): string {
  return `#card-hand [data-card="${cardId}"]${slot !== undefined ? `[data-slot="${slot}"]` : ""}`;
}
