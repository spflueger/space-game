import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { instantPlay } from "./instant.js";
import { validateOrders } from "./orders.js";
import { getPlayerView } from "./view.js";
import {
  CARDS,
  DEFAULT_STARTING_DECK,
  cardCategory,
  deckList,
  endOfRoundRefill,
  newPlayerCards,
  playEffects,
  renewOffers,
  rerollCost,
  restockCards,
} from "./cards.js";
import { passiveProducers, playerNetwork } from "./network.js";
import { rerollMarket, rerollInfo } from "./market.js";
import { CLASSIC_RULES, DEFAULT_CONFIG, MODE_PRESETS, NEW_RULES, validateConfig, type GameConfig } from "../config.js";
import { createInitialState } from "../map/index.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order, PlayCardOrder, PlayerCards } from "../types.js";

/**
 * The revised Command Deck (DDR-009): starting deck, two-effect cards, hand management, production
 * limits, Muster, the capital production network, Production Beacon, Autofactory, card
 * categories, market rerolls and Stealth.
 */

const P1 = "player-1";
const P2 = "player-2";

const config: GameConfig = {
  ...DEFAULT_CONFIG,
  cardMode: "commandDeck",
  combatModel: "risk",
  exchangesPerRound: 0,
  conquestProductionDelayRounds: 0,
  productionTiming: "afterBattles",
  autoGenerate: "off",
  crossingFleets: "skirmish",
  sectorBonus: false,
} as GameConfig;

const cards = (hand: string[], extra: Partial<PlayerCards> = {}): PlayerCards => ({
  draw: Array<string>(12).fill("supply"),
  hand,
  discard: [],
  bank: 0,
  offers: ["courier", "foundry", "mercenaryContract"],
  market: ["raider", "raider", "assemblyLine", "strikeWing"],
  extraDraw: 0,
  ...extra,
});

/**
 * A line of planets c0 - c1 - c2 - c3 - c4 (player 1, capital c0) with a branch c1 - b1, and an
 * enemy capital e0 next to c4.
 */
function state(hand1: string[] = [], hand2: string[] = []): GameState {
  const ids = ["c0", "c1", "c2", "c3", "c4", "b1", "e0"];
  const planets: GameState["planets"] = {};
  for (const id of ids) {
    planets[id] = { id, name: id.toUpperCase(), ownerId: id === "e0" ? P2 : P1, forces: 10, productionRate: 1 };
  }
  const links = [
    ["c0", "c1"],
    ["c1", "c2"],
    ["c2", "c3"],
    ["c3", "c4"],
    ["c1", "b1"],
    ["c4", "e0"],
  ];
  const routes = links.flatMap(([a, b]) => [
    { from: a!, to: b!, distance: 1 },
    { from: b!, to: a!, distance: 1 },
  ]);
  return {
    round: 3,
    turn: 3,
    planets,
    routes,
    players: {
      [P1]: { id: P1, name: "P1", isAlive: true, homePlanetId: "c0" },
      [P2]: { id: P2, name: "P2", isAlive: true, homePlanetId: "e0" },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: { [P1]: cards(hand1), [P2]: cards(hand2) },
  };
}

const play = (cardId: string, targets: Record<string, string> = {}, mode?: "secondary", playerId = P1): PlayCardOrder => ({
  type: "PLAY_CARD",
  playerId,
  planetId: Object.values(targets).find((t) => !t.includes(">")) ?? "",
  cardId,
  targets,
  ...(mode ? { mode } : {}),
});
const muster = (planetId: string, playerId = P1): Order => ({ type: "MUSTER", playerId, planetId });
const send = (from: string, to: string, forces: number, playerId = P1): Order => ({
  type: "SEND_FORCES",
  playerId,
  planetId: from,
  toPlanetId: to,
  forces,
});
/** Units a planet gained from GENERATE-like sources this round, by source */
function gains(events: ReturnType<typeof resolveTurn>["events"], planetId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) {
    if (e.type !== "GENERATE_APPLIED" || e.planetId !== planetId) continue;
    const key = (e.data?.card as string | undefined) ?? (e.data?.muster ? "muster" : "other");
    out[key] = (out[key] ?? 0) + (e.data!.forces as number);
  }
  return out;
}

