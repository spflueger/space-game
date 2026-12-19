import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { getPlayerView } from "./view.js";
import { capitalOf, relocationRoundsLeft } from "./capital.js";
import { rerollInfo, rerollMarket } from "./market.js";
import { rerollCost } from "./cards.js";
import { CAPITAL_CAPTURE_REWARD, CAPITAL_RELOCATION_COST, DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/**
 * Warp movement and capital mechanics in the engine (SPEC §3.11, §4): Warp routes, the one-time
 * capital capture reward, capital relocation, and that the Sprint 2 market rules stay as they are.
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
  capitalProductionRadius: 1,
} as GameConfig;

const cards = (bank = 0, hand: string[] = []): PlayerCards => ({
  draw: Array<string>(12).fill("supply"),
  hand,
  discard: [],
  bank,
  offers: ["courier", "foundry", "mercenaryContract"],
  market: ["raider", "raider", "assemblyLine", "strikeWing"],
  extraDraw: 0,
});

/**
 * P1: capital c0 - c1 - c2, with the dead end w0 (a Warp planet) at c1.
 * P2: capital e0 - e1, with the dead end w1 (a Warp planet) at e1. c2 - e1 joins the two sides.
 * A Warp route links w0 and w1.
 */
function state(bank1 = 0, bank2 = 0, hand1: string[] = []): GameState {
  const owner: Record<string, string | null> = { c0: P1, c1: P1, c2: P1, w0: P1, e0: P2, e1: P2, w1: P2 };
  const planets: GameState["planets"] = {};
  for (const [id, ownerId] of Object.entries(owner)) {
    planets[id] = { id, name: id.toUpperCase(), ownerId, forces: 10, productionRate: 1, ...(id.startsWith("w") ? { warp: true as const } : {}) };
  }
  const links: [string, string][] = [
    ["c0", "c1"],
    ["c1", "c2"],
    ["c1", "w0"],
    ["c2", "e1"],
    ["e1", "e0"],
    ["e1", "w1"],
  ];
  const routes: GameState["routes"] = links.flatMap(([a, b]) => [
    { from: a, to: b, distance: 1 },
    { from: b, to: a, distance: 1 },
  ]);
  routes.push({ from: "w0", to: "w1", distance: 1, warp: true }, { from: "w1", to: "w0", distance: 1, warp: true });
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
    cards: { [P1]: cards(bank1, hand1), [P2]: cards(bank2) },
  };
}

const send = (from: string, to: string, forces: number, playerId = P1): Order => ({
  type: "SEND_FORCES",
  playerId,
  planetId: from,
  toPlanetId: to,
  forces,
});
const relocate = (planetId: string, playerId = P1): Order => ({ type: "RELOCATE_CAPITAL", playerId, planetId });

