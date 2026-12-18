import type { BuyCardOrder, CardPlayMode, DiscardCardOrder, KeepCardOrder, Order, PlayCardOrder } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import type { OrderDraftState } from "./orders.js";
import { RESOURCE_NAME, cardDef, countCards, playEffects, type CardColour } from "../engine/cards.js";
import { comboBonuses, comboColours } from "../engine/combos.js";
import { CAPITAL_RELOCATION_COST, capitalOf } from "../engine/capital.js";
import { cardKeywords, keywordHandler, moveKey, type KeywordHandler, type TargetKind } from "../engine/keywords.js";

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
};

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

/** The hand minus the cards already played or named for Scrap in the draft. */
export function handLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): string[] {
  const left = [...(view.cards?.hand ?? [])];
  const take = (id: string) => {
    const i = left.indexOf(id);
    if (i >= 0) left.splice(i, 1);
  };
  for (const o of orders) {
    if (o.type === "DISCARD_CARD") take(o.cardId);
    // A kept card stays in the hand (marked), it is not played
    if (o.type !== "PLAY_CARD") continue;
    take(o.cardId);
    for (const [k, t] of Object.entries(o.targets ?? {})) {
      if (keywordHandler(k)?.target === "handCard") take(t);
    }
  }
  return left;
}

/**
 * Bank + Credits of the drafted plays and their colour combos (DDR-007 §4) − Pay of the drafted
 * plays (Mercenary Contract, DDR-009 §11) − prices of the drafted buys.
 */
export function creditsLeft(view: Pick<PlayerView, "cards">, orders: readonly Order[]): number {
  let credits = view.cards?.bank ?? 0;
  for (const o of orders) {
    if (o.type === "PLAY_CARD") {
      const e = playEffects(o.cardId, o.mode);
      credits += (e.credits ?? 0) - (e.pay ?? 0);
    }
    if (o.type === "BUY_CARD") credits -= cardDef(o.cardId)?.cost ?? 0;
    if (o.type === "RELOCATE_CAPITAL") credits -= CAPITAL_RELOCATION_COST;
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

/** Produce uses per planet in the draft (they count toward the per-planet production-card limit). */
function produceCount(orders: readonly Order[], planetId: string): number {
  return orders.filter((o) => o.type === "PLAY_CARD" && o.targets?.produce === planetId).length;
}

/** The hand cards marked to be kept for the next round (DDR-009 §3). */
export function keptCards(orders: readonly Order[]): string[] {
  return orders.filter((o): o is KeepCardOrder => o.type === "KEEP_CARD").map((o) => o.cardId);
}

/**
 * Marks a hand card to be kept for the next round, or unmarks it (toggle; DDR-009 §3). At most
 * `maxRetained` cards; no action cost.
 */
export function toggleKeepCardOrder(
  state: OrderDraftState,
  view: PlayerView,
  cardId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  const i = state.orders.findIndex((o) => o.type === "KEEP_CARD" && o.cardId === cardId);
  const left = handLeft(view, state.orders);
  const keptCount = keptCards(state.orders).filter((id) => id === cardId).length;
  const copies = left.filter((id) => id === cardId).length;
  // Toggle off when every copy in the hand is already kept
  if (i >= 0 && keptCount >= copies) {
    return { success: true, nextState: { ...state, orders: state.orders.filter((_, k) => k !== i) } };
  }
  if (!left.includes(cardId)) return { success: false, error: "That card is no longer in your hand", nextState: state };
  const max = view.cards?.maxRetained ?? 2;
  if (keptCards(state.orders).length >= max) {
    return { success: false, error: `You can keep at most ${max} card${max === 1 ? "" : "s"} for the next round`, nextState: state };
  }
  const order: KeepCardOrder = { type: "KEEP_CARD", playerId: state.playerId, planetId: "", cardId };
  return { success: true, nextState: { ...state, orders: [...state.orders, order] } };
}

/**
 * Drops KEEP_CARD marks whose card is no longer left in the hand (it was played or cycled since),
 * so the server never sees a keep it would reject.
 */
export function dropStaleKeeps(view: PlayerView, orders: Order[]): Order[] {
  const left = handLeft(view, orders);
  const result: Order[] = [];
  for (const o of orders) {
    if (o.type === "KEEP_CARD") {
      const i = left.indexOf(o.cardId);
      if (i < 0) continue;
      left.splice(i, 1);
    }
    result.push(o);
  }
  return result;
}

/** Why `planetId` cannot be the next target of the card play, or null. */
export function cardTargetError(
  view: PlayerView,
  orders: readonly Order[],
  t: CardTargeting,
  planetId: string
): string | null {
  const need = nextCardTarget(t);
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
    ...(t.mode === "secondary" ? { mode: "secondary" as const } : {}),
  };
  // Cards with an Action keyword (Mercenary Contract) use actions; Pay needs the Credits
  const e = playEffects(t.cardId, t.mode);
  const actions = e.action ?? 0;
  if (actions > state.remainingBudget) {
    return { success: false, error: `Needs ${actions} action${actions === 1 ? "" : "s"}, ${state.remainingBudget} left`, nextState: state };
  }
  const credits = creditsLeft(view, state.orders);
  if ((e.pay ?? 0) > credits) {
    return { success: false, error: `Needs ${e.pay} ${RESOURCE_NAME}, you have ${credits}`, nextState: state };
  }
  const orders = dropStaleKeeps(view, [...state.orders, order]);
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
  cardId: string
): { success: boolean; error?: string; nextState: OrderDraftState } {
  if (!handLeft(view, state.orders).includes(cardId)) {
    return { success: false, error: "That card is no longer in your hand", nextState: state };
  }
  const order: DiscardCardOrder = { type: "DISCARD_CARD", playerId: state.playerId, planetId: "", cardId };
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
