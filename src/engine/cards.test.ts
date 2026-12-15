import { describe, it, expect } from "vitest";
import {
  CARDS,
  MARKET_POOL,
  STARTING_DECK,
  cardDef,
  drawOffers,
  effectText,
  handSize,
  newPlayerCards,
  refillHand,
  shuffle,
} from "./cards.js";
import { createRng } from "../utils/prng.js";
import type { PlayerCards } from "../types.js";

describe("Command Deck card data (DDR-004)", () => {
  it("has a 20-card starting deck of 10 Supply, 6 Trade, 4 Strike and a 12-card market", () => {
    expect(STARTING_DECK).toHaveLength(20);
    expect(STARTING_DECK.filter((c) => c === "supply")).toHaveLength(10);
    expect(STARTING_DECK.filter((c) => c === "trade")).toHaveLength(6);
    expect(STARTING_DECK.filter((c) => c === "strike")).toHaveLength(4);
    expect(MARKET_POOL).toHaveLength(12);
    for (const id of [...STARTING_DECK, ...MARKET_POOL]) expect(cardDef(id)?.id).toBe(id);
    for (const id of MARKET_POOL) expect(CARDS[id]!.cost).toBeGreaterThanOrEqual(2);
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
    const c: PlayerCards = { draw: ["a", "b", "c"], hand: ["k", "k"], discard: [], bank: 0, offers: [], extraDraw: 0 };
    refillHand(c, 4, createRng(1));
    expect(c.hand).toEqual(["k", "k", "a", "b"]);
    expect(c.draw).toEqual(["c"]);
  });

  it("reshuffles the discard pile when the draw pile runs out, and stops when both are empty", () => {
    const c: PlayerCards = { draw: ["a"], hand: [], discard: ["x", "y"], bank: 0, offers: [], extraDraw: 0 };
    refillHand(c, 5, createRng(1));
    expect(c.hand[0]).toBe("a");
    expect([...c.hand].sort()).toEqual(["a", "x", "y"]);
    expect(c.discard).toEqual([]);
    expect(c.draw).toEqual([]);
  });

  it("draws offers only from the market pool", () => {
    const offers = drawOffers(createRng(9), 50);
    expect(offers).toHaveLength(50);
    for (const id of offers) expect(MARKET_POOL).toContain(id);
  });
});