describe("Warp routes in movement and combat", () => {
  it("a Warp move costs one normal Move action", () => {
    const s = state();
    const fixed = { ...config, actionBudgetMode: "fixed", fixedActions: 1 } as GameConfig;
    const v = validateOrders(s, P1, [send("w0", "w1", 5), send("c1", "c2", 1)], fixed);
    expect(v.acceptedOrders).toEqual([send("w0", "w1", 5)]);
    expect(v.rejectedOrders[0]!.reason).toContain("Action budget exceeded");
  });

  it("jumps to an enemy Warp planet and fights the normal destination battle there", () => {
    const s = state();
    s.planets.w0!.forces = 30;
    const r = resolveTurn(s, { [P1]: [send("w0", "w1", 25)] }, config, 5);
    expect(r.events.find((e) => e.type === "FLEET_DEPARTED")!.data!.to).toBe("w1");
    const battle = r.events.find((e) => e.type === "BATTLE_RESOLVED" && e.planetId === "w1");
    expect(battle?.data?.attackingForces).toBe(25);
    expect(battle?.data?.origins).toEqual({ w0: 25 });
  });

  it("reaches neutral and friendly Warp planets too: occupation and reinforcement as usual", () => {
    const neutral = state();
    neutral.planets.w1!.ownerId = null;
    neutral.planets.w1!.forces = 0;
    const r1 = resolveTurn(neutral, { [P1]: [send("w0", "w1", 4)] }, config, 1);
    expect(r1.nextState.planets.w1!.ownerId).toBe(P1);
    const friendly = state();
    friendly.planets.w1!.ownerId = P1;
    const r2 = resolveTurn(friendly, { [P1]: [send("w0", "w1", 4)] }, config, 1);
    expect(r2.events.some((e) => e.type === "REINFORCEMENTS_ARRIVED" && e.planetId === "w1")).toBe(true);
    expect(r2.nextState.planets.w1!.forces).toBe(14);
  });

  it("needs the Warp planet it starts from: no Warp from an enemy planet, no retreat over a Warp route", () => {
    const s = state();
    expect(validateOrders(s, P2, [send("w0", "w1", 1, P2)], config).rejectedOrders[0]!.reason).toContain("does not own");
    // A landed P1 force besieging w1 cannot leave over the Warp route
    s.sieges = { w1: { landed: { [P1]: 4 }, rotation: [P1], nextStart: 0 } };
    const retreat: Order = { type: "RETREAT", playerId: P1, planetId: "w1", toPlanetId: "w0" };
    expect(validateOrders(s, P1, [retreat], config).rejectedOrders[0]!.reason).toBe("A Warp route can only be used from a Warp planet you control");
    // A Warp-flagged route from a planet that is not a Warp planet is refused as well
    s.routes.push({ from: "c2", to: "w1", distance: 1, warp: true });
    expect(validateOrders(s, P1, [send("c2", "w1", 1)], config).rejectedOrders[0]!.reason).toContain("Warp planet you control");
  });

  /** Both players jump over the same Warp route at once */
  const crossing = (stealth: boolean) => {
    const s = state(0, 0, stealth ? ["reconDrone"] : []);
    const p1: Order[] = [send("w0", "w1", 6)];
    if (stealth) p1.push({ type: "PLAY_CARD", playerId: P1, planetId: "", cardId: "reconDrone", targets: { stealth: "w0>w1" }, mode: "secondary" });
    return resolveTurn(s, { [P1]: p1, [P2]: [send("w1", "w0", 6, P2)] }, config, 21);
  };

  it("crossing fleets on a Warp route skirmish; a Stealth fleet bypasses the skirmish", () => {
    const plain = crossing(false);
    const skirmish = plain.events.find((e) => e.type === "SPACE_SKIRMISH");
    expect(skirmish).toBeDefined();
    expect([skirmish!.data!.a, skirmish!.data!.b].map((x) => (x as { from: string }).from).sort()).toEqual(["w0", "w1"]);
    const hidden = crossing(true);
    expect(hidden.events.some((e) => e.type === "SPACE_SKIRMISH")).toBe(false);
    expect(hidden.events.find((e) => e.type === "BATTLE_RESOLVED" && e.planetId === "w1")?.data?.attackingForces).toBe(6);
  });

  it("does not extend the capital's production network", () => {
    const s = state();
    // w1 is P1's and one Warp step from w0, but not a normal neighbour of the capital's network
    s.planets.w1!.ownerId = P1;
    const view = getPlayerView(s, P1, config);
    expect(view.network!.base).toEqual(["c0", "c1"]);
  });
});

