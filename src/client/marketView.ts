import type { PlayerView } from "../engine/view.js";
import type { Order } from "../types.js";
import { cardDef } from "../engine/cards.js";
import { creditsLeft, offersLeft } from "./cards.js";

/**
 * The market in two looks (SPEC §3.8.1, owner 2026-12-19): on wide screens a Market pile in the
 * card bar opens a drawer on the map's right edge with the offers as full cards; on phones the
 * sheet has a Hand | Market switch and the offers are a swipe shelf. Both use these helpers.
 */

export interface MarketOffer {
  cardId: string;
  cost: number;
  /** Enough Credits left this round to buy it */
  affordable: boolean;
}

/** The offers still on sale after this round's queued buys, with what each costs. */
export function marketOffers(view: Pick<PlayerView, "cards">, orders: readonly Order[]): MarketOffer[] {
  if (!view.cards) return [];
  const credits = creditsLeft(view, orders);
  return offersLeft(view, orders).map((cardId) => {
    const cost = cardDef(cardId)?.cost ?? 0;
    return { cardId, cost, affordable: cost <= credits };
  });
}

/** What the Market pile and the sheet's Market tab show: offers on sale (or in the trade row), Credits left. */
export function marketSummary(
  view: Pick<PlayerView, "cards" | "tradeRow">,
  orders: readonly Order[]
): { offers: number; affordable: number; credits: number } {
  if (!view.cards) return { offers: 0, affordable: 0, credits: 0 };
  const credits = creditsLeft(view, orders);
  if (view.tradeRow) {
    const row = view.tradeRow.row;
    return { offers: row.length, affordable: row.filter((id) => (cardDef(id)?.cost ?? 0) <= credits).length, credits };
  }
  const offers = marketOffers(view, orders);
  return { offers: offers.length, affordable: offers.filter((o) => o.affordable).length, credits };
}

/** The sheet's two tabs on phones. */
export type SheetCardTab = "hand" | "market";
