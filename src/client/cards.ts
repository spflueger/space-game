import type { BuyCardOrder, DiscardCardOrder, Order, PlayCardOrder } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import type { OrderDraftState } from "./orders.js";
import { cardDef, countCards, type CardColour } from "../engine/cards.js";
import { comboBonuses, comboColours } from "../engine/combos.js";
import {
  FLEET_REF,
  SEND_REF,
  cardKeywords,
  keywordHandler,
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

/** The keywords of a card that need a target, in the order the player picks them. */
export function cardTargets(cardId: string): KeywordHandler[] {
  const def = cardDef(cardId);
  return def ? cardKeywords(def.effects).map((k) => k.handler).filter((h) => !!h.target) : [];
}

/** A card play being targeted: the card and the targets picked so far, keyed by keyword id. */
export interface CardTargeting {
  cardId: string;
  targets: Record<string, string>;
  /**
   * The copy that was clicked or dragged: its index in `view.cards.hand` (owner feedback
   * 2026-12-16: with two copies of a card, the right one must not select the left one). Unset:
   * the first copy left.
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
 * Which hand copies the drafted card orders use (client only, never sent): identical copies are
 * the same rules-wise, but the bar must remove, highlight and animate the copy the player picked.
 * Orders without an entry (e.g. restored after a reload) take the first free copy.
 */
const orderSlots = new WeakMap<Order, { card?: number; targets?: Record<string, number> }>();

/** Remembers the hand copies a queued play or discard uses (see `orderSlots`). */
export function setOrderSlots(order: Order, slots: { card?: number; targets?: Record<string, number> }): void {
  orderSlots.set(order, slots);
}

/** The next keyword the player has to pick a target for, or null when the play is complete. */
export function nextCardTarget(t: CardTargeting): KeywordHandler | null {
  return cardTargets(t.cardId).find((h) => !t.targets[h.id]) ?? null;
}

export const TARGET_PROMPT: Readonly<Record<TargetKind, string>> = {
  ownPlanet: "click one of your planets",
  attackPlanet: "click the planet you attack",
  handCard: "click another card in your hand",
  fleet: "click one of your fleets or a flight arrow",
};

/** The kind of target the next keyword of the play needs in this view's mode (DDR-010 §7), or null. */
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
 * Where a fleet a card targets flies (DDR-010 §7), e.g. "fleet → Sector 1-2" or "fleet → deep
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
 * Queued Assault per fleet reference (`send:<tag>`, `fleet:<id>`), colour combos included
 * (DDR-007 §4, DDR-010 §7): what the fleet will destroy before its battle, not how many cards.
 */
export function queuedFleetAssault(orders: readonly Order[]): Map<string, number> {
  const result = new Map<string, number>();
  const add = (ref: string | undefined, n: number) => {
    if (n > 0 && ref && parseFleetRef(ref)) result.set(ref, (result.get(ref) ?? 0) + n);
  };
  for (const o of orders) {
    if (o.type === "PLAY_CARD") add(o.targets?.assault, cardDef(o.cardId)?.effects.assault ?? 0);
  }
  for (const b of comboBonuses(draftedPlays(orders))) if (b.handler.id === "assault") add(b.target, b.amount);
  return result;
}

/**
 * The hand minus the cards already played, discarded or named for Scrap in the draft, each with
 * its index in `view.cards.hand`. A card order takes the copy it remembers (`setOrderSlots`) if
 * that copy is still free, else the first free copy of the card.
 */
export function handLeftSlots(view: Pick<PlayerView, "cards">, orders: readonly Order[]): HandCard[] {
  const hand = view.cards?.hand ?? [];
  const taken = hand.map(() => false);
  const unslotted: string[] = [];
  const take = (id: string, slot: number | undefined) => {
    if (slot !== undefined && hand[slot] === id && !taken[slot]) taken[slot] = true;
    else unslotted.push(id);
  };
  for (const o of orders) {
    if (o.type !== "DISCARD_CARD" && o.type !== "PLAY_CARD") continue;
    const slots = orderSlots.get(o);
    take(o.cardId, slots?.card);
    if (o.type !== "PLAY_CARD") continue;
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

/** The hand minus the cards already played or named for Scrap in the draft. */
export function handLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): string[] {
  return handLeftSlots(view, orders).map((c) => c.id);
}

/** Bank + Credits of the drafted plays and their colour combos (DDR-007 §4) − prices of the drafted buys. */
export function creditsLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): number {
  let credits = view.cards?.bank ?? 0;
  for (const o of orders) {
    if (o.type === "PLAY_CARD") credits += cardDef(o.cardId)?.effects.credits ?? 0;
    if (o.type === "BUY_CARD") credits -= cardDef(o.cardId)?.cost ?? 0;
  }
  for (const b of comboBonuses(draftedPlays(orders))) if (b.handler.id === "credits") credits += b.amount;
  return credits;
}

function draftedPlays(orders: readonly Order[]): PlayCardOrder[] {
  return orders.filter((o): o is PlayCardOrder => o.type === "PLAY_CARD");
}

/**
 * The colour combo state of the draft (DDR-007 §4), for the hand bar: the colours that already
 * trigger (2+ plays) and those one more play would trigger (1 play), with the combo text.
 */
export function comboHint(orders: readonly Order[]): { active: CardColour[]; oneMore: CardColour[] } {
  const plays = draftedPlays(orders);
  const active = comboColours(plays);
  const played = new Set(plays.map((p) => cardDef(p.cardId)?.colour).filter((c): c is CardColour => !!c));
  return { active, oneMore: [...played].filter((c) => !active.includes(c)) };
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

/** Produce uses per planet in the draft (they count toward the per-planet cap). */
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
  // Deep Space (DDR-010 §7): Assault goes on an own fleet or a queued send, never on a planet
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
    if (need.id === "produce") {
      if (planet.productionBlocked) return "Recently conquered: this planet cannot produce yet";
      if (planet.contested && view.siegeBlocksPlanet !== false) return "Contested: this planet cannot produce during the siege";
      const max = view.maxGeneratePerPlanet ?? 0;
      if (max > 0 && produceCount(orders, planetId) >= max) return `At most ${max} production per planet per round`;
    }
    return null;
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
  cardId: string
): string | null {
  const need = nextCardTarget(t);
  if (!need || need.target !== "handCard") return "Pick a planet on the map";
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
  };
  if (t.slot !== undefined || t.targetSlots) setOrderSlots(order, { card: t.slot, targets: t.targetSlots });
  return { success: true, nextState: { ...state, orders: [...state.orders, order] } };
}

/** Adds a buy of one of this round's offers (no action cost). */
export function addBuyCardOrder(
  state: OrderDraftState,
  view: PlayerView,
  cardId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const def = cardDef(cardId);
  if (!def || !offersLeft(view, state.orders).includes(cardId)) {
    return { success: false, error: "That card is not on offer", nextState: state };
  }
  const credits = creditsLeft(view, state.orders);
  if (def.cost > credits) {
    return { success: false, error: `${def.name} costs ${def.cost}, you have ${credits}`, nextState: state };
  }
  const order: BuyCardOrder = { type: "BUY_CARD", playerId: state.playerId, planetId: "", cardId };
  return { success: true, nextState: { ...state, orders: [...state.orders, order] } };
}

/**
 * Discards a hand card for free (DDR-004 §3): it goes to the discard pile at the end of the round,
 * before the refill, so a replacement is drawn. No action cost; undoable until Ready.
 */
export function addDiscardCardOrder(
  state: OrderDraftState,
  view: PlayerView,
  cardId: string,
  /** The copy in `view.cards.hand` (see `CardTargeting.slot`) */
  slot?: number
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (!handLeft(view, state.orders).includes(cardId)) {
    return { success: false, error: "That card is no longer in your hand", nextState: state };
  }
  const order: DiscardCardOrder = { type: "DISCARD_CARD", playerId: state.playerId, planetId: "", cardId };
  if (slot !== undefined) setOrderSlots(order, { card: slot });
  return { success: true, nextState: { ...state, orders: [...state.orders, order] } };
}

/**
 * After an order was removed: drops the latest buys while the credits are below 0 (a removed
 * Credits card can leave buys unpaid; the server would refuse the whole set).
 */
export function dropUnpaidBuys(orders: Order[], bank: number): Order[] {
  const result = [...orders];
  const credits = () => creditsLeft({ cards: { bank } as PlayerView["cards"] }, result);
  while (credits() < 0) {
    let i = result.length - 1;
    while (i >= 0 && result[i]!.type !== "BUY_CARD") i--;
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
    const e = cardDef(o.cardId)?.effects ?? {};
    const produce = o.targets?.produce;
    const assault = o.targets?.assault;
    if (produce && (e.produce ?? 0) > 0) {
      const m = at(produce);
      if (m) m.produce += e.produce!;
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
  // The final values: colour combos add to the same targets (DDR-007 §4), so a marker shows how
  // many defenders die before the battle and how many units are produced, not how many cards
  for (const b of comboBonuses(draftedPlays(orders))) {
    if (!b.target || (b.handler.id !== "assault" && b.handler.id !== "produce")) continue;
    const m = at(b.target);
    if (m) m[b.handler.id] += b.amount;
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
  roundsLeft: number;
  own: boolean;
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
    badges.push({ planetId: id, x: pt.x, y: pt.y, radius: pt.radius, cardId: eq.cardId, lives: eq.lives, roundsLeft: eq.roundsLeft, own: eq.ownerId === view.playerId });
  }
  return badges;
}

/** Counts of a card list as "2× Supply, Trade" for compact display. */
export function summarizeCards(ids: readonly string[]): string {
  return [...countCards(ids).entries()]
    .map(([id, n]) => `${n > 1 ? `${n}× ` : ""}${cardDef(id)?.name ?? id}`)
    .join(", ");
}
