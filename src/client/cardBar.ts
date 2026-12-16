/**
 * The card bar under the map (SPEC §3.8.1): compact (hover enlarges a card) or tall (full cards).
 * The choice lives in this browser only (localStorage), like the personal options.
 */

export const CARD_BAR_STORAGE_KEY = "space_game_card_bar";

/** Minimal storage interface (localStorage in the browser, a stub in tests). */
export interface CardBarStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Whether the bar shows tall cards; compact by default and for anything unknown. */
export function loadCardBarTall(storage: CardBarStorage | null): boolean {
  try {
    return storage?.getItem(CARD_BAR_STORAGE_KEY) === "tall";
  } catch {
    return false;
  }
}

export function saveCardBarTall(storage: CardBarStorage | null, tall: boolean): void {
  try {
    storage?.setItem(CARD_BAR_STORAGE_KEY, tall ? "tall" : "compact");
  } catch {
    // Storage full or blocked (private mode): the choice still applies for this session
  }
}