describe("capital capture reward", () => {
  /** P1 takes P2's capital e0 with an overwhelming force from e1 */
  const takeCapital = (s: GameState, seed = 3) => {
    s.planets.e1!.ownerId = P1;
    s.planets.e1!.forces = 60;
    s.planets.e0!.forces = 1;
    return resolveTurn(s, { [P1]: [send("e1", "e0", 59)] }, config, seed);
  };

  it(`pays ${CAPITAL_CAPTURE_REWARD} Credits once for an opposing active capital`, () => {
    const r = takeCapital(state(0, 0));
    expect(r.nextState.planets.e0!.ownerId).toBe(P1);
    const event = r.events.find((e) => e.type === "CAPITAL_CAPTURED")!;
    expect(event.playerId).toBe(P1);
    expect(event.data).toMatchObject({ victimId: P2, credits: CAPITAL_CAPTURE_REWARD, visibleTo: [P1, P2] });
    // The refill keeps the bank: the reward is there for the next round's buys
    expect(r.nextState.cards![P1]!.bank).toBe(CAPITAL_CAPTURE_REWARD);
    expect(r.nextState.players[P2]!.capitalRewardClaimed).toBe(true);
  });

  it("keeps the reward for the next round with creditsExpire, but not older Credits (DDR-010 §10)", () => {
    const s = state(3, 0);
    s.planets.e1!.ownerId = P1;
    s.planets.e1!.forces = 60;
    s.planets.e0!.forces = 1;
    const r = resolveTurn(s, { [P1]: [send("e1", "e0", 59)] }, { ...config, creditsExpire: true } as GameConfig, 3);
    expect(r.nextState.cards![P1]!.bank).toBe(CAPITAL_CAPTURE_REWARD);
  });

  it("never pays again for the same owner: not after a recapture, not after a relocation", () => {
    const first = takeCapital(state()).nextState;
    // P2 takes e0 back, P1 takes it again
    first.planets.e0!.ownerId = P2;
    first.planets.e0!.forces = 1;
    first.planets.e1!.forces = 60;
    const again = resolveTurn(first, { [P1]: [send("e1", "e0", 50)] }, config, 4);
    expect(again.nextState.planets.e0!.ownerId).toBe(P1);
    expect(again.events.some((e) => e.type === "CAPITAL_CAPTURED")).toBe(false);
    expect(again.nextState.cards![P1]!.bank).toBe(CAPITAL_CAPTURE_REWARD);
    // P2's relocated capital is the same owner: no second reward
    const moved = state();
    moved.players[P2] = { ...moved.players[P2]!, capitalPlanetId: "w1", capitalRewardClaimed: true };
    moved.planets.w0!.forces = 60;
    moved.planets.w1!.forces = 1;
    const r = resolveTurn(moved, { [P1]: [send("w0", "w1", 50)] }, config, 6);
    expect(r.nextState.planets.w1!.ownerId).toBe(P1);
    expect(r.events.some((e) => e.type === "CAPITAL_CAPTURED")).toBe(false);
  });

  it("follows the active capital: a relocated capital pays, the old home does not", () => {
    const s = state();
    s.players[P2] = { ...s.players[P2]!, capitalPlanetId: "w1" };
    s.planets.w0!.forces = 60;
    s.planets.w1!.forces = 1;
    const r = resolveTurn(s, { [P1]: [send("w0", "w1", 50)] }, config, 6);
    expect(r.events.find((e) => e.type === "CAPITAL_CAPTURED")?.planetId).toBe("w1");
    const home = takeCapital((() => {
      const t = state();
      t.players[P2] = { ...t.players[P2]!, capitalPlanetId: "w1" };
      return t;
    })());
    expect(home.nextState.planets.e0!.ownerId).toBe(P1);
    expect(home.events.some((e) => e.type === "CAPITAL_CAPTURED")).toBe(false);
  });

  it("pays nothing without the Command Deck (no Credits) and nothing for an ordinary planet", () => {
    const plainConfig = { ...config, cardMode: "off" } as GameConfig;
    const s = state();
    delete s.cards;
    s.planets.e1!.ownerId = P1;
    s.planets.e1!.forces = 60;
    s.planets.e0!.forces = 1;
    const r = resolveTurn(s, { [P1]: [send("e1", "e0", 59)] }, plainConfig, 3);
    expect(r.nextState.planets.e0!.ownerId).toBe(P1);
    expect(r.events.some((e) => e.type === "CAPITAL_CAPTURED")).toBe(false);
    expect(r.nextState.players[P2]!.capitalRewardClaimed).toBeUndefined();
    const ordinary = state();
    ordinary.planets.c2!.forces = 60;
    ordinary.planets.e1!.forces = 1;
    const o = resolveTurn(ordinary, { [P1]: [send("c2", "e1", 50)] }, config, 3);
    expect(o.nextState.planets.e1!.ownerId).toBe(P1);
    expect(o.events.some((e) => e.type === "CAPITAL_CAPTURED")).toBe(false);
  });

  it("is resolved deterministically, whatever order the players' orders arrive in", () => {
    const s = state();
    s.planets.e1!.ownerId = P1;
    s.planets.e1!.forces = 60;
    s.planets.e0!.forces = 3;
    const p1 = [send("e1", "e0", 40)];
    const p2 = [send("e0", "e1", 2, P2)];
    const a = resolveTurn(s, { [P1]: p1, [P2]: p2 }, config, 8);
    const b = resolveTurn(structuredClone(s), { [P2]: p2, [P1]: p1 }, config, 8);
    expect(b).toEqual(a);
  });
});

