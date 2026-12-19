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
 * The floating card bar (owner feedback 2026-12-17) lies over the bottom of the map. What has to
 * make room for it, in px from the map column's bottom edge: the board fits above `inset`
 * (`MapFrame.insetBottom`, which counts from the map area inside the column's `mapPadding`), and
 * the Deep Space ruler (bottom left) and the zoom controls (bottom right) move up above the bar
 * (`liftLeft`, `liftRight`) only when the bar reaches under them; 0 = stay where they are.
 */
export interface CardBarClearance {
  inset: number;
  liftLeft: number;
  liftRight: number;
}

export const NO_CARD_BAR_CLEARANCE: CardBarClearance = { inset: 0, liftLeft: 0, liftRight: 0 };

/** Width the ruler needs at the column's bottom left (px from the column's left edge). */
export const RULER_SPACE_PX = 160;
/** Width the zoom controls need at the column's bottom right. */
export const CONTROLS_SPACE_PX = 84;

export function cardBarClearance(
  columnWidth: number,
  bar: { left: number; width: number; height: number; bottom: number },
  { gap = 8, mapPadding = 8 }: { gap?: number; mapPadding?: number } = {}
): CardBarClearance {
  if (bar.height <= 0) return NO_CARD_BAR_CLEARANCE;
  const top = bar.bottom + bar.height + gap;
  return {
    inset: Math.max(0, top - mapPadding),
    liftLeft: bar.left < RULER_SPACE_PX ? top : 0,
    liftRight: columnWidth - (bar.left + bar.width) < CONTROLS_SPACE_PX ? top : 0,
  };
}

/**
 * Below this width the wide layout uses the compact top bar too (owner feedback 2026-12-17:
 * the bar fits tablets): the labels give way to icons and the Ready button gets its short label.
 */
export const COMPACT_HEADER_MAX_PX = 1279;

/** Whether the top bar is the compact one: always on phones, and on narrower wide screens. */
export function compactHeader(layout: LayoutMode, narrow: boolean): boolean {
  return layout !== "wide" || narrow;
}