describe("starting deck and card data (DDR-009 §1, §9)", () => {
  it("is 16 cards: Industry 5, Commerce 3, Intel 4, Military 4", () => {
    const deck = deckList(DEFAULT_STARTING_DECK);
    expect(deck).toHaveLength(16);
    expect(DEFAULT_CONFIG.startingDeck).toEqual(DEFAULT_STARTING_DECK);
    const byColour: Record<string, number> = {};
    for (const id of deck) byColour[CARDS[id]!.colour] = (byColour[CARDS[id]!.colour] ?? 0) + 1;
    expect(byColour).toEqual({ industry: 5, commerce: 3, intel: 4, military: 4 });
  });

  it("gives every starting card a primary effect and an alternative", () => {
    for (const id of Object.keys(DEFAULT_STARTING_DECK)) {
      expect(CARDS[id]!.secondary, id).toBeDefined();
    }
    expect(playEffects("supply", "primary")).toEqual({ produce: 2 });
    expect(playEffects("supply", "secondary")).toEqual({ credits: 1 });
    expect(playEffects("trade", "secondary")).toEqual({ credits: 1, cycle: 1 });
    expect(playEffects("recycle", "primary")).toEqual({ scrap: 1, draw: 1 });
    expect(playEffects("recycle", "secondary")).toEqual({ scrapSelf: 1, draw: 1 });
    expect(playEffects("strike", "secondary")).toEqual({ produce: 1 });
    expect(playEffects("fortify", "primary")).toEqual({ fortify: 2 });
    expect(playEffects("autoFactory", "secondary")).toEqual({ scrapSelf: 1, produce: 2 });
  });

  it("knows three categories", () => {
    expect(cardCategory("supply")).toBe("permanent");
    expect(cardCategory("mercenaryContract")).toBe("consumable");
    expect(cardCategory("autoFactory")).toBe("equipment");
    expect(cardCategory("productionBeacon")).toBe("equipment");
    expect(cardCategory("laserTower")).toBe("equipment");
  });
});

describe("primary and alternative effects (DDR-009 §1)", () => {
  it("uses one effect per play, never both", () => {
    const s = state(["supply", "supply"]);
    const { nextState, events } = resolveTurn(s, { [P1]: [play("supply", { produce: "c0" }), play("supply", {}, "secondary")] }, config, 5);
    // Primary: +2 units (+1 from the Industry combo of two Industry plays); alternative: +1 Credit, no units
    expect(gains(events, "c0").supply).toBe(2 + 1);
    expect(nextState.cards![P1]!.bank).toBe(1);
    expect(events.filter((e) => e.type === "CARD_PLAYED").map((e) => e.description)).toEqual([
      "P1 played Supply (Primary), Produce C0",
      "P1 played Supply (Alternative)",
    ]);
  });

  it("rejects an alternative a card does not have, and an unknown mode", () => {
    const s = state(["courier", "supply"]);
    const v = validateOrders(s, P1, [play("courier", {}, "secondary"), { ...play("supply", { produce: "c0" }), mode: "both" as never }], config);
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual(["Courier has no alternative effect", "Supply: unknown effect 'both'"]);
  });

  it("keeps the alternative useful when the primary has no target", () => {
    // No attack this round: Strike cannot Assault an own planet, but its alternative produces
    const s = state(["strike", "fortify", "recon"]);
    const v = validateOrders(s, P1, [play("strike", { assault: "c0" }), play("strike", { produce: "c3" }, "secondary")], config);
    expect(v.rejectedOrders).toHaveLength(1);
    expect(v.acceptedOrders).toHaveLength(1);
    const { events } = resolveTurn(
      s,
      { [P1]: [play("strike", { produce: "c3" }, "secondary"), play("fortify", { produce: "c3" }, "secondary"), play("recon", { cycle: "strike" }, "secondary")] },
      config,
      5
    );
    expect(gains(events, "c3").strike).toBe(1);
    expect(gains(events, "c3").fortify).toBe(1);
  });

  it("Recon reveals a planet that is not yours, live like a Scan; Stealth's alternative scouts a neighbour", () => {
    const s = state(["recon", "stealth"]);
    expect(validateOrders(s, P1, [play("recon", { reveal: "c2" })], config).rejectedOrders[0]!.reason).toContain("not yours");
    expect(validateOrders(s, P1, [play("stealth", { scout: "e0" }, "secondary")], config).rejectedOrders).toEqual([]);
    const { nextState } = resolveTurn(s, { [P1]: [play("recon", { reveal: "e0" })] }, config, 5);
    expect(nextState.scanIntel[P1]!.planets!.e0).toMatchObject({ source: "scan", ownerId: P2 });
    expect(getPlayerView(nextState, P1, config).planets.e0!.forces).not.toBeNull();
  });

  it("Fortify prevents up to 2 casualties of the defenders in this round's battle", () => {
    const attack = send("e0", "c4", 8, P2);
    // One exchange: the same dice with and without Fortify
    const oneExchange = { ...config, combatModel: "duel", exchangesPerRound: 1 } as GameConfig;
    const without = resolveTurn(state(), { [P2]: [attack] }, oneExchange, 21);
    const withFortify = resolveTurn(state(["fortify"]), { [P1]: [play("fortify", { fortify: "c4" })], [P2]: [attack] }, oneExchange, 21);
    const lost = (r: typeof without) => r.events.find((e) => e.type === "BATTLE_RESOLVED")!.data!.defenderLosses as number;
    expect(lost(without)).toBeGreaterThanOrEqual(2);
    expect(lost(withFortify)).toBe(lost(without) - 2);
    expect(withFortify.events.some((e) => e.type === "FORTIFY" && e.data?.prevented === 2)).toBe(true);
  });
});