describe("capital relocation", () => {
  it(`costs ${CAPITAL_RELOCATION_COST} Credits and no action, to an own planet only`, () => {
    const s = state(CAPITAL_RELOCATION_COST);
    const fixed = { ...config, actionBudgetMode: "fixed", fixedActions: 1 } as GameConfig;
    const ok = validateOrders(s, P1, [relocate("c2"), send("c1", "c2", 1)], fixed);
    expect(ok.rejectedOrders).toEqual([]);
    const reason = (orders: Order[], st = s, cfg = config) => validateOrders(st, P1, orders, cfg).rejectedOrders[0]?.reason;
    expect(reason([relocate("e1")])).toBe("A capital can only move to a planet you control");
    expect(reason([relocate("c0")])).toBe("C0 is already your capital");
    expect(reason([relocate("c2"), relocate("c1")])).toBe("Only one capital relocation can be pending at a time");
    expect(reason([relocate("c2")], state(CAPITAL_RELOCATION_COST - 1))).toContain(`costs ${CAPITAL_RELOCATION_COST} Credits`);
    // Buys share the same Credits: a relocation and a buy must both be paid
    expect(reason([relocate("c2"), { type: "BUY_CARD", playerId: P1, planetId: "", cardId: "courier" }])).toContain("costs");
    const pending = state(50);
    pending.players[P1] = { ...pending.players[P1]!, capitalRelocation: { planetId: "c1", orderedRound: 2, activatesAfterRound: 4 } };
    expect(reason([relocate("c2")], pending)).toBe("Only one capital relocation can be pending at a time");
    const noCards = { ...config, cardMode: "off" } as GameConfig;
    expect(reason([relocate("c2")], state(), noCards)).toContain("Command Deck");
  });

  it("takes effect after exactly two full rounds; the old capital keeps its network until then", () => {
    let s = state(CAPITAL_RELOCATION_COST + 3);
    // Ordered in round 3
    let r = resolveTurn(s, { [P1]: [relocate("c2")] }, config, 1);
    expect(r.nextState.cards![P1]!.bank).toBe(3);
    expect(r.nextState.players[P1]!.capitalRelocation).toEqual({ planetId: "c2", orderedRound: 3, activatesAfterRound: 5 });
    expect(capitalOf(r.nextState.players[P1])).toBe("c0");
    expect(r.events.find((e) => e.type === "CAPITAL_RELOCATION_ORDERED")?.data?.visibleTo).toEqual([P1]);
    s = r.nextState;
    expect(relocationRoundsLeft(s.players[P1]!.capitalRelocation!, s.round)).toBe(2);
    // Round 4 completes: still the old capital, its network still produces
    expect(getPlayerView(s, P1, config).network!.base).toEqual(["c0", "c1"]);
    r = resolveTurn(s, {}, config, 2);
    expect(capitalOf(r.nextState.players[P1])).toBe("c0");
    s = r.nextState;
    expect(relocationRoundsLeft(s.players[P1]!.capitalRelocation!, s.round)).toBe(1);
    // Round 5 completes: the capital moves, and with it the production centre
    const before = { ...s.planets };
    r = resolveTurn(s, {}, config, 3);
    // Round 5's production still came from the old capital's network
    expect(r.nextState.planets.c0!.forces).toBe(before.c0!.forces + 1);
    expect(r.nextState.planets.c2!.forces).toBe(before.c2!.forces);
    expect(r.nextState.players[P1]!.capitalPlanetId).toBe("c2");
    expect(r.nextState.players[P1]!.capitalRelocation).toBeUndefined();
    expect(r.events.find((e) => e.type === "CAPITAL_RELOCATED")?.data).toMatchObject({ from: "c0", to: "c2" });
    s = r.nextState;
    // Round 6: one active capital, the network is around c2 (radius 1 over normal routes)
    expect(capitalOf(s.players[P1])).toBe("c2");
    expect(getPlayerView(s, P1, config).network!.base).toEqual(["c1", "c2"]);
    const after = resolveTurn(s, {}, config, 4).nextState;
    expect(after.planets.c2!.forces).toBe(s.planets.c2!.forces + 1);
    expect(after.planets.c0!.forces).toBe(s.planets.c0!.forces);
  });

  it("is cancelled without refund when the destination is lost, and checks ownership again at the end", () => {
    let s = state(CAPITAL_RELOCATION_COST);
    s = resolveTurn(s, { [P1]: [relocate("c2")] }, config, 1).nextState;
    // P2 takes c2 in round 4
    s.planets.e1!.forces = 60;
    s.planets.c2!.forces = 1;
    const r = resolveTurn(s, { [P2]: [send("e1", "c2", 50, P2)] }, config, 2);
    expect(r.nextState.planets.c2!.ownerId).toBe(P2);
    expect(r.nextState.players[P1]!.capitalRelocation).toBeUndefined();
    expect(capitalOf(r.nextState.players[P1])).toBe("c0");
    expect(r.nextState.cards![P1]!.bank).toBe(0);
    expect(r.events.find((e) => e.type === "CAPITAL_RELOCATION_CANCELLED")?.data?.visibleTo).toEqual([P1]);
    // A new relocation may be ordered at once (no cooldown)
    const again = { ...r.nextState, cards: { ...r.nextState.cards!, [P1]: { ...r.nextState.cards![P1]!, bank: 10 } } };
    expect(validateOrders(again, P1, [relocate("c1")], config).rejectedOrders).toEqual([]);
  });

  it("moves to the old home again without leaving a second capital, and carries a Capital Boost Beacon", () => {
    const s = state();
    s.players[P1] = { ...s.players[P1]!, capitalPlanetId: "c2", capitalRelocation: { planetId: "c0", orderedRound: 1, activatesAfterRound: 3 } };
    s.beacons = { [P1]: { cardId: "productionBeacon", mode: "capital", planetId: "c2", roundsLeft: 2 } };
    const r = resolveTurn(s, {}, config, 1);
    const p1 = r.nextState.players[P1]!;
    expect(p1.capitalPlanetId).toBeUndefined();
    expect(capitalOf(p1)).toBe("c0");
    expect(r.nextState.beacons?.[P1]?.planetId).toBe("c0");
  });

  it("stays hidden from other players", () => {
    const s = state();
    s.players[P2] = { ...s.players[P2]!, capitalPlanetId: "e1", capitalRelocation: { planetId: "w1", orderedRound: 3, activatesAfterRound: 5 } };
    const seen = getPlayerView(s, P1, config).players[P2]!;
    expect(seen.capitalPlanetId).toBeUndefined();
    expect(seen.capitalRelocation).toBeUndefined();
    expect(getPlayerView(s, P2, config).players[P2]!.capitalRelocation?.planetId).toBe("w1");
  });
});

