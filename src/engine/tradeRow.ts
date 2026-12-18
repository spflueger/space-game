import type { GameConfig } from "../config.js";
import type { BuyCardOrder, GameState, PlayerCards, TradeRow, TurnEvent } from "../types.js";
import type { Rng } from "../utils/prng.js";
import { cardCategory, cardDef, deckList, shuffle, type DeckCounts } from "./cards.js";

/**
 * The trade row (DDR-010 §7): one shared trade deck, `tradeRowSize` cards face up for everyone,
 * blind bids on them, and the room's consumables always available at their price. Pure helpers;
 * resolveTurn (index.ts) calls resolveTradeRow at the buy step.
 */

export type TradeRowConfig = Partial<Pick<GameConfig, "cardMode" | "marketMode" | "tradeRowSize" | "marketDeck">>;

/** Whether the room plays with the trade row instead of the personal market. */
export function isTradeRow(config: TradeRowConfig): boolean {
  return (config.cardMode ?? "off") === "commandDeck" && config.marketMode === "tradeRow";
}

/** The trade deck before the shuffle: the market counts × player count, consumables left out, table order. */
export function tradeDeckCards(marketDeck: DeckCounts, playerCount: number): string[] {
  const counts: Record<string, number> = {};
  for (const [id, n] of Object.entries(marketDeck)) {
    if (!cardDef(id) || cardCategory(id) === "consumable" || n <= 0) continue;
    counts[id] = n * playerCount;
  }
  return deckList(counts);
}

/** The consumables of the room's market deck: always buyable next to the row at their printed price. */
export function tradeRowConsumables(marketDeck: DeckCounts): string[] {
  return Object.keys(marketDeck).filter((id) => (marketDeck[id] ?? 0) > 0 && cardDef(id) && cardCategory(id) === "consumable");
}

/** A new trade row at the game start: the shuffled trade deck and its first `size` cards face up. */
export function createTradeRow(marketDeck: DeckCounts, playerCount: number, size: number, rng: Pick<Rng, "int">): TradeRow {
  const deck = shuffle(tradeDeckCards(marketDeck, playerCount), rng);
  return { row: deck.splice(0, size), deck };
}

/**
 * The price a valid trade-row buy books in validation, or why it is rejected. `bidSlots` holds the
 * slots the player already bid on this round (one bid per slot).
 */
export function tradeBuyPrice(
  row: TradeRow | undefined,
  marketDeck: DeckCounts,
  order: Pick<BuyCardOrder, "cardId" | "slot" | "bid">,
  bidSlots: ReadonlySet<number>
): { price: number } | { reason: string } {
  const def = cardDef(order.cardId);
  if (!def) return { reason: `Unknown card '${order.cardId}'` };
  if (order.slot === undefined) {
    if (!tradeRowConsumables(marketDeck).includes(def.id)) return { reason: `${def.name} is not in the trade row: bid on a row slot` };
    if (order.bid !== undefined && order.bid !== def.cost) return { reason: `${def.name} has a fixed price of ${def.cost}` };
    return { price: def.cost };
  }
  if (!Number.isInteger(order.slot) || row?.row[order.slot] !== def.id) return { reason: `${def.name} is not in trade row slot ${order.slot}` };
  if (bidSlots.has(order.slot)) return { reason: `You already bid on ${def.name}` };
  const bid = order.bid ?? def.cost;
  if (!Number.isInteger(bid) || bid < def.cost) return { reason: `A bid on ${def.name} must be at least ${def.cost}` };
  return { price: bid };
}

/**
 * The tie order of one round: fewer owned planets first, then the seats in a rotation that moves
 * on by one each round (seat = sorted player id).
 */
export function tieOrder(players: readonly string[], round: number, planetCount: (playerId: string) => number): string[] {
  const seats = [...players].sort();
  const n = seats.length;
  const start = n > 0 ? (((round - 1) % n) + n) % n : 0;
  const rotation = seats.map((_, i) => seats[(start + i) % n]!);
  return [...rotation].sort((a, b) => planetCount(a) - planetCount(b) || rotation.indexOf(a) - rotation.indexOf(b));
}

