import type { RoundPhase } from "../engine/orders.js";

/**
 * What the screen shows in each phase of a Command Deck round (DDR-013 §5): the command phase
 * has the map and the hand, the market phase has the market as its focus, no hand, and a
 * read-only map. Without cards there is only the command phase.
 */

/** The round's phase from the server's round info; older servers send none: command. */
export function roundPhase(roundInfo: { phase?: RoundPhase } | null | undefined): RoundPhase {
  return roundInfo?.phase ?? "command";
}

export interface PhaseScreen {
  /** The hand (card bar on wide screens, the sheet's cards on phones) */
  hand: boolean;
  /** The market as the phase's focus */
  market: boolean;
  /** Map orders: planet clicks, drags, card drops */
  mapInput: boolean;
  /** Short name for the top bar; empty without cards */
  label: string;
}

export function phaseScreen(phase: RoundPhase, hasCards: boolean): PhaseScreen {
  if (!hasCards) return { hand: false, market: false, mapInput: true, label: "" };
  if (phase === "market") return { hand: false, market: true, mapInput: false, label: "Market" };
  return { hand: true, market: false, mapInput: true, label: "Command" };
}

/**
 * Phones (DDR-013 §5): in the market phase the market fills the view in the sheet, and closing the
 * sheet shows the map. When the market phase starts the sheet opens; when the command phase starts
 * it is left as the player had it.
 */
export function sheetOpenOnPhaseChange(prev: RoundPhase | null, next: RoundPhase, open: boolean): boolean {
  return next === "market" && prev === "command" ? true : open;
}