describe("hand (DDR-010 §1)", () => {
  it("deals the first hand as shuffled, without a guaranteed card", () => {
    const c = newPlayerCards(createRng(1), 5, { trade: 6 });
    expect(c.hand).toEqual(Array(5).fill("trade"));
    for (let seed = 1; seed <= 20; seed++) {
      const d = newPlayerCards(createRng(seed), 5);
      expect([...d.hand, ...d.draw].sort()).toEqual(deckList(DEFAULT_STARTING_DECK).sort());
    }
  });

  it("discards every unplayed card at the end of the round and draws 5 new ones", () => {
    const s = state(["recon", "strike", "fortify", "trade", "supply"]);
    const { nextState } = resolveTurn(s, { [P1]: [play("supply", { produce: "c0" })] }, config, 5);
    const c = nextState.cards![P1]!;
    expect(c.hand).toHaveLength(5);
    expect(c.discard.sort()).toEqual(["fortify", "recon", "strike", "supply", "trade"]);
  });

  it("endOfRoundRefill discards the hand, adds the Draw extras and loses no card", () => {
    const c = cards(["a", "b", "c"], { draw: Array(20).fill("x"), extraDraw: 3 });
    const r = endOfRoundRefill(c, 5, createRng(1));
    expect(r.drawn).toBe(8);
    expect(c.hand).toEqual(Array(8).fill("x"));
    expect(c.discard).toEqual(["a", "b", "c"]);
    expect(c.extraDraw).toBe(0);
    expect(r.reshuffled).toBe(false);
    expect(c.hand.length + c.draw.length + c.discard.length).toBe(23);
  });

  it("endOfRoundRefill reshuffles the discarded hand when the draw pile runs out", () => {
    const c = cards(["a", "b"], { draw: ["x"], extraDraw: 0 });
    const r = endOfRoundRefill(c, 3, createRng(1));
    expect(r.reshuffled).toBe(true);
    expect(c.hand).toHaveLength(3);
    expect(c.hand[0]).toBe("x");
    expect([...c.hand, ...c.draw, ...c.discard].sort()).toEqual(["a", "b", "x"]);
  });

  it("cycles a card: it goes to the discard pile and the next refill draws one more", () => {
    const s = state(["trade", "recon", "strike"]);
    const { nextState } = resolveTurn(s, { [P1]: [play("trade", { cycle: "recon" }, "secondary")] }, config, 5);
    const c = nextState.cards![P1]!;
    expect(c.bank).toBe(1);
    // 5 + 1 extra
    expect(c.hand).toHaveLength(6);
    expect(c.discard).toContain("recon");
  });

  it("reshuffles the discard pile when the draw pile runs out", () => {
    const s = state(["trade"]);
    s.cards![P1] = cards(["trade"], { draw: ["supply", "supply"], discard: ["recon", "stealth", "strike", "fortify"] });
    const { nextState } = resolveTurn(s, { [P1]: [play("trade")] }, config, 5);
    const c = nextState.cards![P1]!;
    expect(c.hand).toHaveLength(5);
    expect(c.hand.slice(0, 2)).toEqual(["supply", "supply"]);
    // Trade was discarded before the refill, so it can come back in the same reshuffle
    expect([...c.hand, ...c.draw, ...c.discard].sort()).toEqual(["fortify", "recon", "stealth", "strike", "supply", "supply", "trade"]);
  });

  it("Recycle removes another card for good and draws 1; its alternative removes itself", () => {
    const s = state(["recycle", "strike", "fortify"]);
    // Draw plays are played at once and lock (DDR-010 §3)
    const i1 = instantPlay(s, P1, play("recycle", { scrap: "strike" }) as never, config);
    if (!i1.ok) throw new Error(i1.error);
    const r1 = resolveTurn(i1.nextState, {}, config, 5);
    const c1 = r1.nextState.cards![P1]!;
    const all1 = [...c1.hand, ...c1.draw, ...c1.discard];
    expect(all1.filter((x) => x === "strike")).toHaveLength(0);
    expect(all1).toContain("recycle");
    expect(c1.hand).toHaveLength(5);
    const i2 = instantPlay(s, P1, play("recycle", {}, "secondary") as never, config);
    if (!i2.ok) throw new Error(i2.error);
    const r2 = resolveTurn(i2.nextState, {}, config, 5);
    const c2 = r2.nextState.cards![P1]!;
    expect([...c2.hand, ...c2.draw, ...c2.discard]).not.toContain("recycle");
    expect(r2.events.find((e) => e.type === "CARD_PLAYED")!.description).toContain("leaves the game");
  });
});

