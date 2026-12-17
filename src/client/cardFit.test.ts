import { describe, expect, it } from "vitest";
import { CARD_RATIO, fitCard } from "./cardFit.js";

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

  it("gives the largest try when nothing fits", () => {
    expect(fitCard(() => false, { baseFontPx: 13 })).toEqual({ fontScale: 0.7, sizeScale: 2 });
  });

  it("has a playing card's proportions", () => {
    expect(CARD_RATIO).toBeCloseTo(88 / 63);
  });
});
