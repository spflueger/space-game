import { useLayoutEffect } from "preact/hooks";
import { fitCard } from "./cardFit.js";

/**
 * One card shape (cardFit.ts): measures the card at its fixed 63:88 size and shrinks the font
 * (`--card-fs`), then, if `grow`, grows the card (`--card-grow`) until the text fits. Runs again
 * when `key` changes. Cards that must keep their size (hand and market tiles) pass `grow: false`.
 */
export function useCardFit(
  ref: { current: HTMLElement | null },
  key: string,
  { grow = true, minFontPx = 9 }: { grow?: boolean; minFontPx?: number } = {}
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof getComputedStyle !== "function") return;
    const set = (f: number, g: number) => {
      el.style.setProperty("--card-fs", String(f));
      el.style.setProperty("--card-grow", String(g));
    };
    set(1, 1);
    // An element that is not laid out (hidden tab, test DOM) has nothing to measure
    if (el.clientHeight === 0) return;
    const baseFontPx = parseFloat(getComputedStyle(el).fontSize) || 13;
    const fit = fitCard(
      (f, g) => {
        set(f, g);
        return el.scrollHeight <= el.clientHeight + 1;
      },
      { baseFontPx, minFontPx, grow }
    );
    set(fit.fontScale, fit.sizeScale);
  }, [key, grow, minFontPx]);
}