export interface TradeRowContext {
  round: number;
  /** Every player of the game, for the public log */
  players: readonly string[];
  /** Next round's cards (mutable) */
  cards: Record<string, PlayerCards>;
  events: TurnEvent[];
  playerName(playerId: string): string;
  planetCount(playerId: string): number;
}

/**
 * The buy step of the trade row (DDR-010 §7), on next round's cards. Per row slot the highest bid
 * wins and pays its own bid; ties go by tieOrder; the others pay nothing. Consumables are bought at
 * their price. Bought cards go to the discard pile. Then the oldest unbought row card goes to the
 * bottom of the trade deck and the row is refilled from the top. Returns the next trade row.
 */
export function resolveTradeRow(
  ctx: TradeRowContext,
  row: TradeRow,
  buys: readonly BuyCardOrder[],
  marketDeck: DeckCounts,
  size: number
): TradeRow {
  const order = tieOrder(ctx.players, ctx.round, ctx.planetCount);
  const rank = (id: string) => order.indexOf(id);
  const bought = new Set<number>();

  row.row.forEach((cardId, slot) => {
    const def = cardDef(cardId);
    if (!def) return;
    const bids = buys
      .filter((b) => b.slot === slot && b.cardId === cardId)
      .map((b) => ({ playerId: b.playerId, bid: b.bid ?? def.cost }))
      .sort((a, b) => b.bid - a.bid || rank(a.playerId) - rank(b.playerId));
    if (bids.length === 0) return;
    const winner = bids.find((b) => (ctx.cards[b.playerId]?.bank ?? 0) >= b.bid);
    if (!winner) return;
    const pc = ctx.cards[winner.playerId]!;
    pc.bank -= winner.bid;
    pc.discard.push(def.id);
    bought.add(slot);
    const others = bids.filter((b) => b !== winner);
    ctx.events.push({
      type: "CARD_BOUGHT",
      round: ctx.round,
      playerId: winner.playerId,
      description:
        `${ctx.playerName(winner.playerId)} won ${def.name} for ${winner.bid}` +
        others.map((b) => `, ${ctx.playerName(b.playerId)} bid ${b.bid}`).join(""),
      data: {
        cardId: def.id,
        cost: winner.bid,
        slot,
        bids: bids.map((b) => ({ playerId: b.playerId, bid: b.bid })),
        visibleTo: [...ctx.players],
      },
    });
  });

  // Always-available consumables at their price, in order
  const consumables = new Set(tradeRowConsumables(marketDeck));
  for (const b of buys) {
    if (b.slot !== undefined || !consumables.has(b.cardId)) continue;
    const def = cardDef(b.cardId)!;
    const pc = ctx.cards[b.playerId];
    if (!pc || pc.bank < def.cost) continue;
    pc.bank -= def.cost;
    pc.discard.push(def.id);
    ctx.events.push({
      type: "CARD_BOUGHT",
      round: ctx.round,
      playerId: b.playerId,
      description: `${ctx.playerName(b.playerId)} bought ${def.name} for ${def.cost}`,
      data: { cardId: def.id, cost: def.cost },
    });
  }

  // The oldest unbought card leaves to the bottom of the deck, then the row is refilled
  const left = row.row.filter((_, slot) => !bought.has(slot));
  const deck = [...row.deck];
  const oldest = left.shift();
  if (oldest !== undefined) deck.push(oldest);
  while (left.length < size && deck.length > 0) left.push(deck.shift()!);
  return { deck, row: left };
}

/** The trade row a new game starts with, or undefined when the room uses the personal market. */
export function initialTradeRow(
  config: TradeRowConfig & Pick<GameConfig, "marketDeck">,
  playerCount: number,
  rng: Pick<Rng, "int">
): GameState["tradeRow"] {
  if (!isTradeRow(config)) return undefined;
  return createTradeRow(config.marketDeck, playerCount, config.tradeRowSize ?? 5, rng);
}
