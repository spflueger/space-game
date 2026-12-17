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
  { baseFontPx, minFontPx = 9 }: { baseFontPx: number; minFontPx?: number }
): CardFit {
  const fonts = FONT_STEPS.filter((f, i) => i === 0 || baseFontPx * f >= minFontPx);
  for (const f of fonts) if (fits(f, 1)) return { fontScale: f, sizeScale: 1 };
  const smallest = fonts[fonts.length - 1]!;
  for (const g of GROW_STEPS) if (fits(smallest, g)) return { fontScale: smallest, sizeScale: g };
  return { fontScale: smallest, sizeScale: GROW_STEPS[GROW_STEPS.length - 1]! };
}
