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
  it("has the 12-card starting deck of DDR-010 §8 and a 27-card market (DDR-011 Blockade, DDR-010 §10)", () => {
    expect(STARTING_DECK).toHaveLength(12);
    const count = (id: string) => STARTING_DECK.filter((c) => c === id).length;
    expect({ supply: count("supply"), trade: count("trade"), strike: count("strike") }).toEqual({ supply: 4, trade: 4, strike: 4 });
    expect(MARKET_POOL).toHaveLength(27);
    for (const id of [...STARTING_DECK, ...MARKET_POOL]) expect(cardDef(id)?.id).toBe(id);
    for (const id of MARKET_POOL) expect(CARDS[id]!.cost).toBeGreaterThanOrEqual(1);
    // Alternatives only where the primary effect often has no target (DDR-010 §5)
    expect(Object.values(CARDS).filter((c) => c.secondary).map((c) => c.id).sort()).toEqual(["productionBeacon", "reconDrone"]);
    for (const id of ["recycle", "recon", "stealth", "fortify", "recycler", "foundry", "industrialHub", "bombardFrigate", "battleCruiser"]) {
      expect(cardDef(id), id).toBeUndefined();
    }
  });

  it("prints the DDR-010 §8 values", () => {
    const row = (id: string) => {
      const c = CARDS[id]!;
      return [c.colour, c.cost, c.actions ?? 1, c.effects, c.ally ?? null];
    };
    expect(row("supply")).toEqual(["industry", 0, 1, { produce: 2 }, null]);
    expect(row("trade")).toEqual(["commerce", 0, 0, { credits: 1 }, { credits: 1 }]);
    expect(CARDS.trade!.allyOtherCards).toBe(true);
    expect(row("strike")).toEqual(["military", 0, 1, { assault: 1 }, null]);
    expect(row("courier")).toEqual(["commerce", 3, 0, { credits: 3 }, { credits: 1 }]);
    expect(row("logisticsHub")).toEqual(["commerce", 3, 1, { gainActions: 2, draw: 1 }, null]);
    expect(row("commandCenter")).toEqual(["commerce", 5, 1, { gainActions: 2, draw: 2, credits: 1 }, null]);
    expect(row("salvageYard")).toEqual(["commerce", 2, 1, { scrap: 1, credits: 1 }, null]);
    expect(row("surveyDrone")).toEqual(["intel", 4, 0, { draw: 2 }, null]);
    // The economy ladder and the top tier (DDR-010 §10, owner 2026-12-19)
    expect(row("taxOffice")).toEqual(["commerce", 4, 1, { tax: 2 }, null]);
    expect(row("exchange")).toEqual(["commerce", 6, 0, { credits: 4 }, { credits: 1 }]);
    expect(CARDS.exchange!.allyEach).toBe(true);
    expect(row("vault")).toEqual(["commerce", 3, 0, { vault: 3 }, null]);
    expect(row("sabotage")).toEqual(["intel", 4, 1, { sabotage: 1 }, null]);
    expect(row("titan")).toEqual(["military", 9, 1, { assault: 7 }, null]);
    expect(row("reconDrone")).toEqual(["intel", 2, 0, { reveal: 1 }, null]);
    expect(CARDS.reconDrone!.secondary).toEqual({ stealth: 1 });
    expect(row("assemblyLine")).toEqual(["industry", 3, 1, { produce: 3 }, null]);
    // Balance pass 2026-12-19: Produce 5 without Ally at 7 Credits
    expect(row("megaForge")).toEqual(["industry", 7, 1, { produce: 5 }, null]);
    expect(row("raider")).toEqual(["military", 3, 1, { assault: 1, credits: 1 }, { assault: 1 }]);
    expect(row("strikeWing")).toEqual(["military", 4, 1, { assault: 3 }, null]);
    expect(row("dreadnought")).toEqual(["military", 7, 1, { assault: 5 }, null]);
    expect(row("mercenaryContract")).toEqual(["commerce", 3, 1, { hire: 3 }, null]);
    expect(row("scoutProbe")).toEqual(["intel", 1, 0, { reveal: 1 }, null]);
    expect(CARDS.mercenaryContract!.category).toBe("consumable");
    expect(CARDS.scoutProbe!.category).toBe("consumable");
    const equip = (id: string) => [CARDS[id]!.colour, CARDS[id]!.cost, CARDS[id]!.equip];
    // No round limit since 2026-12-19: Autofactory, Mining Station and Long-range Scanner stay until the planet is lost
    expect(equip("autoFactory")).toEqual(["industry", 5, { effect: "autoFactory", destroy: "planetLost" }]);
    expect(equip("shipyard")).toEqual(["industry", 5, { effect: "shipyard", destroy: "attacked", rounds: 4 }]);
    expect(equip("shieldGenerator")).toEqual(["military", 4, { effect: "shield", destroy: "lives", lives: 3, rounds: 4 }]);
    expect(equip("laserTower")).toEqual(["military", 5, { effect: "laserTower", destroy: "lives", lives: 4, rounds: 4 }]);
    expect(equip("miningStation")).toEqual(["commerce", 5, { effect: "mine", destroy: "planetLost" }]);
    expect(equip("longRangeScanner")).toEqual(["intel", 4, { effect: "scanner", destroy: "planetLost" }]);
    expect(equip("planetaryFortress")).toEqual(["military", 8, { effect: "laserTower", destroy: "lives", lives: 6, rounds: 5 }]);
  });

  it("uses only keywords that have a handler, and count tables for both decks", () => {
    for (const def of Object.values(CARDS)) {
      for (const key of Object.keys({ ...def.effects, ...(def.secondary ?? {}) })) {
        expect(keywordHandler(key), `${def.id}.${key}`).toBeDefined();
      }
    }
    expect(KEYWORDS.map((k) => k.id)).toEqual([
      "gainActions",
      "pay",
      "produce",
      "hire",
      "assault",
      "blockade",
      "credits",
      "tax",
      "vault",
      "draw",
      "scrap",
      "reveal",
      "scout",
      "stealth",
      "decoder",
      "sabotage",
      "equip",
      "beacon",
      "outpost",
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

describe("deck mechanics (DDR-004 §3)", () => {
  it("shuffles deterministically with the seeded rng", () => {
    expect(shuffle(STARTING_DECK, createRng(7))).toEqual(shuffle(STARTING_DECK, createRng(7)));
    expect([...shuffle(STARTING_DECK, createRng(7))].sort()).toEqual([...STARTING_DECK].sort());
  });

  it("deals a first hand of the hand size and three offers", () => {
    const c = newPlayerCards(createRng(3), 5);
    expect(c.hand).toHaveLength(5);
    expect(c.draw).toHaveLength(7);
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
  it("defaults: market counts by cost 3 / 2 / 1, one copy of each consumable (DDR-010 §8)", () => {
    for (const [id, n] of Object.entries(marketDeck)) {
      const cost = CARDS[id]!.cost;
      // Fewer of the weak cheap cards (balance pass 2026-12-19): Blockade 1, Recon Drone 2; the
      // Decoder only in the Deep Space preset (DDR-012 §5)
      const fixed: Record<string, number> = { blockade: 1, reconDrone: 2, decoder: 0 };
      const expected = fixed[id] ?? (CARDS[id]!.category === "consumable" ? 1 : cost <= 3 ? 3 : cost <= 5 ? 2 : 1);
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
