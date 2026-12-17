import type { Order } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import { cardDef } from "../engine/cards.js";
import { keywordHandler } from "../engine/keywords.js";
import { removeDraftOrder, type OrderDraftState } from "./orders.js";
import { cardTargetError, nextCardTarget, withPlanetTarget, type CardTargeting } from "./cards.js";
import { modeLabel } from "../engine/cards.js";

/**
 * Drag and drop of hand cards (DDR-004, SPEC §3.8.1): the pure part. A card dragged from the hand
 * bar is dropped on a planet; the drop is checked like a click on that planet. Cards that need no
 * planet (Credits, Draw) are played by a drop anywhere on the map. A card with a second target
 * (e.g. Produce + Assault) keeps targeting after the first drop: the second target is picked by
 * click, the same as the click-card-then-click-planet way (the simpler robust variant).
 */

/** Pointer travel (px) before a press on a card becomes a drag instead of a click. */
export const DRAG_THRESHOLD_PX = 6;

export function isDrag(dx: number, dy: number, threshold = DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(dx, dy) >= threshold;
}

/** The planets that are valid for the next target of the play (empty when it needs no planet). */
export function validCardTargets(view: PlayerView, orders: readonly Order[], t: CardTargeting): Set<string> {
  const need = nextCardTarget(t);
  const result = new Set<string>();
  if (!need || need.target === "handCard") return result;
  for (const id of Object.keys(view.planets)) {
    if (cardTargetError(view, orders, t, id) === null) result.add(id);
  }
  return result;
}

export type DropOutcome =
  | { ok: false; error: string }
  /** `complete`: every target is picked, add the play; else keep targeting with `targeting` */
  | { ok: true; targeting: CardTargeting; complete: boolean };

/**
 * A drop of the dragged play on the map: on `planetId`, or on empty map space (null). Outside the
 * map the caller snaps the card back without calling this.
 */
export function dropCardOnMap(
  view: PlayerView,
  orders: readonly Order[],
  t: CardTargeting,
  planetId: string | null
): DropOutcome {
  const need = nextCardTarget(t);
  if (!need) return { ok: true, targeting: t, complete: true };
  if (need.target === "handCard") return { ok: true, targeting: t, complete: false };
  if (!planetId) return { ok: false, error: `Drop ${cardDef(t.cardId)?.name ?? "the card"} on a planet` };
  const error = cardTargetError(view, orders, t, planetId);
  if (error) return { ok: false, error };
  const next: CardTargeting = withPlanetTarget(orders, t, planetId);
  return { ok: true, targeting: next, complete: nextCardTarget(next) === null };
}

/** A queued card play or buy, as the hand bar lists it (with its index in the draft). */
export interface QueuedCard {
  index: number;
  type: "PLAY_CARD" | "BUY_CARD" | "DISCARD_CARD";
  cardId: string;
  name: string;
  /** "Produce Vega, Assault Rigel", "buy" … */
  detail: string;
}

export function queuedCardOrders(view: Pick<PlayerView, "planets">, orders: readonly Order[]): QueuedCard[] {
  const result: QueuedCard[] = [];
  orders.forEach((o, index) => {
    if (o.type !== "PLAY_CARD" && o.type !== "BUY_CARD" && o.type !== "DISCARD_CARD") return;
    const def = cardDef(o.cardId);
    const name = def?.name ?? o.cardId;
    /** A target as text: a planet, a hand card, or a Move "from>to" (Stealth) */
    const targetName = (target: string): string => {
      const [from, to] = target.split(">");
      if (to !== undefined && view.planets[from!] && view.planets[to]) return `${view.planets[from!]!.name} → ${view.planets[to]!.name}`;
      return view.planets[target]?.name ?? cardDef(target)?.name ?? target;
    };
    // The effect's name, for alternatives and named effects (e.g. Capital Boost)
    const named = o.type === "PLAY_CARD" && def?.secondary && (o.mode === "secondary" || def.primaryLabel);
    const mode = named ? `${modeLabel(o.cardId, (o as { mode?: "primary" | "secondary" }).mode ?? "primary")}: ` : "";
    const detail =
      o.type === "BUY_CARD"
        ? "buy"
        : o.type === "DISCARD_CARD"
        ? "discard"
        : mode +
            (Object.entries(o.targets ?? {})
              .map(([k, target]) => `${keywordHandler(k)?.label ?? k} ${targetName(target)}`)
              .join(", ") || "played");
    result.push({ index, type: o.type, cardId: o.cardId, name, detail });
  });
  return result;
}

/**
 * Takes a queued card play, buy or discard back (the card returns to the hand or the offers). Other orders
 * and bad indexes leave the draft unchanged. Buys a removed Credits card paid for go too.
 */
export function undoCardOrder(draft: OrderDraftState, index: number): OrderDraftState {
  const o = draft.orders[index];
  if (!o || (o.type !== "PLAY_CARD" && o.type !== "BUY_CARD" && o.type !== "DISCARD_CARD")) return draft;
  return removeDraftOrder(draft, index);
}

/** Index of the latest queued play with a target on `planetId` (a map marker dragged back), or -1. */
export function lastPlayOnPlanet(orders: readonly Order[], planetId: string): number {
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i]!;
    if (o.type === "PLAY_CARD" && Object.values(o.targets ?? {}).includes(planetId)) return i;
  }
  return -1;
}
