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
  it("has a 20-card starting deck of 10 Supply, 6 Trade, 4 Strike, half of them ★, and a market", () => {
    expect(STARTING_DECK).toHaveLength(20);
    expect(STARTING_DECK.filter((c) => c === "supply")).toHaveLength(5);
    expect(STARTING_DECK.filter((c) => c === "supplyStar")).toHaveLength(5);
    expect(STARTING_DECK.filter((c) => c === "trade")).toHaveLength(3);
    expect(STARTING_DECK.filter((c) => c === "tradeStar")).toHaveLength(3);
    expect(STARTING_DECK.filter((c) => c === "strike")).toHaveLength(2);
    expect(STARTING_DECK.filter((c) => c === "strikeStar")).toHaveLength(2);
    // 12 market cards, 10 of them also as ★ (Dreadnought and Mega Forge have 1 copy), and Blockade
    expect(MARKET_POOL).toHaveLength(12 + 10 + 1);
    for (const id of [...STARTING_DECK, ...MARKET_POOL]) expect(cardDef(id)?.id).toBe(id);
    for (const id of MARKET_POOL) expect(CARDS[id]!.cost).toBeGreaterThanOrEqual(2);
  });

  it("uses only keywords that have a handler, and count tables for both decks", () => {
    for (const def of Object.values(CARDS)) {
      for (const key of Object.keys(def.effects)) expect(keywordHandler(key), `${def.id}.${key}`).toBeDefined();
    }
    expect(KEYWORDS.map((k) => k.id)).toEqual(["produce", "assault", "blockade", "credits", "draw", "scrap", "decoder", "equip"]);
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
    expect(c.draw).toHaveLength(15);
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
  it("defaults: market counts by cost 3 / 2 / 1 split plain / ★; equip cards 0 (DDR-007 §3, DDR-009 §2)", () => {
    for (const [id, n] of Object.entries(marketDeck)) {
      const def = CARDS[id]!;
      if (id === "blockade" || id === "decoder") {
        // Blockade 2 (DDR-009 §3); the Decoder only in the Deep Space preset (DDR-010 §5)
        expect(n).toBe(id === "blockade" ? 2 : 0);
        continue;
      }
      const base = CARDS[def.baseId ?? id]!;
      const total = base.equip ? 0 : base.cost <= 3 ? 3 : base.cost <= 5 ? 2 : 1;
      expect(n, id).toBe(def.baseId ? Math.floor(total / 2) : Math.ceil(total / 2));
      if (def.baseId) expect(def.cost, id).toBe(base.cost + 1);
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
