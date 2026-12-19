import { describe, expect, it } from "vitest";
import { CARD_RATIO, fitCard, marketFit } from "./cardFit.js";

/** A fake card: `need` px² of text at font scale 1 (area grows with the font scale squared). */
const card = (need: number, width = 200) => (fontScale: number, sizeScale: number) => {
  const w = width * sizeScale;
  return need * fontScale * fontScale <= w * w * CARD_RATIO * 0.5;
};

describe("card fit (one card shape)", () => {
  it("keeps the font when the text fits", () => {
    expect(fitCard(card(10_000), { baseFontPx: 13 })).toEqual({ fontScale: 1, sizeScale: 1 });
  });

  it("shrinks the font first", () => {
    const fit = fitCard(card(30_000), { baseFontPx: 13 });
    expect(fit.sizeScale).toBe(1);
    expect(fit.fontScale).toBeLessThan(1);
  });

  it("then grows the card, never below the readable font", () => {
    const fit = fitCard(card(80_000), { baseFontPx: 13 });
    expect(fit.sizeScale).toBeGreaterThan(1);
    expect(13 * fit.fontScale).toBeGreaterThanOrEqual(9);
    // A small base font cannot shrink as far
    expect(fitCard(card(80_000), { baseFontPx: 10 }).fontScale).toBeGreaterThanOrEqual(0.9);
  });

  it("never grows a fixed-size card (the bar's large cards), only shrinks its font further", () => {
    const fit = fitCard(card(80_000), { baseFontPx: 13, minFontPx: 7, grow: false });
    expect(fit.sizeScale).toBe(1);
    expect(fit.fontScale).toBeLessThan(0.7);
    expect(fitCard(() => false, { baseFontPx: 13, minFontPx: 7, grow: false })).toEqual({ fontScale: 0.6, sizeScale: 1 });
  });

  it("gives the largest try when nothing fits", () => {
    expect(fitCard(() => false, { baseFontPx: 13 })).toEqual({ fontScale: 0.7, sizeScale: 2 });
  });

  it("has a playing card's proportions", () => {
    expect(CARD_RATIO).toBeCloseTo(88 / 63);
  });
});

describe("marketFit", () => {
  const card = { width: 200, height: 280 };

  it("keeps full-size cards in one column when they fit", () => {
    expect(marketFit({ width: 240, height: 900 }, card, 3, 10)).toEqual({ scale: 1, columns: 1 });
  });

  it("shrinks the stacked cards together when they do not fit the height", () => {
    const fit = marketFit({ width: 240, height: 700 }, card, 3, 10);
    expect(fit.columns).toBe(1);
    expect(fit.scale).toBeCloseTo((700 - 20) / (3 * 280));
  });

  it("never grows a card past full size or wider than the panel", () => {
    expect(marketFit({ width: 150, height: 2000 }, card, 2, 10)).toEqual({ scale: 0.75, columns: 1 });
  });

  it("uses a second column only when the cards stay larger with it", () => {
    // 6 offers on a short, wide panel: two columns of three beat one column of six
    const fit = marketFit({ width: 420, height: 600 }, card, 6, 10);
    expect(fit.columns).toBe(2);
    expect(fit.scale).toBeCloseTo((600 - 20) / (3 * 280));
  });

  it("handles an empty market and unmeasured cards", () => {
    expect(marketFit({ width: 240, height: 700 }, card, 0, 10)).toEqual({ scale: 1, columns: 1 });
    expect(marketFit({ width: 240, height: 700 }, { width: 0, height: 0 }, 3, 10)).toEqual({ scale: 1, columns: 1 });
  });
});
