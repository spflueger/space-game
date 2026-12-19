import { describe, it, expect } from "vitest";
import { allyBonuses, allyKeywords, allyText, type AllyPlay } from "./ally.js";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** Ally effects (DDR-010 §5): no colour defaults, only cards with an `ally` field. */
describe("ally effects (DDR-010 §5)", () => {
  it("only cards with an Ally bonus have one; no colour defaults", () => {
    expect(allyText("courier")).toBe("Ally: +1 Credits");
    expect(allyText("raider")).toBe("Ally: +1 Assault");
    expect(allyText("trade")).toBe("Ally: +1 Credits with a non-Trade Commerce card");
    for (const id of ["strike", "supply", "megaForge", "surveyDrone", "laserTower"]) {
      expect(allyText(id)).toBe("");
      expect(allyKeywords(id)).toEqual([]);
    }
  });

  it("triggers once with the card's own targets when another card of the colour is played", () => {
    const plays: AllyPlay[] = [
      { cardId: "strike", targets: { assault: "e" } },
      { cardId: "supply", targets: { produce: "a" } },
      { cardId: "raider", targets: { assault: "f" } },
    ];
    // Strike is the partner but has no Ally: only the Raider's bonus, on its own target
    expect(allyBonuses(plays).map((b) => [b.index, b.handler.id, b.amount, b.target])).toEqual([[2, "assault", 1, "f"]]);
    // Two Raiders: each one's bonus once
    expect(
      allyBonuses([
        { cardId: "raider", targets: { assault: "e" } },
        { cardId: "raider", targets: { assault: "f" } },
        { cardId: "strike", targets: { assault: "g" } },
      ]).map((b) => [b.index, b.target])
    ).toEqual([
      [0, "e"],
      [1, "f"],
    ]);
  });

  it("does not trigger without a partner card of the colour", () => {
    expect(allyBonuses([{ cardId: "raider", targets: { assault: "e" } }])).toEqual([]);
    expect(allyBonuses([{ cardId: "raider", targets: { assault: "e" } }, { cardId: "supply", targets: { produce: "a" } }])).toEqual([]);
    expect(allyBonuses([{ cardId: "courier" }, { cardId: "megaForge", targets: { produce: "a" } }])).toEqual([]);
  });

  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    cardMode: "commandDeck",
    combatModel: "risk",
    exchangesPerRound: 0,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
    crossingFleets: "pass",
    // Enough actions for every card play of a test (DDR-010 §2)
    actionBudgetMode: "fixed",
    fixedActions: 10,
    // No capitals in this fixture: every own planet produces (DDR-009 §5 network off)
    capitalProductionRadius: -1,
    sectorBonus: false,
  } as GameConfig;
  const cards = (hand: string[], extra: Partial<PlayerCards> = {}): PlayerCards => ({
    draw: Array<string>(10).fill("supply"),
    hand,
    discard: [],
    bank: 0,
    offers: ["industrialHub"],
    market: [],
    extraDraw: 0,
    ...extra,
  });
  const state = (): GameState => ({
    round: 2,
    turn: 2,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-2", forces: 3, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "e", distance: 1 },
      { from: "e", to: "a", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: {
      "player-1": cards(["supply", "supply", "trade", "courier", "surveyDrone"]),
      "player-2": cards(["trade", "supply", "supply", "supply", "supply"]),
    },
  });
  const play = (cardId: string, targets: Record<string, string> = {}): Order => ({
    type: "PLAY_CARD",
    playerId: "player-1",
    planetId: Object.values(targets)[0] ?? "",
    cardId,
    targets,
  });

  it("books the Ally Credits at validation, so they pay for this round's buys", () => {
    const s = state();
    s.cards!["player-1"]!.offers = ["exchange"]; // costs 6
    const buy: Order = { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: "exchange" };
    // Trade 1 + its Ally 1 + Courier 3 + its Ally 1 = 6
    expect(validateOrders(s, "player-1", [play("trade"), play("courier"), buy], config).rejectedOrders).toEqual([]);
    // Bank 2 + Courier 3 without a partner card: 5 < 6
    s.cards!["player-1"]!.bank = 2;
    expect(validateOrders(s, "player-1", [play("courier"), buy], config).rejectedOrders).toHaveLength(1);
  });

  it("applies the Ally bonus once in the round and logs CARD_ALLY for the owner only", () => {
    const r = resolveTurn(
      state(),
      { "player-1": [play("supply", { produce: "a" }), play("supply", { produce: "a" }), play("trade"), play("courier")] },
      config
    );
    // 2 + 2 Produce and no colour default for the Supplies, + 1 passive
    expect(r.nextState.planets.a!.forces).toBe(10 + 4 + 1);
    // Trade 1 + its Ally 1 + Courier 3 + its Ally 1
    expect(r.nextState.cards!["player-1"]!.bank).toBe(1 + 1 + 3 + 1);
    const allies = r.events.filter((e) => e.type === "CARD_ALLY");
    expect(allies.map((e) => e.data!.colour)).toEqual(["commerce"]);
    expect(allies[0]!.description).toBe("P1's Commerce Ally: +2 Credits (Trade, Courier)");
    expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "CARD_ALLY")).toBe(false);
    expect(filterEventsForPlayer(r.events, "player-1").filter((e) => e.type === "CARD_ALLY")).toHaveLength(1);
  });

  it("Trade's Ally needs another Commerce card that is not a Trade (owner 2026-12-19)", () => {
    expect(allyBonuses([{ cardId: "trade" }, { cardId: "trade" }, { cardId: "trade" }])).toEqual([]);
    const bonuses = allyBonuses([{ cardId: "trade" }, { cardId: "trade" }, { cardId: "salvageYard" }]);
    expect(bonuses.map((b) => [b.cardId, b.handler.id, b.amount])).toEqual([
      ["trade", "credits", 1],
      ["trade", "credits", 1],
    ]);
    // Three Trades alone make 3 Credits, not 6
    const s = state();
    s.cards!["player-1"]!.hand = ["trade", "trade", "trade"];
    const r = resolveTurn(s, { "player-1": [play("trade"), play("trade"), play("trade")] }, config);
    expect(r.nextState.cards!["player-1"]!.bank).toBe(3);
    expect(r.events.some((e) => e.type === "CARD_ALLY")).toBe(false);
  });

  it("does nothing without a partner card of the colour", () => {
    const r = resolveTurn(state(), { "player-1": [play("supply", { produce: "a" }), play("courier")] }, config);
    expect(r.events.some((e) => e.type === "CARD_ALLY")).toBe(false);
    expect(r.nextState.cards!["player-1"]!.bank).toBe(3);
  });
});
