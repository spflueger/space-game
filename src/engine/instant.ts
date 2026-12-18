import type { GameConfig } from "../config.js";
import type { GameState, Order, PlayCardOrder } from "../types.js";
import { createRng } from "../utils/prng.js";
import { cardDef, clonePlayerCards, playEffects, refillHand, removeOne } from "./cards.js";
import { validateOrders } from "./orders.js";

/**
 * Instant draws (DDR-010 §3). A card with Draw is played at once while the round is planned: the
 * card leaves the hand, its cards are drawn into the hand, and the play is stored in
 * `PlayerCards.locked`, so it cannot be undone (undo would let a player peek at the deck). Its
 * other effects act at resolution with every other play (resolveTurn takes the locked plays from
 * the state). The draw uses an own seeded stream (seed, round, seat, locked plays so far), so it is
 * deterministic and never shifts other dice; the round record's `stateBefore` holds the result.
 */
export function instantPlay(
  state: GameState,
  playerId: string,
  order: PlayCardOrder,
  config: GameConfig
): { ok: true; nextState: GameState; drawn: string[] } | { ok: false; error: string } {
  if ((config.cardMode ?? "off") !== "commandDeck") return { ok: false, error: "Cards exist only in the Command Deck mode" };
  if (state.isGameOver) return { ok: false, error: "The game is over" };
  const cards = state.cards?.[playerId];
  if (!cards) return { ok: false, error: "This player has no cards" };
  if (!state.players[playerId]?.isAlive) return { ok: false, error: "You are out of the game" };
  const def = cardDef(order.cardId);
  if (!def) return { ok: false, error: `Unknown card '${order.cardId}'` };
  const n = playEffects(def.id, order.mode).draw ?? 0;
  if (n <= 0) return { ok: false, error: `${def.name} has no Draw: queue it as an order` };

  // A clean copy of the play: never trust a client's locked flag or extra fields
  const play: PlayCardOrder = {
    type: "PLAY_CARD",
    playerId,
    planetId: typeof order.planetId === "string" ? order.planetId : "",
    cardId: def.id,
    targets: { ...(order.targets ?? {}) },
    ...(order.mode === "secondary" ? { mode: "secondary" as const } : {}),
  };
  if (!cards.hand.includes(def.id)) return { ok: false, error: `Card '${def.name}' is not in the hand` };
  const locked = cards.locked ?? [];
  // Valid together with the plays already locked this round (budget, Credits, targets), checked
  // as a locked play against the hand without its card
  const next = clonePlayerCards(cards);
  removeOne(next.hand, def.id);
  const candidate: PlayCardOrder = { ...play, locked: true };
  const v = validateOrders(
    { ...state, cards: { ...state.cards, [playerId]: next } },
    playerId,
    [...locked.map((o) => ({ ...o, locked: true })), candidate],
    config
  );
  if (!v.acceptedOrders.includes(candidate)) {
    const reason = v.rejectedOrders.find((r) => r.order === candidate)?.reason ?? "The play is not valid";
    return { ok: false, error: reason };
  }

  const seat = Object.keys(state.players).sort().indexOf(playerId);
  const rng = createRng((config.seed + state.round * 10007 + 0x2c1b3c6d + seat * 7919 + locked.length * 104729) >>> 0);
  const before = next.hand.length;
  refillHand(next, before + n, rng);
  const drawn = next.hand.slice(before);
  next.locked = [...locked, candidate];
  return { ok: true, nextState: { ...state, cards: { ...state.cards, [playerId]: next } }, drawn };
}

/**
 * A player's orders for validation and resolution: the round's locked plays from the state
 * first, then the submitted orders without any play that claims to be locked (DDR-010 §3).
 */
export function withLockedPlays(state: Pick<GameState, "cards">, playerId: string, orders: readonly Order[]): Order[] {
  const locked = (state.cards?.[playerId]?.locked ?? []).map((o) => ({ ...o, locked: true as const }));
  return [...locked, ...orders.filter((o) => !(o.type === "PLAY_CARD" && o.locked))];
}