describe("Sprint 2 market rules stay intact with capitals", () => {
  it("one free reroll in rounds 1–5, then 2, 4, 8, 16, 16 …; the price resets every round", () => {
    const costs = config.rerollCosts;
    expect([0, 1, 2].map((n) => rerollCost(3, n, config.freeRerollRounds, costs))).toEqual([0, 2, 4]);
    expect([0, 1, 2, 3, 4, 5].map((n) => rerollCost(6, n, config.freeRerollRounds, costs))).toEqual([2, 4, 8, 16, 16, 16]);
    let s = state(40);
    s.round = 6;
    const rolled = rerollMarket(s, P1, config);
    if (!rolled.ok) throw new Error(rolled.error);
    expect(rolled.cost).toBe(2);
    s = rolled.nextState;
    expect(rerollInfo(s, P1, config).nextCost).toBe(4);
    const next = resolveTurn(s, {}, config, 1).nextState;
    expect(rerollInfo(next, P1, config)).toEqual({ nextCost: 2, freeLeft: 0, used: 0 });
    expect(next.cards![P1]!.offers).toHaveLength(config.marketOffers);
  });

  it("holding, capturing or relocating a capital never adds a free reroll", () => {
    const s = state(40);
    s.round = 7;
    s.players[P1] = { ...s.players[P1]!, capitalPlanetId: "c2", capitalRelocation: { planetId: "c1", orderedRound: 6, activatesAfterRound: 8 } };
    s.planets.e0!.ownerId = P1;
    expect(rerollInfo(s, P1, config)).toEqual({ nextCost: 2, freeLeft: 0, used: 0 });
  });
});