describe("production limits, Muster and Mercenary Contract (DDR-009 §4, §6, §11)", () => {
  it("allows two production cards per planet, a third is rejected", () => {
    const s = state(["supply", "supply", "supply", "strike"]);
    const v = validateOrders(
      s,
      P1,
      [play("supply", { produce: "c1" }), play("strike", { produce: "c1" }, "secondary"), play("supply", { produce: "c1" }), play("supply", { produce: "c2" })],
      config
    );
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual(["Supply: at most 2 production cards per planet per round"]);
    expect(v.acceptedOrders).toHaveLength(3);
  });

  it("Muster: 1 action, once per planet, still usable after two production cards", () => {
    const s = state(["supply", "supply"]);
    const v = validateOrders(s, P1, [play("supply", { produce: "c0" }), play("supply", { produce: "c0" }), muster("c0"), muster("c0"), muster("c4")], config);
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual(["At most one Muster per planet per round"]);
    const { events } = resolveTurn(s, { [P1]: [play("supply", { produce: "c0" }), play("supply", { produce: "c0" }), muster("c0")] }, config, 5);
    // Supply 2 + 2, Muster 1 (the Industry combo adds +1 per Supply on top, DDR-007 §4)
    expect(gains(events, "c0")).toEqual({ supply: 2 + 2 + 2, muster: 1 });
    // Without a card mode there is no Muster
    expect(validateOrders(s, P1, [muster("c0")], { ...config, cardMode: "off" }).rejectedOrders).toHaveLength(1);
  });

  it("Mercenary Contract: 4 Credits and 1 action for 3 units, after two production cards and a Muster", () => {
    const s = state(["supply", "supply", "mercenaryContract"]);
    s.cards![P1]!.bank = 5;
    const orders = [play("supply", { produce: "c0" }), play("supply", { produce: "c0" }), muster("c0"), play("mercenaryContract", { hire: "c0" })];
    const v = validateOrders(s, P1, orders, config);
    expect(v.rejectedOrders).toEqual([]);
    const { nextState, events } = resolveTurn(s, { [P1]: orders }, config, 5);
    // 2 + 2 Supply, 1 Muster, 3 Mercenary (and the Industry combo, +1 per Supply)
    expect(gains(events, "c0")).toEqual({ supply: 6, muster: 1, mercenaryContract: 3 });
    const c = nextState.cards![P1]!;
    expect(c.bank).toBe(1);
    // Consumable: gone from the deck after the play
    expect([...c.hand, ...c.draw, ...c.discard]).not.toContain("mercenaryContract");
  });

  it("Mercenary Contract needs the Credits and an action", () => {
    const s = state(["mercenaryContract", "trade"]);
    s.cards![P1]!.bank = 3;
    expect(validateOrders(s, P1, [play("mercenaryContract", { hire: "c0" })], config).rejectedOrders[0]!.reason).toBe(
      "Mercenary Contract: needs 4 Credits, only 3 available"
    );
    // Credits of a card played before it count
    expect(validateOrders(s, P1, [play("trade"), play("mercenaryContract", { hire: "c0" })], config).rejectedOrders).toEqual([]);
    // 6 planets = 6 actions: 6 Musters leave none for the contract
    s.cards![P1]!.bank = 10;
    const musters = ["c0", "c1", "c2", "c3", "c4", "b1"].map((id) => muster(id));
    expect(validateOrders(s, P1, [...musters, play("mercenaryContract", { hire: "c0" })], config).rejectedOrders[0]!.reason).toBe(
      "Mercenary Contract: needs 1 action, 0 left"
    );
  });

  it("keeps separate counters: Muster and Mercenary do not use production-card slots", () => {
    const s = state(["mercenaryContract", "supply", "supply"]);
    s.cards![P1]!.bank = 4;
    const v = validateOrders(s, P1, [muster("c0"), play("mercenaryContract", { hire: "c0" }), play("supply", { produce: "c0" }), play("supply", { produce: "c0" })], config);
    expect(v.rejectedOrders).toEqual([]);
  });
});

