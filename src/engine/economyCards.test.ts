import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { allyBonuses, allyText } from "./ally.js";
import { cardText, playCredits } from "./cards.js";
import { filterEventsForPlayer } from "./log.js";
import { getPlayerView } from "./view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import { botOrders } from "../bot/greedy-bot.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** The economy ladder and Sabotage of DDR-010 §10 (owner 2026-12-19). */
const config = {
  ...DEFAULT_CONFIG,
  cardMode: "commandDeck",
  actionBudgetMode: "deck",
  combatModel: "risk",
  conquestProductionDelayRounds: 0,
  maxGeneratePerPlanet: 0,
  autoGenerate: "off",
  crossingFleets: "pass",
  capitalProductionRadius: -1,
} as GameConfig;
const expire = { ...config, creditsExpire: true } as GameConfig;

const P1 = "player-1";
const P2 = "player-2";

const cards = (hand: string[], extra: Partial<PlayerCards> = {}): PlayerCards => ({
  draw: Array<string>(10).fill("supply"),
  hand,
  discard: [],
  bank: 0,
  offers: ["courier", "strikeWing", "dreadnought"],
  market: [],
  extraDraw: 0,
  ...extra,
});

/** P1 owns a, b, c, d (4 planets), P2 owns e. */
function state(hand1: string[], hand2: string[] = ["supply"]): GameState {
  const planet = (id: string, ownerId: string, forces: number) => ({ id, name: id.toUpperCase(), ownerId, forces, productionRate: 1 });
  return {
    round: 3,
    turn: 3,
    planets: { a: planet("a", P1, 10), b: planet("b", P1, 2), c: planet("c", P1, 2), d: planet("d", P1, 2), e: planet("e", P2, 3) },
    routes: [
      { from: "a", to: "e", distance: 1 },
      { from: "e", to: "a", distance: 1 },
    ],
    players: { [P1]: { id: P1, name: "P1", isAlive: true }, [P2]: { id: P2, name: "P2", isAlive: true } },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: { [P1]: cards(hand1), [P2]: cards(hand2) },
  };
}

const play = (cardId: string, targets: Record<string, string> = {}, playerId = P1): Order => ({
  type: "PLAY_CARD",
  playerId,
  planetId: Object.values(targets)[0] ?? "",
  cardId,
  targets,
});
const buy = (cardId: string): Order => ({ type: "BUY_CARD", playerId: P1, planetId: "", cardId });

