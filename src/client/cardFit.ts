/**
 * One card shape for every full card view (owner feedback 2026-12-16): the hover lift, the
 * gallery, the pinned zoom and the bar's large cards all have a real card's proportions (63:88).
 * Text that does not fit first gets a smaller font, down to a readable minimum; only then the
 * whole card grows, keeping its proportions. Pure: the caller measures whether a try fits.
 */

/** Height / width of a playing card (63 × 88 mm). */
export const CARD_RATIO = 88 / 63;

/** Font scales tried in turn while the text does not fit. */
export const FONT_STEPS: readonly number[] = [1, 0.93, 0.86, 0.8, 0.75, 0.7];

/** Further font scales for cards that must keep their size (no growth). */
export const FIXED_EXTRA_FONT_STEPS: readonly number[] = [0.65, 0.6];

/** Card growth tried (with the smallest font) when no font scale fits. */
export const GROW_STEPS: readonly number[] = [1.1, 1.2, 1.35, 1.5, 1.7, 2];

export interface CardFit {
  /** Multiplies every font size of the card */
  fontScale: number;
  /** Multiplies the card's width (and so its height) */
  sizeScale: number;
}

/**
 * The largest font scale whose text fits at the base size, else the smallest font scale that is
 * still readable (`baseFontPx × scale ≥ minFontPx`) on the smallest grown card that fits. When
 * nothing fits, the largest try.
 */
export function fitCard(
  fits: (fontScale: number, sizeScale: number) => boolean,
  { baseFontPx, minFontPx = 9, grow = true }: { baseFontPx: number; minFontPx?: number; grow?: boolean }
): CardFit {
  const steps = grow ? FONT_STEPS : [...FONT_STEPS, ...FIXED_EXTRA_FONT_STEPS];
  const fonts = steps.filter((f, i) => i === 0 || baseFontPx * f >= minFontPx);
  for (const f of fonts) if (fits(f, 1)) return { fontScale: f, sizeScale: 1 };
  const smallest = fonts[fonts.length - 1]!;
  // A card of fixed size (the bar's large cards, owner 2026-12-18) never grows: smallest font
  if (!grow) return { fontScale: smallest, sizeScale: 1 };
  for (const g of GROW_STEPS) if (fits(smallest, g)) return { fontScale: smallest, sizeScale: g };
  return { fontScale: smallest, sizeScale: GROW_STEPS[GROW_STEPS.length - 1]! };
}

export interface MarketFit {
  /** Shrinks every card (≤ 1), keeping its shape */
  scale: number;
  /** Cards side by side */
  columns: number;
}

/**
 * The market panel's layout (owner feedback 2026-12-17): `count` cards of one size, stacked
 * vertically at full size if they fit, else shrunk together. A second (or third) column is used
 * only when it lets the cards stay larger, e.g. many offers on a short screen. Pure: the caller
 * measures the area and one card at full size.
 */
export function marketFit(
  area: { width: number; height: number },
  card: { width: number; height: number },
  count: number,
  gap: number,
  maxColumns = 3
): MarketFit {
  if (count <= 0 || card.width <= 0 || card.height <= 0) return { scale: 1, columns: 1 };
  let best: MarketFit = { scale: 0, columns: 1 };
  for (let columns = 1; columns <= Math.min(maxColumns, count); columns++) {
    const rows = Math.ceil(count / columns);
    const byWidth = (area.width - (columns - 1) * gap) / (columns * card.width);
    const byHeight = (area.height - (rows - 1) * gap) / (rows * card.height);
    const scale = Math.min(1, byWidth, byHeight);
    // Fewer columns win a tie: one vertical stack is the default look
    if (scale > best.scale + 1e-6) best = { scale, columns };
  }
  return { scale: Math.max(0.1, best.scale), columns: best.columns };
}