describe("capital production network (DDR-009 §5)", () => {
  it("gives passive units only to own planets within 1 step of the capital", () => {
    const s = state();
    const { nextState } = resolveTurn(s, {}, config, 5);
    const gain = (id: string) => nextState.planets[id]!.forces - 10;
    expect([gain("c0"), gain("c1"), gain("c2"), gain("c3"), gain("c4"), gain("b1")]).toEqual([1, 1, 0, 0, 0, 0]);
    // The enemy's own network: its capital
    expect(gain("e0")).toBe(1);
  });

  it("never covers enemy or neutral planets, and needs the capital", () => {
    const s = state();
    s.planets.c1!.ownerId = P2;
    s.planets.c2!.ownerId = null;
    const net = playerNetwork(s.planets, s.routes, P1, "c0", undefined, config);
    expect(net.base).toEqual(["c0"]);
    s.planets.c0!.ownerId = P2;
    expect(playerNetwork(s.planets, s.routes, P1, "c0", undefined, config).base).toEqual([]);
  });

  it("radius -1 keeps the old rule: every own planet produces", () => {
    expect(passiveProducers(state(), undefined, { capitalProductionRadius: -1 })).toBeNull();
    const { nextState } = resolveTurn(state(), {}, { ...config, capitalProductionRadius: -1 }, 5);
    expect(nextState.planets.c4!.forces).toBe(11);
  });
});

describe("Production Beacon (DDR-009 §7)", () => {
  it("Capital Boost: radius 2 for 2 production rounds, then back to the discard pile", () => {
    const s = state(["productionBeacon"]);
    const r1 = resolveTurn(s, { [P1]: [play("productionBeacon")] }, config, 5);
    const gain1 = (id: string) => r1.nextState.planets[id]!.forces - 10;
    expect([gain1("c0"), gain1("c1"), gain1("c2"), gain1("b1"), gain1("c3")]).toEqual([1, 1, 1, 1, 0]);
    expect(r1.nextState.beacons![P1]).toMatchObject({ mode: "capital", planetId: "c0", roundsLeft: 1 });
    const c1 = r1.nextState.cards![P1]!;
    expect([...c1.hand, ...c1.draw, ...c1.discard]).not.toContain("productionBeacon");
    // Second round: still boosted, then it expires
    const r2 = resolveTurn(r1.nextState, {}, config, 6);
    expect(r2.nextState.planets.c2!.forces - r1.nextState.planets.c2!.forces).toBe(1);
    expect(r2.nextState.beacons).toBeUndefined();
    expect(r2.nextState.cards![P1]!.discard).toContain("productionBeacon");
    expect(r2.events.some((e) => e.type === "BEACON_REMOVED" && e.data?.reason === "rounds")).toBe(true);
    // Third round: radius 1 again
    const r3 = resolveTurn(r2.nextState, {}, config, 7);
    expect(r3.nextState.planets.c2!.forces - r2.nextState.planets.c2!.forces).toBe(0);
  });

  it("Forward Outpost: a radius-1 network around another own planet, no planet produces twice", () => {
    const s = state(["productionBeacon"]);
    expect(validateOrders(s, P1, [play("productionBeacon", { outpost: "c0" }, "secondary")], config).rejectedOrders[0]!.reason).toContain(
      "other than your capital"
    );
    // Around c1: c0 and c1 are already in the capital's network, so only c2 and b1 are added
    const { nextState } = resolveTurn(s, { [P1]: [play("productionBeacon", { outpost: "c1" }, "secondary")] }, config, 5);
    const gain = (id: string) => nextState.planets[id]!.forces - 10;
    expect([gain("c0"), gain("c1"), gain("c2"), gain("b1"), gain("c3")]).toEqual([1, 1, 1, 1, 0]);
  });

  it("adds at most beaconMaxExtraPlanets planets, nearest first then by id", () => {
    const s = state();
    const beacon = { cardId: "productionBeacon", mode: "outpost" as const, planetId: "c3", roundsLeft: 2 };
    const net = playerNetwork(s.planets, s.routes, P1, "c0", beacon, { ...config, beaconOutpostRadius: 2, beaconMaxExtraPlanets: 3 });
    // c3 (0 steps), c2 and c4 (1 step); c1 (2 steps) is in the capital's network anyway, e0 is the enemy's
    expect(net.beacon).toEqual(["c3", "c2", "c4"]);
    const capped = playerNetwork(s.planets, s.routes, P1, "c0", beacon, { ...config, beaconOutpostRadius: 2, beaconMaxExtraPlanets: 2 });
    expect(capped.beacon).toEqual(["c3", "c2"]);
  });

  it("allows one active Beacon per player", () => {
    const s = state(["productionBeacon", "productionBeacon"]);
    const v = validateOrders(s, P1, [play("productionBeacon"), play("productionBeacon", { outpost: "c3" }, "secondary")], config);
    expect(v.rejectedOrders[0]!.reason).toContain("at most 1");
    s.beacons = { [P1]: { cardId: "productionBeacon", mode: "capital", planetId: "c0", roundsLeft: 1 } };
    expect(validateOrders(s, P1, [play("productionBeacon")], config).rejectedOrders).toHaveLength(1);
  });

  it("shuts down when its planet is lost", () => {
    const s = state();
    s.planets.c4!.forces = 1;
    s.beacons = { [P1]: { cardId: "productionBeacon", mode: "outpost", planetId: "c4", roundsLeft: 2 } };
    const { nextState, events } = resolveTurn(s, { [P2]: [send("e0", "c4", 9, P2)] }, config, 3);
    expect(nextState.planets.c4!.ownerId).toBe(P2);
    expect(nextState.beacons).toBeUndefined();
    expect(nextState.cards![P1]!.discard).toContain("productionBeacon");
    expect(events.some((e) => e.type === "BEACON_REMOVED" && e.data?.reason === "owner")).toBe(true);
  });
});

