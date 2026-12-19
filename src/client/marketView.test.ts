import { describe, expect, it } from "vitest";
import type { PlayerView } from "../engine/view.js";
import type { Order } from "../types.js";
import { marketOffers, marketSummary } from "./marketView.js";

function view(bank: number, offers: string[], tradeRow?: string[]): Pick<PlayerView, "cards" | "tradeRow"> {
  return {
    cards: { bank, offers } as unknown as PlayerView["cards"],
    tradeRow: tradeRow ? ({ row: tradeRow, deckCount: 10 } as unknown as PlayerView["tradeRow"]) : undefined,
  };
}

describe("market view (SPEC §3.8.1)", () => {
  it("lists the offers with their cost and whether the Credits left buy them", () => {
    const v = view(3, ["assemblyLine", "reconDrone", "shieldGenerator"]);
    expect(marketOffers(v, [])).toEqual([
      { cardId: "assemblyLine", cost: 3, affordable: true },
      { cardId: "reconDrone", cost: 2, affordable: true },
      { cardId: "shieldGenerator", cost: 4, affordable: false },
    ]);
  });

  it("leaves out queued buys and counts their cost", () => {
    const v = view(3, ["assemblyLine", "reconDrone"]);
    const orders: Order[] = [{ type: "BUY_CARD", cardId: "reconDrone" } as Order];
    expect(marketOffers(v, orders)).toEqual([{ cardId: "assemblyLine", cost: 3, affordable: false }]);
    expect(marketSummary(v, orders)).toEqual({ offers: 1, affordable: 0, credits: 1 });
  });

  it("summarises the trade row in trade row mode", () => {
    const v = view(2, [], ["reconDrone", "shieldGenerator"]);
    expect(marketSummary(v, [])).toEqual({ offers: 2, affordable: 1, credits: 2 });
  });

  it("is empty without cards", () => {
    expect(marketOffers({ cards: undefined }, [])).toEqual([]);
    expect(marketSummary({ cards: undefined, tradeRow: undefined }, [])).toEqual({ offers: 0, affordable: 0, credits: 0 });
  });
});
