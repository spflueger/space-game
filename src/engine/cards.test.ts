import { describe, it, expect } from "vitest";
import {
  CARDS,
  deckList,
  marketCardIds,
  DEFAULT_MARKET_DECK as marketDeck,
  DEFAULT_STARTING_DECK as startingDeck,
  deckCountsErrors,
  parseDeckImport,
  cardDef,
  renewOffers,
  effectText,
  handSize,
  newPlayerCards,
  refillHand,
  shuffle,
} from "./cards.js";
import { createRng } from "../utils/prng.js";
import { KEYWORDS, keywordHandler } from "./keywords.js";

const STARTING_DECK = deckList(startingDeck);
const MARKET_POOL = marketCardIds();
import type { PlayerCards } from "../types.js";

describe("Command Deck card data (DDR-004)", () => {
  it("has the 16-card starting deck of DDR-009 §1 and a 14-card market", () => {
    expect(STARTING_DECK).toHaveLength(16);
    const count = (id: string) => STARTING_DECK.filter((c) => c === id).length;
    expect({
      supply: count("supply"),
      autoFactory: count("autoFactory"),
      trade: count("trade"),
      recycle: count("recycle"),
      recon: count("recon"),
      stealth: count("stealth"),
      strike: count("strike"),
      fortify: count("fortify"),
    }).toEqual({ supply: 4, autoFactory: 1, trade: 2, recycle: 1, recon: 2, stealth: 2, strike: 2, fortify: 2 });
    // By colour: Industry 5, Commerce 3, Intel 4, Military 4
    const colours: Record<string, number> = {};
    for (const id of STARTING_DECK) colours[CARDS[id]!.colour] = (colours[CARDS[id]!.colour] ?? 0) + 1;
    expect(colours).toEqual({ industry: 5, commerce: 3, intel: 4, military: 4 });
    expect(MARKET_POOL).toHaveLength(14);
    for (const id of [...STARTING_DECK, ...MARKET_POOL]) expect(cardDef(id)?.id).toBe(id);
    for (const id of MARKET_POOL) expect(CARDS[id]!.cost).toBeGreaterThanOrEqual(2);
  });

  it("uses only keywords that have a handler, and count tables for both decks", () => {
    for (const def of Object.values(CARDS)) {
      for (const key of Object.keys({ ...def.effects, ...(def.secondary ?? {}) })) {
        expect(keywordHandler(key), `${def.id}.${key}`).toBeDefined();
      }
    }
    expect(KEYWORDS.map((k) => k.id)).toEqual([
      "action",
      "pay",
      "produce",
      "hire",
      "assault",
      "credits",
      "draw",
      "scrap",
      "cycle",
      "scrapSelf",
      "reveal",
      "scout",
      "stealth",
      "equip",
      "beacon",
      "outpost",
      "fortify",
    ]);
    for (const id of Object.keys(marketDeck)) expect(cardDef(id)).toBeDefined();
    expect(deckList({ a: 2, b: 0, c: 1 })).toEqual(["a", "a", "c"]);
    expect(marketCardIds({ a: 2, b: 0 })).toEqual(["a"]);
  });

  it("does not treat object keys as cards", () => {
    expect(cardDef("toString")).toBeUndefined();
    expect(cardDef("__proto__")).toBeUndefined();
  });

  it("describes effects with the resource name", () => {
    expect(effectText({ produce: 2, credits: 1 })).toBe("Produce 2 · Credits 1");
    expect(effectText({ assault: 1, scrap: 1, draw: 2 })).toBe("Assault 1 · Draw 2 · Scrap 1");
  });
});

describe("hand size (DDR-004 §3)", () => {
  it("is at least 5 and grows at 7, 10, 14, 19 and 25 planets", () => {
    const sizes = [1, 5, 6, 7, 9, 10, 13, 14, 18, 19, 24, 25].map((n) => handSize(n, 5, 10));
    expect(sizes).toEqual([5, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10]);
  });

  it("is capped by the max hand size", () => {
    expect(handSize(30, 5, 9)).toBe(9);
    expect(handSize(0, 5, 9)).toBe(5);
    expect(handSize(100, 3, 4)).toBe(4);
  });
});