describe("Autofactory (DDR-009 §8)", () => {
  it("produces 1 at once and 1 in each of the next 3 rounds, then returns to the discard pile", () => {
    let s = state(["autoFactory"]);
    let r = resolveTurn(s, { [P1]: [play("autoFactory", { equip: "c3" })] }, config, 1);
    const produced: number[] = [gains(r.events, "c3").autoFactory ?? 0];
    for (let i = 0; i < 4; i++) {
      s = r.nextState;
      r = resolveTurn(s, {}, config, 2 + i);
      produced.push(gains(r.events, "c3").autoFactory ?? 0);
    }
    expect(produced).toEqual([1, 1, 1, 1, 0]);
    expect(r.nextState.equipment).toBeUndefined();
    const c = r.nextState.cards![P1]!;
    expect([...c.hand, ...c.draw, ...c.discard]).toContain("autoFactory");
  });

  it("is one per planet and outside the production-card limit; its alternative scraps it for 2 units", () => {
    const s = state(["autoFactory", "autoFactory", "supply", "supply"]);
    const v = validateOrders(
      s,
      P1,
      [play("autoFactory", { equip: "c0" }), play("autoFactory", { equip: "c0" }), play("supply", { produce: "c0" }), play("supply", { produce: "c0" })],
      config
    );
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual(["Autofactory: C0 already has equipment (at most 1 per planet)"]);
    const r = resolveTurn(s, { [P1]: [play("autoFactory", { produce: "c4" }, "secondary")] }, config, 5);
    expect(gains(r.events, "c4").autoFactory).toBe(2);
    const c = r.nextState.cards![P1]!;
    expect([...c.hand, ...c.draw, ...c.discard].filter((x) => x === "autoFactory")).toHaveLength(1);
  });
});

describe("card lifecycles (DDR-009 §9)", () => {
  it("permanent cards return to the discard pile; bought cards go there too", () => {
    const s = state(["trade", "trade"]);
    const { nextState } = resolveTurn(
      s,
      { [P1]: [play("trade"), play("trade"), { type: "BUY_CARD", playerId: P1, planetId: "", cardId: "courier" }] },
      config,
      5
    );
    const c = nextState.cards![P1]!;
    expect(c.discard.filter((x) => x === "trade")).toHaveLength(2);
    expect(c.discard).toContain("courier");
    expect(c.hand).not.toContain("courier");
  });

  it("a consumable can be bought again and again: its market copy stays in the market", () => {
    const s = state();
    s.cards![P1]!.bank = 4;
    const buy: Order = { type: "BUY_CARD", playerId: P1, planetId: "", cardId: "mercenaryContract" };
    const { nextState } = resolveTurn(s, { [P1]: [buy] }, config, 5);
    const c = nextState.cards![P1]!;
    expect(c.discard).toContain("mercenaryContract");
    expect([...c.market, ...c.offers]).toContain("mercenaryContract");
    // A permanent card leaves the market deck when bought
    const s2 = state();
    s2.cards![P1]!.bank = 4;
    const r2 = resolveTurn(s2, { [P1]: [{ ...buy, cardId: "courier" }] }, config, 5);
    expect([...r2.nextState.cards![P1]!.market, ...r2.nextState.cards![P1]!.offers]).not.toContain("courier");
  });
});