describe("economy cards (DDR-010 §10)", () => {
  it("Tax Office: +1 Credit per 2 owned planets, usable for this round's buys", () => {
    expect(playCredits({ tax: 2 }, 4)).toBe(2);
    expect(playCredits({ tax: 2 }, 5)).toBe(2);
    expect(playCredits({ tax: 2 }, 1)).toBe(0);
    expect(cardText("taxOffice")).toBe("+1 Credits per 2 planets");
    const s = state(["taxOffice", "trade"]);
    s.cards![P1]!.bank = 0;
    // 4 planets: +2, Trade +2 = 4, enough for Strike Wing (4) but not before the Tax
    const orders = [play("taxOffice"), play("trade"), buy("strikeWing")];
    expect(validateOrders(s, P1, orders, config).rejectedOrders).toEqual([]);
    const { nextState } = resolveTurn(s, { [P1]: orders }, config, 5);
    expect(nextState.cards![P1]!.discard).toContain("strikeWing");
    expect(nextState.cards![P1]!.bank).toBe(0);
    // The client counts the Tax with the owned planets of its view
    expect(getPlayerView(s, P1, config).cards!.ownedPlanets).toBe(4);
  });

  it("Exchange: +4 Credits and +1 per other Commerce card played this round", () => {
    expect(allyText("exchange")).toBe("Ally: +1 Credits per other Commerce card");
    expect(allyBonuses([{ cardId: "exchange" }])).toHaveLength(0);
    // Exchange: 2 (one per Trade); each Trade: 1 (the Exchange is another Commerce card)
    expect(allyBonuses([{ cardId: "exchange" }, { cardId: "trade" }, { cardId: "trade" }])).toHaveLength(4);
    const s = state(["exchange", "trade", "trade"]);
    const { nextState } = resolveTurn(s, { [P1]: [play("exchange"), play("trade"), play("trade")] }, config, 5);
    // 4 + 1 + 1, + 2 Exchange Ally, + 1 + 1 Trade Ally
    expect(nextState.cards![P1]!.bank).toBe(10);
  });

  it("Vault: keeps up to 3 Credits from expiring, nothing more; without the option it does nothing", () => {
    const s = state(["vault", "trade", "trade", "trade"]);
    const orders = { [P1]: [play("vault"), play("trade"), play("trade"), play("trade")] };
    expect(resolveTurn(s, orders, expire, 5).nextState.cards![P1]!.bank).toBe(3);
    expect(resolveTurn(s, { [P1]: [play("trade"), play("trade")] }, expire, 5).nextState.cards![P1]!.bank).toBe(0);
    expect(resolveTurn(s, orders, config, 5).nextState.cards![P1]!.bank).toBe(6);
    // Fewer Credits than the Vault holds: all of them are kept
    const one = resolveTurn(s, { [P1]: [play("vault"), play("trade")] }, expire, 5).nextState;
    expect(one.cards![P1]!.bank).toBe(2);
  });

  it("Mining Station: +2 Credits at the end of each round for the next one, also while Credits expire", () => {
    const s = state(["miningStation"]);
    const r1 = resolveTurn(s, { [P1]: [play("miningStation", { equip: "b" })] }, expire, 5);
    // No round limit (2026-12-19): it pays until the planet is lost
    expect(r1.nextState.equipment?.b).toMatchObject({ cardId: "miningStation", ownerId: P1 });
    expect(r1.nextState.equipment!.b!.roundsLeft).toBeUndefined();
    expect(r1.nextState.cards![P1]!.bank).toBe(2);
    const income = r1.events.find((e) => e.type === "EQUIP_INCOME")!;
    expect(income.data).toMatchObject({ cardId: "miningStation", credits: 2 });
    expect(filterEventsForPlayer(r1.events, P2).some((e) => e.type === "EQUIP_INCOME")).toBe(false);
    // The next round: the 2 Credits pay a buy; then 2 more arrive and the rest expires
    const r2 = resolveTurn(r1.nextState, { [P1]: [] }, expire, 6);
    expect(r2.nextState.cards![P1]!.bank).toBe(2);
    // A lost planet pays nothing and destroys the station
    const lost = structuredClone(r1.nextState);
    lost.planets.b!.ownerId = P2;
    const r3 = resolveTurn(lost, { [P1]: [] }, expire, 6);
    expect(r3.nextState.equipment?.b).toBeUndefined();
    expect(r3.nextState.cards![P1]!.bank).toBe(0);
  });

  it("Sabotage: destroys enemy equipment before the battles, even equipment installed this round", () => {
    const s = state(["sabotage"], ["shieldGenerator"]);
    s.equipment = {};
    const r = resolveTurn(
      s,
      { [P1]: [play("sabotage", { sabotage: "e" })], [P2]: [play("shieldGenerator", { equip: "e" }, P2)] },
      config,
      5
    );
    expect(r.nextState.equipment?.e).toBeUndefined();
    // Out of the game: not in P2's discard pile
    expect(r.nextState.cards![P2]!.discard).not.toContain("shieldGenerator");
    const ev = r.events.find((e) => e.type === "EQUIP_DESTROYED")!;
    expect(ev.data).toMatchObject({ reason: "sabotage", saboteurId: P1 });
    expect(filterEventsForPlayer(r.events, P2).some((e) => e.type === "EQUIP_DESTROYED")).toBe(true);
    // Own planets are refused; a planet without enemy equipment wastes the play, seen only by the saboteur
    expect(validateOrders(s, P1, [play("sabotage", { sabotage: "a" })], config).rejectedOrders).toHaveLength(1);
    const wasted = resolveTurn(state(["sabotage"]), { [P1]: [play("sabotage", { sabotage: "e" })] }, config, 5);
    expect(wasted.events.some((e) => e.type === "SABOTAGE_WASTED")).toBe(true);
    expect(filterEventsForPlayer(wasted.events, P2).some((e) => e.type === "SABOTAGE_WASTED")).toBe(false);
  });

  it("bots aim Sabotage at visible enemy equipment and skip a Tax Office that pays nothing", () => {
    const s = state(["sabotage", "taxOffice"]);
    s.equipment = { e: { cardId: "laserTower", ownerId: P2, lives: 4, roundsLeft: 3 } };
    // A live scan of e shows its equipment (DDR-007 §5)
    s.scanIntel = { [P1]: { round: 3, planetForces: { e: 3 }, planets: { e: { round: 3, forces: 3, ownerId: P2, source: "scan" } } } };
    const view = getPlayerView(s, P1, config);
    expect(view.planets.e?.equipment?.cardId).toBe("laserTower");
    const orders = botOrders(view, P1, config, createRng(1));
    expect(orders).toContainEqual(expect.objectContaining({ type: "PLAY_CARD", cardId: "sabotage", targets: { sabotage: "e" } }));
    // 1 planet: Tax pays 0, so the bot keeps the action
    const poor = state(["taxOffice"]);
    for (const id of ["b", "c", "d"]) poor.planets[id]!.ownerId = null;
    const poorOrders = botOrders(getPlayerView(poor, P1, config), P1, config, createRng(1));
    expect(poorOrders.some((o) => o.type === "PLAY_CARD" && o.cardId === "taxOffice")).toBe(false);
  });
});