describe("deck mechanics (DDR-004 §3)", () => {
  it("shuffles deterministically with the seeded rng", () => {
    expect(shuffle(STARTING_DECK, createRng(7))).toEqual(shuffle(STARTING_DECK, createRng(7)));
    expect([...shuffle(STARTING_DECK, createRng(7))].sort()).toEqual([...STARTING_DECK].sort());
  });

  it("deals a first hand of the hand size and three offers", () => {
    const c = newPlayerCards(createRng(3), 5);
    expect(c.hand).toHaveLength(5);
    expect(c.draw).toHaveLength(11);
    expect(c.offers).toHaveLength(3);
    for (const id of c.offers) expect(MARKET_POOL).toContain(id);
    expect(c.bank).toBe(0);
  });

  it("refills only up to the hand size, keeping kept cards", () => {
    const c: PlayerCards = { draw: ["a", "b", "c"], hand: ["k", "k"], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 };
    refillHand(c, 4, createRng(1));
    expect(c.hand).toEqual(["k", "k", "a", "b"]);
    expect(c.draw).toEqual(["c"]);
  });

  it("reshuffles the discard pile when the draw pile runs out, and stops when both are empty", () => {
    const c: PlayerCards = { draw: ["a"], hand: [], discard: ["x", "y"], bank: 0, offers: [], market: [], extraDraw: 0 };
    refillHand(c, 5, createRng(1));
    expect(c.hand[0]).toBe("a");
    expect([...c.hand].sort()).toEqual(["a", "x", "y"]);
    expect(c.discard).toEqual([]);
    expect(c.draw).toEqual([]);
  });

  it("draws offers from the own market deck, returns unbought ones and runs out", () => {
    const c: PlayerCards = { draw: [], hand: [], discard: [], bank: 0, offers: [], market: ["a", "b", "c", "d"], extraDraw: 0 };
    renewOffers(c, createRng(9));
    expect(c.offers).toHaveLength(3);
    expect(c.market).toHaveLength(1);
    // One offer bought: it leaves the deck, the other two go back
    c.offers.splice(0, 1);
    renewOffers(c, createRng(10));
    expect([...c.offers, ...c.market]).toHaveLength(3);
    c.offers = [];
    c.market = ["x"];
    renewOffers(c, createRng(1));
    expect(c.offers).toEqual(["x"]);
    c.offers = [];
    renewOffers(c, createRng(1));
    expect(c.offers).toEqual([]);
  });
});

describe("deck settings (DDR-004 §3, §5)", () => {
  it("defaults: market counts by cost 3 / 2 / 1; equip cards 0 (DDR-007 §3); one consumable copy is enough", () => {
    for (const [id, n] of Object.entries(marketDeck)) {
      const cost = CARDS[id]!.cost;
      const expected = CARDS[id]!.equip ? 0 : CARDS[id]!.category === "consumable" ? 1 : cost <= 3 ? 3 : cost <= 5 ? 2 : 1;
      expect(n, id).toBe(expected);
    }
  });

  it("validates card ids and counts", () => {
    expect(deckCountsErrors({ supply: 3 }, "startingDeck")).toEqual([]);
    expect(deckCountsErrors({ nope: 1, supply: 21, trade: 1.5, __proto__x: 1 }, "d")).toHaveLength(4);
    expect(deckCountsErrors([], "d")).toHaveLength(1);
  });

  it("imports pasted JSON, ignoring unknown cards with a warning", () => {
    const r = parseDeckImport('{"startingDeck":{"supply":8,"laser":2},"marketDeck":{"courier":30,"raider":-1}}');
    expect(r.startingDeck).toEqual({ supply: 8 });
    expect(r.marketDeck).toEqual({ courier: 20, raider: 0 });
    expect(r.warnings).toEqual(["startingDeck: unknown card 'laser' ignored"]);
    expect(parseDeckImport("{").error).toBeDefined();
    expect(parseDeckImport("{}").error).toBeDefined();
  });

  it("uses the room's decks for new players", () => {
    const c = newPlayerCards(createRng(1), 5, { strike: 6 }, { courier: 2, raider: 0 });
    expect([...c.hand, ...c.draw].every((x) => x === "strike")).toBe(true);
    expect(c.offers).toEqual(["courier", "courier"]);
    expect(c.market).toEqual([]);
  });
});
