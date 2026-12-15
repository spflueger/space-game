import type { CardsView } from "../engine/view.js";

/**
 * What the card animations show when a new round arrives (SPEC §3.8.1): how many cards the refill
 * drew into the hand and whether the discard pile became the new draw pile. Pure; the client
 * knows only its own piles, so it compares the old and the new own view.
 */
export interface RoundCardMotion {
  /** Cards drawn by the refill: the last `drawn` cards of the new hand */
  drawn: number;
  /** The draw pile ran out and the discard pile was shuffled into it */
  reshuffled: boolean;
}

/**
 * `kept` is the number of hand cards the player kept (not played, not scrapped, not discarded).
 * Without a refill (same round, or no old view) nothing moves.
 */
export function roundCardMotion(
  prev: { round: number; cards?: Pick<CardsView, "drawCount" | "hand"> } | null,
  next: { round: number; cards?: Pick<CardsView, "drawCount" | "hand"> } | null,
  kept: number
): RoundCardMotion {
  if (!prev?.cards || !next?.cards || next.round <= prev.round) return { drawn: 0, reshuffled: false };
  const drawn = Math.max(0, next.cards.hand.length - Math.max(0, kept));
  // Without a reshuffle the draw pile shrinks by exactly the cards drawn
  const reshuffled = next.cards.drawCount > prev.cards.drawCount - drawn;
  return { drawn, reshuffled };
}

/** Stagger of the drawn cards so the whole refill stays within `totalMs` (≤ 400 ms). */
export function drawStaggerMs(index: number, drawn: number, cardMs = 240, totalMs = 400): number {
  if (drawn <= 1) return 0;
  const step = Math.min(50, Math.max(0, (totalMs - cardMs) / (drawn - 1)));
  return Math.round(index * step);
}

/** Whether the player asked the system for less motion (no animations then). */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
