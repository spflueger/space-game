import type { LayoutMode } from "./layout.js";
import { nextCardTarget, type CardTargeting } from "./cards.js";

/**
 * Card plays on a portrait phone (SPEC §3.8.1, owner 2026-12-19): the hand sits in the bottom
 * sheet, which covers most of the map. While a card waits for a planet (or is dragged), the sheet
 * gets out of the way; when the play is done or cancelled it comes back, but only if it was open
 * before. Fewest taps: tap a card, tap a planet, and the hand is back for the next card.
 */

/** Whether the map must be free now: a play waits for a map target, or a card is being dragged. */
export function needsFreeMap(
  layout: LayoutMode,
  targeting: CardTargeting | null,
  dragging: boolean
): boolean {
  // Only the portrait sheet covers the map; the landscape side panel and desktop leave it free
  if (layout !== "sheet") return false;
  if (dragging) return true;
  if (!targeting || targeting.choosing || targeting.confirming) return false;
  const need = nextCardTarget(targeting);
  // A Scrap target is picked in the hand itself
  return need !== null && need.target !== "handCard";
}

/** What the flow remembers while the map is free: whether to reopen the sheet afterwards. */
export type SheetFlow = { reopen: boolean } | null;

/**
 * One step of the flow: when the map must be free, the sheet closes (remembering whether it was
 * open); when it no longer must, the sheet reopens if it was open before. A sheet the player
 * opens or closes by hand in between is left as it is, except that the final reopen wins.
 */
export function sheetFlowStep(
  flow: SheetFlow,
  freeMap: boolean,
  sheetOpen: boolean
): { flow: SheetFlow; sheetOpen: boolean } {
  if (freeMap && flow === null) return { flow: { reopen: sheetOpen }, sheetOpen: false };
  if (!freeMap && flow !== null) return { flow: null, sheetOpen: flow.reopen || sheetOpen };
  return { flow, sheetOpen };
}
