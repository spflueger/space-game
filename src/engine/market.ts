import type { GameConfig } from "../config.js";
import type { GameState } from "../types.js";
import { createRng } from "../utils/prng.js";
import { clonePlayerCards, freeRerollsLeft, renewOffers, rerollCost, restockCards } from "./cards.js";

/**
 * Market rerolls (DDR-009 §10). A reroll acts at once while the round is planned, unlike orders:
 * the player sees the new offers before buying. It is a pure, deterministic function of the state
 * (round seed, player, rerolls so far), so the server applies it to the game state and the round
 * record's `stateBefore` (taken when the round resolves) already holds its result.
 */

export type RerollConfig = Pick<GameConfig, "seed"> &
  Partial<Pick<GameConfig, "freeRerollRounds" | "rerollCosts" | "marketOffers" | "cardMode" | "marketDeck" | "marketMode" | "creditsExpire">>;

export interface RerollInfo {
  /** Price of the next reroll in Credits (0 = free) */
  nextCost: number;
  /** Free rerolls left this round (0 or 1) */
  freeLeft: number;
  /** Rerolls made this round */
  used: number;
}

/** The reroll prices a player sees now. */
export function rerollInfo(state: Pick<GameState, "round" | "cards">, playerId: string, config: Partial<RerollConfig>): RerollInfo {
  const used = state.cards?.[playerId]?.rerolls ?? 0;
  const freeRounds = config.freeRerollRounds ?? 5;
  return {
    nextCost: rerollCost(state.round, used, freeRounds, config.rerollCosts ?? [2, 4, 8, 16]),
    freeLeft: freeRerollsLeft(state.round, used, freeRounds),
    used,
  };
}

/**
 * Rerolls one player's market offers: the current offers go back into the own market deck, it is
 * reshuffled, and the same number of offer slots is drawn again. Costs the next reroll price from
 * the bank. Returns the next state (the input is not changed) or why it is refused.
 */
export function rerollMarket(
  state: GameState,
  playerId: string,
  config: RerollConfig
): { ok: true; nextState: GameState; cost: number } | { ok: false; error: string } {
  if ((config.cardMode ?? "off") !== "commandDeck") return { ok: false, error: "The market exists only in the Command Deck mode" };
  if (state.isGameOver) return { ok: false, error: "The game is over" };
  if (config.marketMode === "tradeRow") return { ok: false, error: "The trade row has no rerolls" };
  // Expiring Credits (DDR-010 §10, owner 2026-12-19): a reroll is paid while planning, before the
  // round's Credits arrive, so it could hardly ever be paid; the mode has no rerolls at all
  if (config.creditsExpire === true) return { ok: false, error: "No rerolls while Credits expire" };
  const cards = state.cards?.[playerId];
  if (!cards) return { ok: false, error: "This player has no cards" };
  if (!state.players[playerId]?.isAlive) return { ok: false, error: "You are out of the game" };
  const info = rerollInfo(state, playerId, config);
  if (cards.bank < info.nextCost) {
    return { ok: false, error: `A reroll costs ${info.nextCost} Credits, you have ${cards.bank} in the bank` };
  }
  const slots = Math.max(cards.offers.length, config.marketOffers ?? 3);
  const next = clonePlayerCards(cards);
  next.bank -= info.nextCost;
  next.rerolls = info.used + 1;
  // Own seeded stream per player, round and reroll, so a reroll never shifts other dice
  const seat = Object.keys(state.players).sort().indexOf(playerId);
  const rng = createRng((config.seed + state.round * 10007 + 0x51ed2701 + seat * 7919 + info.used * 104729) >>> 0);
  renewOffers(next, rng, slots, restockCards(config.marketDeck));
  return { ok: true, nextState: { ...state, cards: { ...state.cards, [playerId]: next } }, cost: info.nextCost };
}
