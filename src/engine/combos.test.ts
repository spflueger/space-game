import { describe, it, expect } from "vitest";
import { comboBonuses, comboColours, comboKeywords, comboText, type ComboPlay } from "./combos.js";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** Colour combos (DDR-007 §4). */
describe("colour combos (DDR-007 §4)", () => {
  it("has a default combo per colour; target keywords only with the card's own target", () => {
    expect(comboText("strikeStar")).toBe("Combo: +1 Assault");
    expect(comboText("supplyStar")).toBe("Combo: +1 Produce");
    expect(comboText("tradeStar")).toBe("Combo: +1 Credits");
    expect(comboText("surveyDroneStar")).toBe("Combo: +1 Draw");
    // The plain versions have no combo (DDR-009 §2)
    expect(comboText("strike")).toBe("");
    expect(comboKeywords("trade")).toEqual([]);
    // Military without Assault, industry without Produce: no combo
    expect(comboKeywords("laserTower")).toEqual([]);
    expect(comboKeywords("autoFactory")).toEqual([]);
  });

  it("triggers for 2+ plays of one colour, once per card, with the card's targets", () => {
    const plays: ComboPlay[] = [
      { cardId: "strikeStar", targets: { assault: "e" } },
      { cardId: "supplyStar", targets: { produce: "a" } },
      { cardId: "raiderStar", targets: { assault: "f" } },
    ];
    expect(comboColours(plays)).toEqual(["military"]);
    expect(comboBonuses(plays).map((b) => [b.index, b.handler.id, b.amount, b.target])).toEqual([
      [0, "assault", 1, "e"],
      [2, "assault", 1, "f"],
    ]);
    expect(comboBonuses([{ cardId: "strikeStar", targets: { assault: "e" } }])).toEqual([]);
    // A plain card counts toward the 2 cards, but only the ★ card adds its combo (owner decision Q15)
    const mixed: ComboPlay[] = [
      { cardId: "strike", targets: { assault: "e" } },
      { cardId: "raiderStar", targets: { assault: "f" } },
    ];
    expect(comboBonuses(mixed).map((b) => [b.index, b.handler.id])).toEqual([[1, "assault"]]);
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
      "player-1": cards(["supplyStar", "supplyStar", "tradeStar", "courierStar", "surveyDrone"]),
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

  it("books the combo Credits at validation, so they pay for this round's buys", () => {
    const buy: Order = { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: "industrialHub" };
    // Trade 1 + Courier 2 + combo 2 = 5 ≥ 4
    expect(validateOrders(state(), "player-1", [play("tradeStar"), play("courierStar"), buy], config).rejectedOrders).toEqual([]);
    // Without the combo 3 < 4
    expect(validateOrders(state(), "player-1", [play("courierStar"), buy], config).rejectedOrders).toHaveLength(1);
  });

  it("applies every combo in the round and logs CARD_COMBO for the owner only", () => {
    const r = resolveTurn(
      state(),
      {
        "player-1": [play("supplyStar", { produce: "a" }), play("supplyStar", { produce: "a" }), play("tradeStar"), play("courierStar")],
      },
      config
    );
    // 1 + 1 Produce, +1 each from the combo, + 1 passive
    expect(r.nextState.planets.a!.forces).toBe(10 + 2 + 2 + 1);
    expect(r.nextState.cards!["player-1"]!.bank).toBe(1 + 2 + 2);
    const combos = r.events.filter((e) => e.type === "CARD_COMBO");
    expect(combos.map((e) => e.data!.colour)).toEqual(["industry", "commerce"]);
    expect(combos[0]!.description).toBe("P1's Industry combo: +2 Produce (Supply ★, Supply ★)");
    expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "CARD_COMBO")).toBe(false);
    expect(filterEventsForPlayer(r.events, "player-1").filter((e) => e.type === "CARD_COMBO")).toHaveLength(2);
  });

  it("does nothing for a single card of a colour", () => {
    const r = resolveTurn(state(), { "player-1": [play("supplyStar", { produce: "a" }), play("tradeStar")] }, config);
    expect(r.events.some((e) => e.type === "CARD_COMBO")).toBe(false);
    expect(r.nextState.planets.a!.forces).toBe(10 + 1 + 1);
  });
});