describe("market refill and rerolls (DDR-009 §10)", () => {
  it("refills bought offers and keeps the visible slot count", () => {
    const s = state();
    s.cards![P1]!.bank = 10;
    const { nextState } = resolveTurn(s, { [P1]: [{ type: "BUY_CARD", playerId: P1, planetId: "", cardId: "courier" }] }, config, 5);
    expect(nextState.cards![P1]!.offers).toHaveLength(DEFAULT_CONFIG.marketOffers);
    expect(DEFAULT_CONFIG.marketOffers).toBe(3);
  });

  it("never runs dry: an emptied market deck is restocked with consumables, permanent cards stay used up", () => {
    expect(restockCards(DEFAULT_CONFIG.marketDeck)).toEqual(["mercenaryContract"]);
    const s = state();
    s.cards![P1] = cards([], { offers: ["courier"], market: [], bank: 10 });
    const { nextState } = resolveTurn(s, { [P1]: [{ type: "BUY_CARD", playerId: P1, planetId: "", cardId: "courier" }] }, config, 5);
    const c = nextState.cards![P1]!;
    expect(c.offers).toEqual(["mercenaryContract", "mercenaryContract", "mercenaryContract"]);
    expect(c.market).toEqual([]);
    // A reroll keeps the slots full too
    const r = rerollMarket({ ...nextState, round: 2 }, P1, config);
    expect(r.ok && r.nextState.cards![P1]!.offers).toHaveLength(3);
    // A room without consumables in its market deck keeps the old rule: no offers left
    const plain = renewOffers(cards([], { offers: [], market: [] }), createRng(1), 3, restockCards({ courier: 3 }));
    expect(plain.offers).toEqual([]);
  });

  it("prices: one free reroll per round in rounds 1–5, then 2, 4, 8, 16, 16 …", () => {
    const costs = [2, 4, 8, 16];
    expect([0, 1, 2, 3, 4, 5].map((n) => rerollCost(1, n, 5, costs))).toEqual([0, 2, 4, 8, 16, 16]);
    expect([0, 1, 2, 3, 4, 5].map((n) => rerollCost(5, n, 5, costs))).toEqual([0, 2, 4, 8, 16, 16]);
    expect([0, 1, 2, 3, 4].map((n) => rerollCost(6, n, 5, costs))).toEqual([2, 4, 8, 16, 16]);
    expect(rerollCost(40, 0, 5, costs)).toBe(2);
  });

  it("rerolls at once: new offers, same slot count, Credits taken, deterministic", () => {
    const s = state();
    s.round = 6;
    s.cards![P1]!.bank = 7;
    const r = rerollMarket(s, P1, config);
    if (!r.ok) throw new Error(r.error);
    const c = r.nextState.cards![P1]!;
    expect(r.cost).toBe(2);
    expect(c.bank).toBe(5);
    expect(c.offers).toHaveLength(3);
    expect(c.rerolls).toBe(1);
    expect([...c.offers, ...c.market].sort()).toEqual([...s.cards![P1]!.offers, ...s.cards![P1]!.market].sort());
    // The input state is unchanged; the same state rerolls the same way
    expect(s.cards![P1]!.bank).toBe(7);
    expect(rerollMarket(s, P1, config)).toEqual(r);
    // 4 more: 5 - 4 = 1 left; then 8 is too dear
    const r2 = rerollMarket(r.nextState, P1, config);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.nextState.cards![P1]!.bank).toBe(1);
    const r3 = rerollMarket(r2.nextState, P1, config);
    expect(r3.ok).toBe(false);
  });

  it("has no free reroll after round 5, also for a player who holds their capital", () => {
    const s = state();
    s.round = 6;
    expect(rerollInfo(s, P1, config)).toEqual({ nextCost: 2, freeLeft: 0, used: 0 });
    expect(rerollMarket(s, P1, config).ok).toBe(false);
    s.round = 5;
    const free = rerollMarket(s, P1, config);
    expect(free.ok && free.cost).toBe(0);
  });

  it("resets the reroll prices every round", () => {
    const s = state();
    s.round = 6;
    s.cards![P1]!.bank = 20;
    const r = rerollMarket(s, P1, config);
    if (!r.ok) throw new Error(r.error);
    expect(rerollInfo(r.nextState, P1, config).nextCost).toBe(4);
    const { nextState } = resolveTurn(r.nextState, {}, config, 5);
    expect(nextState.cards![P1]!.rerolls).toBeUndefined();
    expect(rerollInfo(nextState, P1, config).nextCost).toBe(2);
  });

  it("validates the reroll settings", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, rerollCosts: [] }).map((e) => e.field)).toEqual(["rerollCosts"]);
    expect(validateConfig({ ...DEFAULT_CONFIG, freeRerollRounds: -1 }).map((e) => e.field)).toEqual(["freeRerollRounds"]);
    expect(validateConfig({ ...DEFAULT_CONFIG, cardProductionPerPlanet: 2.5 }).map((e) => e.field)).toEqual(["cardProductionPerPlanet"]);
    expect(validateConfig({ ...DEFAULT_CONFIG })).toEqual([]);
  });
});

