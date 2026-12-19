import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { instantPlay, withLockedPlays } from "./instant.js";
import { getPlayerView, allCardsView } from "./view.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { createInitialState } from "../map/index.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** Command Deck rules in the engine (DDR-004). */
describe("Command Deck (DDR-004)", () => {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    cardMode: "commandDeck",
    combatModel: "risk",
    exchangesPerRound: 0,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "farthestFromHome",
    crossingFleets: "pass",
    // These players have no capital: every own planet produces, as before the network (DDR-009 §5)
    capitalProductionRadius: -1,
  } as GameConfig;

  const cards = (hand: string[], extra: Partial<PlayerCards> = {}): PlayerCards => ({
    draw: Array<string>(10).fill("supply"),
    hand,
    discard: [],
    bank: 0,
    offers: ["courier", "strikeWing", "dreadnought"],
    market: ["raider", "raider"],
    extraDraw: 0,
    ...extra,
  });

  const state = (): GameState => ({
    round: 3,
    turn: 3,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-1", forces: 2, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-2", forces: 3, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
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
      "player-1": cards(["supply", "supply", "trade", "strike", "assemblyLine"]),
      "player-2": cards(["trade", "trade", "supply", "supply", "supply"]),
    },
  });

  /** A PLAY_CARD order; targets keyed by keyword id (DDR-004 §4) */
  const play = (
    cardId: string,
    t: { produceTarget?: string; assaultTarget?: string; scrapCardId?: string } = {}
  ): Order => ({
    type: "PLAY_CARD",
    playerId: "player-1",
    planetId: t.produceTarget ?? t.assaultTarget ?? "",
    cardId,
    targets: {
      ...(t.produceTarget ? { produce: t.produceTarget } : {}),
      ...(t.assaultTarget ? { assault: t.assaultTarget } : {}),
      ...(t.scrapCardId ? { scrap: t.scrapCardId } : {}),
    },
  });
  const buy = (cardId: string): Order => ({ type: "BUY_CARD", playerId: "player-1", planetId: "", cardId });

  it("rejects GENERATE; card plays use their action cost (DDR-010 §2)", () => {
    const s = state();
    const orders: Order[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "a" },
      play("supply", { produceTarget: "a" }),
      play("supply", { produceTarget: "b" }),
      play("trade"),
      { type: "SCAN", playerId: "player-1", planetId: "a" },
    ];
    const v = validateOrders(s, "player-1", orders, config);
    // 2 planets = 2 actions: the Scan and one Supply; Trade costs none
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual([
      expect.stringContaining("GENERATE"),
      "Supply: needs 1 action, 0 left",
    ]);
    expect(v.acceptedOrders.map((o) => o.type)).toEqual(["SCAN", "PLAY_CARD", "PLAY_CARD"]);
  });

  it("+Actions plays raise the round's budget, also when locked (DDR-010 §2, §3)", () => {
    const s = state();
    s.cards!["player-1"]!.hand = ["logisticsHub", "supply", "supply", "trade"];
    s.cards!["player-1"]!.draw = ["strike"];
    const scan = (id: string): Order => ({ type: "SCAN", playerId: "player-1", planetId: id });
    const r = instantPlay(s, "player-1", play("logisticsHub") as never, config);
    if (!r.ok) throw new Error(r.error);
    expect(r.drawn).toEqual(["strike"]);
    // 2 planets = 2 actions; the Hub cost 1 and gives 2: 3 left for Scans and Supplies
    const v = validateOrders(r.nextState, "player-1", withLockedPlays(r.nextState, "player-1", [scan("a"), scan("b"), scan("a"), scan("b")]), config);
    expect(v.rejectedOrders.map((x) => x.reason)).toEqual([expect.stringContaining("Action budget exceeded")]);
    const orders = [scan("a"), scan("b"), play("supply", { produceTarget: "a" }), play("supply", { produceTarget: "b" })];
    const { events } = resolveTurn(r.nextState, { "player-1": orders }, config, 5);
    expect(events.filter((e) => e.type === "ORDER_REJECTED").map((e) => e.description)).toEqual([
      "Order PLAY_CARD rejected: Supply: needs 1 action, 0 left",
    ]);
    // A second instant play must fit with the locked one
    const twice = instantPlay(r.nextState, "player-1", play("logisticsHub") as never, config);
    expect(twice.ok).toBe(false);
  });

  it("drops the +Actions of a rejected play from the budget (DDR-010 §2)", () => {
    const s = state();
    // The Hub is not in the hand (and not locked): its actions must not pay for the third Scan
    s.cards!["player-1"]!.hand = ["trade"];
    const scan = (id: string): Order => ({ type: "SCAN", playerId: "player-1", planetId: id });
    const v = validateOrders(s, "player-1", [scan("a"), scan("b"), scan("a"), play("logisticsHub")], config);
    expect(v.acceptedOrders).toHaveLength(2);
    expect(v.rejectedOrders.map((r) => r.order.type)).toEqual(["SCAN", "PLAY_CARD"]);
  });

  it("checks the hand, the targets and the offers", () => {
    const s = state();
    const v = validateOrders(
      s,
      "player-1",
      [
        play("megaForge", { produceTarget: "a" }), // not in hand
        play("supply", { produceTarget: "e" }), // enemy planet
        play("strike", { assaultTarget: "a" }), // own planet
        play("supply", { produceTarget: "a" }),
        play("supply", { produceTarget: "a" }),
        play("supply", { produceTarget: "a" }), // only two in hand
        buy("dreadnought"), // costs 6
        buy("trade"), // not offered
      ],
      config
    );
    expect(v.acceptedOrders).toHaveLength(2);
    expect(v.rejectedOrders).toHaveLength(6);
  });

  it("creditsExpire (DDR-010 §10): Credits left after the buys are lost; off, they stay banked", () => {
    const s = state();
    s.cards!["player-1"]!.bank = 4;
    const orders = { "player-1": [play("trade"), buy("courier")] };
    // 4 banked + 1 (Trade) - 3 (Courier) = 2 left
    expect(resolveTurn(s, orders, config, 5).nextState.cards!["player-1"]!.bank).toBe(2);
    const expire = { ...config, creditsExpire: true } as GameConfig;
    const { nextState } = resolveTurn(s, orders, expire, 5);
    expect(nextState.cards!["player-1"]!.bank).toBe(0);
    expect(nextState.cards!["player-1"]!.discard).toContain("courier");
    // The bank at the start of the round still pays for this round's buys
    expect(resolveTurn(s, { "player-1": [buy("courier")] }, expire, 5).nextState.cards!["player-1"]!.discard).toContain("courier");
    // The player sees the rule
    expect(getPlayerView(nextState, "player-1", expire).creditsExpire).toBe(true);
    expect(getPlayerView(nextState, "player-1", config).creditsExpire).toBeUndefined();
  });

  it("Produce adds its amount, Credits pay for a buy in the same round, the buy goes to the discard pile", () => {
    const s = state();
    s.cards!["player-1"]!.bank = 2;
    const { nextState, events } = resolveTurn(
      s,
      { "player-1": [play("assemblyLine", { produceTarget: "b" }), play("trade"), buy("courier")] },
      config,
      5
    );
    // b: 2 + 1 production + 3 from the card
    expect(nextState.planets.b!.forces).toBe(6);
    const c = nextState.cards!["player-1"]!;
    expect(c.bank).toBe(0); // 2 + 1 (Trade) - 3
    expect(c.discard).toEqual(expect.arrayContaining(["assemblyLine", "trade", "courier"]));
    expect(events.some((e) => e.type === "CARD_BOUGHT" && e.data?.cardId === "courier")).toBe(true);
    expect(events.some((e) => e.type === "GENERATE_APPLIED" && e.data?.card === "assemblyLine" && e.data?.forces === 3)).toBe(true);
  });

  it("discards the whole hand, draws 5 new cards (DDR-010 §1) and renews the offers", () => {
    const s = state();
    const { nextState } = resolveTurn(s, { "player-1": [play("trade")] }, config, 5);
    const c = nextState.cards!["player-1"]!;
    expect(c.hand).toHaveLength(5);
    expect(c.discard).toEqual(expect.arrayContaining(["trade", "strike", "assemblyLine"]));
    expect(c.offers).toHaveLength(3);
  });

  it("rejects the removed KEEP_CARD and DISCARD_CARD orders (DDR-010 §1)", () => {
    const s = state();
    const v = validateOrders(s, "player-1", [{ type: "KEEP_CARD", playerId: "player-1", planetId: "", cardId: "strike" } as unknown as Order], config);
    expect(v.acceptedOrders).toHaveLength(0);
    expect(v.rejectedOrders).toHaveLength(1);
  });

  it("uses up the own market deck: bought cards leave it, other players' decks are unaffected (DDR-004 §5)", () => {
    const s = state();
    const p1 = s.cards!["player-1"]!;
    p1.bank = 10;
    p1.offers = ["courier"];
    p1.market = [];
    const before2 = [...s.cards!["player-2"]!.offers, ...s.cards!["player-2"]!.market].sort();
    const { nextState } = resolveTurn(s, { "player-1": [buy("courier")] }, config, 5);
    // The Courier is gone for good; the empty market deck is restocked with the room's consumables (DDR-009 §10)
    expect(nextState.cards!["player-1"]!.offers).not.toContain("courier");
    expect(new Set(nextState.cards!["player-1"]!.offers)).toEqual(new Set(["mercenaryContract", "scoutProbe"]));
    const after2 = [...nextState.cards!["player-2"]!.offers, ...nextState.cards!["player-2"]!.market].sort();
    expect(after2).toEqual(before2);
    // Unbought offers go back: player-1 keeps 5 market cards when nothing is bought
    const s2 = state();
    const r2 = resolveTurn(s2, {}, config, 5);
    const c = r2.nextState.cards!["player-1"]!;
    expect([...c.offers, ...c.market].sort()).toEqual(["courier", "dreadnought", "raider", "raider", "strikeWing"]);
    expect(resolveTurn(state(), {}, config, 5)).toEqual(r2);
  });

  it("Draw acts at once and locks the play; Scrap removes a card from the game (DDR-010 §3)", () => {
    const s = state();
    s.cards!["player-1"]!.hand = ["surveyDrone", "salvageYard", "strike", "supply", "supply"];
    // As an order a Draw card is refused: it is played at once
    expect(validateOrders(s, "player-1", [play("surveyDrone")], config).rejectedOrders[0]!.reason).toContain("played at once");
    const r = instantPlay(s, "player-1", play("surveyDrone") as never, config);
    if (!r.ok) throw new Error(r.error);
    const locked = r.nextState.cards!["player-1"]!;
    expect(r.drawn).toHaveLength(2);
    expect(locked.hand).toHaveLength(6);
    expect(locked.locked).toEqual([expect.objectContaining({ cardId: "surveyDrone", locked: true })]);
    // A client order that claims to be locked is ignored
    const fake = { ...play("supply", { produceTarget: "a" }), locked: true } as Order;
    const { nextState, events } = resolveTurn(r.nextState, { "player-1": [fake, play("salvageYard", { scrapCardId: "strike" })] }, config, 5);
    const c = nextState.cards!["player-1"]!;
    expect(events.filter((e) => e.type === "CARD_PLAYED").map((e) => e.data!.cardId)).toEqual(["surveyDrone", "salvageYard"]);
    // The whole hand went to the discard pile; a fresh 5 and no extras: the draw already happened
    expect(c.hand).toHaveLength(5);
    expect(c.locked).toBeUndefined();
    const all = [...c.hand, ...c.draw, ...c.discard];
    expect(all.filter((x) => x === "strike")).toHaveLength(0);
    expect(all.filter((x) => x === "surveyDrone")).toHaveLength(1);
    expect(c.extraDraw).toBe(0);
  });

  it("Assault destroys defenders before the battle", () => {
    const s = state();
    s.planets.e!.forces = 2;
    const attack: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "e", forces: 1 };
    const { nextState, events } = resolveTurn(
      s,
      { "player-1": [attack, play("strike", { assaultTarget: "e" }), play("assemblyLine", { produceTarget: "a" })] },
      config,
      5
    );
    const assault = events.find((e) => e.type === "ASSAULT");
    expect(assault?.data?.destroyed).toBe(1);
    // 1 attacker against 1 defender left: whoever wins, the assault came first
    expect(events.findIndex((e) => e.type === "ASSAULT")).toBeLessThan(events.findIndex((e) => e.type === "BATTLE_RESOLVED"));
    expect(nextState.planets.e).toBeDefined();
  });

  it("Assault that clears the planet lets the attacker occupy it, and in the Duel/siege model too", () => {
    const duel = { ...config, combatModel: "duel", exchangesPerRound: 2 } as GameConfig;
    for (const cfg of [config, duel]) {
      const s = state();
      s.planets.e!.forces = 1;
      const attack: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "e", forces: 2 };
      const { nextState } = resolveTurn(s, { "player-1": [attack, play("strike", { assaultTarget: "e" })] }, cfg, 5);
      expect(nextState.planets.e!.ownerId).toBe("player-1");
    }
  });

  it("an Assault without a battle there is wasted", () => {
    const { events } = resolveTurn(state(), { "player-1": [play("strike", { assaultTarget: "e" })] }, config, 5);
    expect(events.some((e) => e.type === "ASSAULT_WASTED" && e.planetId === "e")).toBe(true);
    expect(events.some((e) => e.type === "ASSAULT")).toBe(false);
  });

  it("ignores autoGenerate in the card mode", () => {
    const { events } = resolveTurn(state(), {}, config, 5);
    expect(events.some((e) => e.type === "GENERATE_APPLIED")).toBe(false);
  });

  it("is deterministic", () => {
    const orders = { "player-1": [play("trade"), play("supply", { produceTarget: "a" })] };
    expect(resolveTurn(state(), orders, config, 9)).toEqual(resolveTurn(state(), orders, config, 9));
  });

  it("does not shift the battle dice compared with the same battle without cards", () => {
    const attack: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "e", forces: 6 };
    const off = { ...config, cardMode: "off" } as GameConfig;
    const withCards = resolveTurn(state(), { "player-1": [attack] }, config, 11);
    const plainState = state();
    delete plainState.cards;
    const without = resolveTurn(plainState, { "player-1": [attack] }, { ...off, autoGenerate: "off" }, 11);
    expect(withCards.nextState.planets.e).toEqual(without.nextState.planets.e);
  });

  it("keeps cards private: views and the log show a player only their own cards", () => {
    const s = state();
    const v2 = getPlayerView(s, "player-2", config);
    expect(v2.cards?.hand).toEqual(["trade", "trade", "supply", "supply", "supply"]);
    expect(JSON.stringify(v2)).not.toContain("assemblyLine");
    expect(v2.allCards).toBeUndefined();
    const { events } = resolveTurn(s, { "player-1": [play("assemblyLine", { produceTarget: "b" }), buy("courier")] }, config, 5);
    const log2 = filterEventsForPlayer(events, "player-2");
    expect(JSON.stringify(log2)).not.toContain("assemblyLine");
    expect(JSON.stringify(log2)).not.toContain("courier");
    // The DEV helper shows everyone's
    expect(Object.keys(allCardsView(s, config)!)).toEqual(["player-1", "player-2"]);
  });

  it("sends the own draw pile, discard and market deck only to their owner, sorted, never in draw order", () => {
    const s = state();
    s.cards!["player-1"] = {
      ...s.cards!["player-1"]!,
      draw: ["strike", "megaForge", "supply", "courier", "supply"],
      discard: ["trade", "assemblyLine"],
      market: ["shipyard", "commandCenter", "raider"],
    };
    s.cards!["player-2"] = { ...s.cards!["player-2"]!, draw: ["supply"], discard: [], market: ["salvageYard"] };
    const v1 = getPlayerView(s, "player-1", config);
    expect(v1.cards!.drawSorted).toEqual(["courier", "megaForge", "strike", "supply", "supply"]);
    expect(v1.cards!.discardSorted).toEqual(["assemblyLine", "trade"]);
    expect(v1.cards!.marketSorted).toEqual(["commandCenter", "raider", "shipyard"]);
    // The opponent gets only their own piles, nothing of player-1's
    const v2 = getPlayerView(s, "player-2", config);
    expect(v2.cards!.drawSorted).toEqual(["supply"]);
    expect(v2.cards!.marketSorted).toEqual(["salvageYard"]);
    expect(v2.allCards).toBeUndefined();
    for (const id of ["megaForge", "shipyard", "commandCenter", "assemblyLine"]) {
      expect(JSON.stringify(v2)).not.toContain(id);
    }
    // Sorting hides the draw order: two shuffles of one pile give the same view
    const other = structuredClone(s);
    other.cards!["player-1"]!.draw = ["supply", "supply", "courier", "megaForge", "strike"];
    expect(getPlayerView(other, "player-1", config).cards).toEqual(v1.cards);
  });

  it("deals starting hands in a new Command Deck game", () => {
    const st = createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 4 } as GameConfig);
    expect(Object.keys(st.cards!)).toEqual(["player-1", "player-2"]);
    for (const c of Object.values(st.cards!)) {
      expect(c.hand).toHaveLength(5);
      expect(c.draw).toHaveLength(7);
    }
    expect(createInitialState({ ...DEFAULT_CONFIG, seed: 4 }).cards).toBeUndefined();
  });
});
