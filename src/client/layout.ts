/**
 * Responsive layout decisions for the browser client, as pure functions. The one place that
 * knows the breakpoints: `useLayoutMode` publishes the result as `html[data-layout]` and all
 * compact styling is written against that attribute instead of `@media` queries.
 */

/** Layout of the game screen: desktop, portrait phone (bottom sheet), landscape phone (side). */
export type LayoutMode = "wide" | "sheet" | "side";

/** At or below this width the layout is compact. */
export const COMPACT_MAX_WIDTH_PX = 800;
/** Touch devices stay compact up to this width, so a landscape phone counts as compact. */
export const COMPACT_MAX_WIDTH_COARSE_PX = 960;
/** Compact and at least this wide relative to its height means a landscape phone. */
export const SIDE_MIN_ASPECT = 1.5;

export function isCompactLayout(width: number, coarsePointer: boolean): boolean {
  return width <= COMPACT_MAX_WIDTH_PX || (coarsePointer && width <= COMPACT_MAX_WIDTH_COARSE_PX);
}

/**
 * The aspect ratio decides between `sheet` and `side`, not `width > height`: an open on-screen
 * keyboard shrinks the height of a portrait phone, and that must not flip it to the side layout.
 */
export function layoutMode(width: number, height: number, coarsePointer: boolean): LayoutMode {
  if (!isCompactLayout(width, coarsePointer)) return "wide";
  return width >= SIDE_MIN_ASPECT * height ? "side" : "sheet";
}

/**
 * Number of log events the player has already seen, used for the badge on the collapsed dock.
 * `seen` is `null` until the first state arrives: that state is the baseline, so rejoining a
 * running game shows no badge for the history. While the sidebar is visible everything counts as
 * seen. A log that shrinks (match restart) re-baselines to the new total.
 */
export function nextSeenEventCount(
  seen: number | null,
  total: number,
  sidebarVisible: boolean
): number {
  if (seen === null || total < seen) return total;
  return sidebarVisible ? total : seen;
}

/** Events that arrived while the sidebar was hidden. */
export function newEventBadge(seen: number | null, total: number): number {
  return seen === null ? 0 : Math.max(0, total - seen);
}

/**
 * Below this width the card bar (owner Q31) shows played cards and market as two tabs of one
 * column instead of two columns, so the hand keeps room (tablets, small laptops).
 */
export const CARD_BAR_TABS_BELOW_PX = 1100;

export function cardBarTabs(width: number): boolean {
  return width < CARD_BAR_TABS_BELOW_PX;
}