describe("skirmishes and Stealth (DDR-009 §2)", () => {
  it("are on by default in every preset", () => {
    expect(DEFAULT_CONFIG.crossingFleets).toBe("skirmish");
    expect(NEW_RULES.crossingFleets).toBe("skirmish");
    expect(CLASSIC_RULES.crossingFleets).toBe("skirmish");
    for (const [name, preset] of Object.entries(MODE_PRESETS)) {
      expect({ ...DEFAULT_CONFIG, ...preset }.crossingFleets, name).toBe("skirmish");
    }
  });

  /** P1 sends from c4 to e0 while P2 sends from e0 to c4: they cross on one route */
  const crossing = (stealth: boolean) => {
    const s = state(stealth ? ["stealth"] : []);
    s.planets.c4!.forces = 6;
    s.planets.e0!.forces = 6;
    const orders: Record<string, Order[]> = {
      [P1]: [send("c4", "e0", 5), ...(stealth ? [play("stealth", { stealth: "c4>e0" })] : [])],
      [P2]: [send("e0", "c4", 5, P2)],
    };
    return resolveTurn(s, orders, config, 13);
  };

  it("a Stealth fleet skips the skirmish but still fights at its destination", () => {
    expect(crossing(false).events.some((e) => e.type === "SPACE_SKIRMISH")).toBe(true);
    const r = crossing(true);
    expect(r.events.some((e) => e.type === "SPACE_SKIRMISH")).toBe(false);
    const battles = r.events.filter((e) => e.type === "BATTLE_RESOLVED");
    expect(battles.map((e) => e.planetId).sort()).toEqual(["c4", "e0"]);
    expect(battles.find((e) => e.planetId === "e0")!.data!.attackingForces).toBe(5);
  });

  it("needs an own Move of this round and does not bend the routes", () => {
    const s = state(["stealth"]);
    expect(validateOrders(s, P1, [play("stealth", { stealth: "c4>e0" })], config).rejectedOrders[0]!.reason).toContain("Move orders");
    // c0 → e0 is no route: the move is rejected, so the Stealth has nothing to attach to
    const v = validateOrders(s, P1, [send("c0", "e0", 3), play("stealth", { stealth: "c0>e0" })], config);
    expect(v.rejectedOrders).toHaveLength(2);
  });

  it("does not turn skirmishes off for other fleets, and keeps the flag over a long route", () => {
    const s = state(["stealth"]);
    s.routes = s.routes.map((r) => ({ ...r, distance: (r.from === "c4" && r.to === "e0") || (r.from === "e0" && r.to === "c4") ? 3 : 1 }));
    const r1 = resolveTurn(s, { [P1]: [send("c4", "e0", 4), play("stealth", { stealth: "c4>e0" }), send("c3", "c2", 2)] }, config, 2);
    const fleets = r1.nextState.fleets;
    expect(fleets.find((f) => f.to === "e0")!.stealth).toBe(true);
    // An enemy fleet launched next round meets it in transit: still no skirmish
    const r2 = resolveTurn(r1.nextState, { [P2]: [send("e0", "c4", 5, P2)] }, config, 3);
    expect(r2.events.some((e) => e.type === "SPACE_SKIRMISH")).toBe(false);
    expect(r2.nextState.fleets.find((f) => f.ownerId === P1)!.stealth).toBe(true);
  });
});

describe("deterministic simultaneous resolution", () => {
  it("gives the same result for the same input, whatever order the players' orders come in", () => {
    const s = state(["supply", "stealth", "fortify"], ["supply", "strike"]);
    const p1 = [send("c4", "e0", 5), play("stealth", { stealth: "c4>e0" }), play("supply", { produce: "c0" }), muster("c1")];
    const p2 = [send("e0", "c4", 6, P2), play("strike", { assault: "c4" }, undefined, P2), play("supply", { produce: "e0" }, undefined, P2)];
    const a = resolveTurn(s, { [P1]: p1, [P2]: p2 }, config, 77);
    const b = resolveTurn(structuredClone(s), { [P2]: p2, [P1]: p1 }, config, 77);
    expect(b).toEqual(a);
  });

  it("deals a Command Deck game with the new deck and a Supply in every first hand", () => {
    const st = createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 9 } as GameConfig);
    for (const c of Object.values(st.cards!)) {
      expect(c.hand).toContain("supply");
      expect(c.hand.length + c.draw.length).toBe(16);
      expect(c.offers).toHaveLength(3);
    }
  });
});
