import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { rerollMarket } from "./market.js";
import { filterEventsForPlayer } from "./log.js";
import { getPlayerView } from "./view.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, validateConfig, type GameConfig } from "../config.js";
import { DEFAULT_MARKET_DECK } from "./cards.js";
import { createTradeRow, tieOrder, tradeDeckCards, tradeRowConsumables } from "./tradeRow.js";
import { createRng } from "../utils/prng.js";
import type { BuyCardOrder, GameState, PlayerCards } from "../types.js";

/** Trade row with blind bids (DDR-010 §7). */
describe("trade row (DDR-010 §7)", () => {
  const config = {
    ...DEFAULT_CONFIG,
    cardMode: "commandDeck",
    marketMode: "tradeRow",
    tradeRowSize: 3,
    actionBudgetMode: "fixed",
    fixedActions: 10,
    capitalProductionRadius: -1,
    sectorBonus: false,
    autoGenerate: "off",
  } as GameConfig;

  const cards = (bank: number): PlayerCards => ({
    draw: Array<string>(10).fill("supply"),
    hand: [],
    discard: [],
    bank,
    offers: [],
    market: [],
    extraDraw: 0,
  });

  /** player-1 owns a, player-2 owns b and c, player-3 owns d and e */
  const state = (round = 1): GameState => ({
    round,
    turn: round,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 5, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-2", forces: 5, productionRate: 1 },
      d: { id: "d", name: "D", ownerId: "player-3", forces: 5, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-3", forces: 5, productionRate: 1 },
    },
    routes: [],
    players: {
      "player-1": { id: "player-1", name: "Alice", isAlive: true },
      "player-2": { id: "player-2", name: "Bob", isAlive: true },
      "player-3": { id: "player-3", name: "Cleo", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: { "player-1": cards(10), "player-2": cards(10), "player-3": cards(10) },
    tradeRow: { row: ["courier", "dreadnought", "raider"], deck: ["strikeWing", "megaForge"] },
  });
  const bid = (playerId: string, slot: number, cardId: string, amount?: number): BuyCardOrder => ({
    type: "BUY_CARD",
    playerId,
    planetId: "",
    cardId,
    slot,
    ...(amount !== undefined ? { bid: amount } : {}),
  });

  it("builds the trade deck from the market counts × players, without consumables", () => {
    const deck = tradeDeckCards({ courier: 3, dreadnought: 1, mercenaryContract: 1, nope: 2 }, 2);
    expect(deck).toEqual(["courier", "courier", "courier", "courier", "courier", "courier", "dreadnought", "dreadnought"]);
    expect(tradeRowConsumables(DEFAULT_MARKET_DECK)).toEqual(["mercenaryContract", "scoutProbe"]);
    const r = createTradeRow({ courier: 3, dreadnought: 1 }, 2, 5, createRng(4));
    expect(r.row).toHaveLength(5);
    expect([...r.row, ...r.deck].sort()).toEqual([...deck.filter((c) => c !== "mercenaryContract")].sort());
    expect(createTradeRow({ courier: 3, dreadnought: 1 }, 2, 5, createRng(4))).toEqual(r);
  });

  it("deals the row at the game start and no personal market; rerolls are refused", () => {
    const st = createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], marketMode: "tradeRow", seed: 4 } as GameConfig);
    expect(st.tradeRow!.row).toHaveLength(5);
    expect(st.tradeRow!.row.length + st.tradeRow!.deck.length).toBe(tradeDeckCards(DEFAULT_MARKET_DECK, 2).length);
    for (const c of Object.values(st.cards!)) {
      expect(c.offers).toEqual([]);
      expect(c.market).toEqual([]);
    }
    expect(createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 4 } as GameConfig).tradeRow).toBeUndefined();
    const r = rerollMarket(st, "player-1", { ...config, seed: 4 });
    expect(r.ok).toBe(false);
  });

  it("validates bids: the row slot, at least the cost, one bid per slot, all within the Credits", () => {
    const s = state();
    s.cards!["player-1"]!.bank = 12;
    const v = validateOrders(
      s,
      "player-1",
      [
        bid("player-1", 0, "courier", 2), // under the cost of 3
        bid("player-1", 0, "raider"), // wrong slot
        bid("player-1", 1, "dreadnought", 9),
        bid("player-1", 1, "dreadnought", 10), // second bid on the slot
        bid("player-1", 2, "raider"), // 3 more: 12
        { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: "scoutProbe" }, // 1 more: over
        { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: "megaForge" }, // not a consumable
      ],
      config
    );
    expect(v.acceptedOrders.map((o) => (o as BuyCardOrder).cardId)).toEqual(["dreadnought", "raider"]);
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual([
      "A bid on Courier must be at least 3",
      "Raider is not in trade row slot 0",
      "You already bid on Dreadnought",
      "Scout Probe: 1 Credits, only 0 left",
      "Mega Forge is not in the trade row: bid on a row slot",
    ]);
    // Credits of this round's plays count
    s.cards!["player-1"]!.bank = 2;
    s.cards!["player-1"]!.hand = ["trade"];
    const withTrade = validateOrders(s, "player-1", [{ type: "PLAY_CARD", playerId: "player-1", planetId: "", cardId: "trade", targets: {} }, bid("player-1", 0, "courier")], config);
    expect(withTrade.rejectedOrders).toEqual([]);
  });

  it("contested bid: the highest wins and pays its bid, the others pay nothing; the log is public", () => {
    const r = resolveTurn(state(), { "player-1": [bid("player-1", 1, "dreadnought", 9)], "player-2": [bid("player-2", 1, "dreadnought", 7)] }, config, 5);
    const c1 = r.nextState.cards!["player-1"]!;
    const c2 = r.nextState.cards!["player-2"]!;
    expect(c1.bank).toBe(1);
    expect(c2.bank).toBe(10);
    expect(c1.discard).toContain("dreadnought");
    expect(c2.discard).not.toContain("dreadnought");
    const won = r.events.find((e) => e.type === "CARD_BOUGHT")!;
    expect(won.description).toBe("Alice won Dreadnought for 9, Bob bid 7");
    expect(won.data).toMatchObject({ cardId: "dreadnought", cost: 9, slot: 1 });
    // Cleo bid nothing and still sees it
    expect(filterEventsForPlayer(r.events, "player-3").some((e) => e.type === "CARD_BOUGHT")).toBe(true);
  });

  it("ties: fewer owned planets first, then a seat order that rotates each round", () => {
    // Alice owns 1 planet, Bob 2: Alice wins the tie
    const r = resolveTurn(state(), { "player-1": [bid("player-1", 0, "courier", 4)], "player-2": [bid("player-2", 0, "courier", 4)] }, config, 5);
    expect(r.events.find((e) => e.type === "CARD_BOUGHT")!.description).toBe("Alice won Courier for 4, Bob bid 4");
    // Bob and Cleo own 2 each: round 1 starts the rotation with player-1, so Bob (seat 2) is before Cleo
    const tie = (round: number) =>
      resolveTurn(state(round), { "player-2": [bid("player-2", 0, "courier")], "player-3": [bid("player-3", 0, "courier")] }, config, 5).events.find(
        (e) => e.type === "CARD_BOUGHT"
      )!.playerId;
    expect(tie(1)).toBe("player-2");
    expect(tie(2)).toBe("player-2");
    // Round 3 starts with player-3
    expect(tie(3)).toBe("player-3");
    expect(tieOrder(["player-1", "player-2", "player-3"], 2, () => 1)).toEqual(["player-2", "player-3", "player-1"]);
  });

  it("refills: bought cards leave, the oldest unbought card goes under the deck, new cards join at the end", () => {
    // Raider (slot 2) is bought; Courier is the oldest unbought card
    const r = resolveTurn(state(), { "player-1": [bid("player-1", 2, "raider")] }, config, 5);
    expect(r.nextState.tradeRow).toEqual({ row: ["dreadnought", "strikeWing", "megaForge"], deck: ["courier"] });
    // Nothing bought: still the oldest card rotates out
    const quiet = resolveTurn(state(), {}, config, 5);
    expect(quiet.nextState.tradeRow).toEqual({ row: ["dreadnought", "raider", "strikeWing"], deck: ["megaForge", "courier"] });
    // No personal offers are dealt in this mode
    expect(quiet.nextState.cards!["player-1"]!.offers).toEqual([]);
  });

  it("sells the consumables at their price, unlimited, next to the row", () => {
    const buy = (playerId: string): BuyCardOrder => ({ type: "BUY_CARD", playerId, planetId: "", cardId: "mercenaryContract" });
    const r = resolveTurn(state(), { "player-1": [buy("player-1"), buy("player-1")], "player-2": [buy("player-2")] }, config, 5);
    expect(r.nextState.cards!["player-1"]!.bank).toBe(4);
    expect(r.nextState.cards!["player-1"]!.discard.filter((c) => c === "mercenaryContract")).toHaveLength(2);
    expect(r.nextState.cards!["player-2"]!.bank).toBe(7);
    // A fixed-price buy is the buyer's own business
    expect(filterEventsForPlayer(r.events, "player-3").some((e) => e.type === "CARD_BOUGHT")).toBe(false);
  });

  it("shows the row to everyone, never the deck order or bids; absent in the personal market", () => {
    const s = state();
    const v1 = getPlayerView(s, "player-1", config);
    const v2 = getPlayerView(s, "player-2", config);
    expect(v1.tradeRow).toEqual({ row: ["courier", "dreadnought", "raider"], deckCount: 2, consumables: ["mercenaryContract", "scoutProbe"] });
    expect(v2.tradeRow).toEqual(v1.tradeRow);
    // Only the lines of bids already settled are public: nothing of the deck or pending bids is in the view
    expect(JSON.stringify(v1)).not.toMatch(/megaForge|strikeWing/);
    expect(JSON.stringify(v1)).not.toMatch(/"bid"/);
    expect(getPlayerView(s, "player-1", { ...config, marketMode: "personal" }).tradeRow).toBeUndefined();
    expect(getPlayerView({ ...s, tradeRow: undefined }, "player-1", config).tradeRow).toBeUndefined();
    // The view is a copy: changing it leaves the game state alone
    v1.tradeRow!.row.push("x");
    expect(s.tradeRow!.row).toHaveLength(3);
  });

  it("is deterministic and leaves the input state alone", () => {
    const s = state();
    const before = JSON.stringify(s);
    const orders = { "player-1": [bid("player-1", 1, "dreadnought", 8)], "player-3": [bid("player-3", 1, "dreadnought", 8)] };
    const a = resolveTurn(s, orders, config, 5);
    expect(JSON.stringify(s)).toBe(before);
    expect(resolveTurn(structuredClone(s), { "player-3": orders["player-3"], "player-1": orders["player-1"] }, config, 5)).toEqual(a);
  });

  it("validates the settings", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, marketMode: "auction" as never }).map((e) => e.field)).toEqual(["marketMode"]);
    expect(validateConfig({ ...DEFAULT_CONFIG, tradeRowSize: 0 }).map((e) => e.field)).toEqual(["tradeRowSize"]);
    expect(validateConfig({ ...DEFAULT_CONFIG, marketMode: "tradeRow", tradeRowSize: 10 })).toEqual([]);
  });
});
