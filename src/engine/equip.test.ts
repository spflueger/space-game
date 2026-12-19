import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { equipmentViews, getPlayerView } from "./view.js";
import { filterEventsForPlayer } from "./log.js";
import { resolveBattle, riskRoll } from "./combat.js";
import { duel, duelExchange, resolvePlanetBattle } from "./siege.js";
import { CARDS, cardText } from "./cards.js";
import { EQUIP_EFFECTS, equipText } from "./equip.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order, PlayerCards } from "../types.js";

/** Equip cards (DDR-007 §1–§3, §5). */
describe("equip cards (DDR-007)", () => {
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
    // No capitals in this fixture: every own planet produces (DDR-009 §5 network off)
    capitalProductionRadius: -1,
    scanRadius: 1,
    sectorBonus: false,
  } as GameConfig;

  const cards = (hand: string[], extra: Partial<PlayerCards> = {}): PlayerCards => ({
    draw: Array<string>(10).fill("supply"),
    hand,
    discard: [],
    bank: 0,
    offers: [],
    market: [],
    extraDraw: 0,
    ...extra,
  });

  /** a — b — c — d in a line; player-1 owns a and b, player-2 owns c and d */
  const state = (): GameState => ({
    round: 3,
    turn: 3,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-1", forces: 4, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-2", forces: 20, productionRate: 1 },
      d: { id: "d", name: "D", ownerId: "player-2", forces: 5, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
      { from: "b", to: "c", distance: 1 },
      { from: "c", to: "b", distance: 1 },
      { from: "c", to: "d", distance: 1 },
      { from: "d", to: "c", distance: 1 },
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
      "player-1": cards(["laserTower", "longRangeScanner", "autoFactory", "trade", "supply"]),
      "player-2": cards(["trade", "trade", "supply", "supply", "supply"]),
    },
  });

  const equip = (cardId: string, planetId: string, playerId = "player-1"): Order => ({
    type: "PLAY_CARD",
    playerId,
    planetId,
    cardId,
    targets: { equip: planetId },
  });
  const send = (from: string, to: string, forces: number, playerId = "player-2"): Order => ({
    type: "SEND_FORCES",
    playerId,
    planetId: from,
    toPlanetId: to,
    forces,
  });

  /** Copies of a card in a player's hand, draw and discard pile */
  const copies = (st: GameState, cardId: string, playerId = "player-1"): number => {
    const pc = st.cards![playerId]!;
    return [...pc.hand, ...pc.draw, ...pc.discard].filter((c) => c === cardId).length;
  };

  it("has seven equip cards with a destruction type (DDR-010 §4), a known effect and text", () => {
    const equips = Object.values(CARDS).filter((c) => c.equip);
    expect(Object.fromEntries(equips.map((c) => [c.id, c.equip!.destroy]))).toEqual({
      autoFactory: "planetLost",
      laserTower: "lives",
      longRangeScanner: "planetLost",
      miningStation: "planetLost",
      planetaryFortress: "lives",
      shieldGenerator: "lives",
      shipyard: "attacked",
    });
    for (const c of equips) {
      if (c.equip!.destroy === "lives") {
        expect(c.equip!.lives).toBeGreaterThanOrEqual(2);
        expect(c.equip!.lives).toBeLessThanOrEqual(6);
      } else expect(c.equip!.lives).toBeUndefined();
      expect(EQUIP_EFFECTS[c.equip!.effect]).toBeDefined();
      expect(c.effects).toEqual({ equip: 1 });
    }
    expect(equipText("laserTower")).toBe("Equip: Defender's edge · 4 lives · 4 rounds");
    expect(equipText("shieldGenerator")).toBe("Equip: Shield · 3 lives · 4 rounds");
    expect(equipText("shipyard")).toBe("Equip: +2 units per round · destroyed when attacked · 4 rounds");
    // No round limit: stays until the planet is lost (2026-12-19)
    expect(cardText("longRangeScanner")).toBe("Equip: Scan +1 range · lost with the planet");
    expect(cardText("autoFactory")).toBe("Equip: +1 unit per round · lost with the planet");
    expect(cardText("raider")).toBe("Assault 1 · Credits 1");
  });

  it("validates: own planet only, at most one per planet (also within one round)", () => {
    const s = state();
    const v = validateOrders(s, "player-1", [equip("laserTower", "a"), equip("autoFactory", "a"), equip("longRangeScanner", "c")], config);
    expect(v.acceptedOrders).toHaveLength(1);
    expect(v.rejectedOrders.map((r) => r.reason)).toEqual([
      "Autofactory: A already has equipment (at most 1 per planet)",
      "Long-range Scanner: Equip needs one of your planets",
    ]);
    s.equipment = { b: { cardId: "autoFactory", ownerId: "player-1", lives: 3, roundsLeft: 2 } };
    const v2 = validateOrders(s, "player-1", [equip("laserTower", "b")], config);
    expect(v2.rejectedOrders[0]!.reason).toContain("B already has equipment");
  });

  it("lies on the planet out of hand, draw and discard; leaves to the discard pile when its rounds run out", () => {
    let s = state();
    const before = JSON.stringify(s);
    let r = resolveTurn(s, { "player-1": [equip("laserTower", "a")] }, config);
    expect(JSON.stringify(s)).toBe(before); // pure
    s = r.nextState;
    expect(s.equipment?.a).toEqual({ cardId: "laserTower", ownerId: "player-1", lives: 4, roundsLeft: 3 });
    const pc = s.cards!["player-1"]!;
    expect([...pc.hand, ...pc.draw, ...pc.discard]).not.toContain("laserTower");
    expect(getPlayerView(s, "player-1", config).cards!.equipped).toEqual([
      { planetId: "a", cardId: "laserTower", ownerId: "player-1", lives: 4, roundsLeft: 3 },
    ]);
    // 4 rounds in all: the round it was played and 3 more
    for (let i = 0; i < 3; i++) {
      expect(s.equipment?.a).toBeDefined();
      r = resolveTurn(s, {}, config);
      s = r.nextState;
    }
    expect(s.equipment).toBeUndefined();
    expect(s.cards!["player-1"]!.discard).toContain("laserTower");
    const removed = r.events.find((e) => e.type === "EQUIP_REMOVED")!;
    expect(removed.data).toMatchObject({ cardId: "laserTower", reason: "rounds" });
    expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "EQUIP_REMOVED")).toBe(false);
  });

  it("lives: takes the hits on the defender first, then is destroyed for good when its lives are gone", () => {
    const s = state();
    s.planets.b!.forces = 3;
    s.equipment = { b: { cardId: "laserTower", ownerId: "player-1", lives: 3, roundsLeft: 3 } };
    // 20 attackers against 3 defenders and 3 lives: all 6 hits are needed to take B
    const r = resolveTurn(s, { "player-2": [send("c", "b", 19)] }, config);
    const battle = r.events.find((e) => e.type === "BATTLE_RESOLVED")!;
    expect(battle.data!.defenderLosses).toBe(3);
    expect(r.nextState.planets.b!.ownerId).toBe("player-2");
    const destroyed = r.events.find((e) => e.type === "EQUIP_DESTROYED")!;
    expect(destroyed.data).toMatchObject({ cardId: "laserTower", absorbed: 3, livesLeft: 0, reason: "lives" });
    // The attacker learns about the hits on it, an uninvolved player would not
    expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "EQUIP_DESTROYED")).toBe(true);
    expect(r.nextState.equipment).toBeUndefined();
    expect(copies(r.nextState, "laserTower")).toBe(copies(s, "laserTower")); // only the hand copy
  });

  it("lives: keeps its remaining lives after a held battle, is destroyed when the planet is lost", () => {
    const s = state();
    s.planets.b!.forces = 1;
    s.equipment = { b: { cardId: "laserTower", ownerId: "player-1", lives: 6, roundsLeft: 3 } };
    // A held defence: 1 attacker against 1 defender with 6 lives
    const held = resolveTurn(s, { "player-2": [send("c", "b", 1)] }, config);
    expect(held.nextState.planets.b!.ownerId).toBe("player-1");
    const left = held.nextState.equipment?.b;
    expect(left).toBeDefined();
    expect(left!.lives).toBeLessThanOrEqual(6);
    expect(left!.roundsLeft).toBe(2);
    expect(s.equipment.b!.lives).toBe(6); // the input state is untouched

    // Conquered with a big wave before the lives run out: destroyed, out of the game
    const s2 = state();
    s2.planets.b!.forces = 0;
    s2.equipment = { b: { cardId: "laserTower", ownerId: "player-1", lives: 4, roundsLeft: 3 } };
    const lost = resolveTurn(s2, { "player-2": [send("c", "b", 9)] }, config);
    expect(lost.nextState.planets.b!.ownerId).toBe("player-2");
    expect(lost.nextState.equipment).toBeUndefined();
    expect(copies(lost.nextState, "laserTower")).toBe(copies(s2, "laserTower"));
  });

  it("planetLost: takes no hits and survives a held battle, is destroyed for good on a conquest", () => {
    const s = state();
    s.planets.b!.forces = 3;
    s.equipment = { b: { cardId: "longRangeScanner", ownerId: "player-1", lives: 0, roundsLeft: 3 } };
    const held = resolveTurn(s, { "player-2": [send("c", "b", 1)] }, config);
    expect(held.nextState.planets.b!.ownerId).toBe("player-1");
    expect(held.nextState.equipment?.b).toEqual({ cardId: "longRangeScanner", ownerId: "player-1", lives: 0, roundsLeft: 2 });
    expect(held.events.some((e) => e.type === "EQUIP_HIT" || e.type === "EQUIP_DESTROYED")).toBe(false);

    const s2 = state();
    s2.planets.b!.forces = 0;
    s2.equipment = { b: { cardId: "longRangeScanner", ownerId: "player-1", lives: 0, roundsLeft: 3 } };
    const lost = resolveTurn(s2, { "player-2": [send("c", "b", 5)] }, config);
    expect(lost.nextState.planets.b!.ownerId).toBe("player-2");
    expect(lost.nextState.equipment).toBeUndefined();
    // Not back in the deck: the copy in the hand is the only one
    expect(copies(lost.nextState, "longRangeScanner")).toBe(copies(s2, "longRangeScanner"));
    const removed = lost.events.find((e) => e.type === "EQUIP_REMOVED")!;
    expect(removed.data).toMatchObject({ reason: "owner" });
    expect(removed.description).toContain("destroyed");
  });

  it("planetLost: its rounds run out to the discard pile", () => {
    const s = state();
    s.equipment = { b: { cardId: "autoFactory", ownerId: "player-1", lives: 0, roundsLeft: 1 } };
    const r = resolveTurn(s, {}, config);
    expect(r.nextState.equipment).toBeUndefined();
    expect(r.nextState.cards!["player-1"]!.discard.filter((c) => c === "autoFactory")).toHaveLength(2); // + the hand copy
    expect(r.events.find((e) => e.type === "EQUIP_REMOVED")!.data).toMatchObject({ reason: "rounds" });
  });

  it("works in the Duel model with sieges too", () => {
    const duelConfig = { ...config, combatModel: "duel", exchangesPerRound: 2 } as GameConfig;
    const s = state();
    s.planets.b!.forces = 2;
    s.equipment = { b: { cardId: "laserTower", ownerId: "player-1", lives: 4, roundsLeft: 3 } };
    const r = resolveTurn(s, { "player-2": [send("c", "b", 4)] }, duelConfig);
    const battle = r.events.find((e) => e.type === "BATTLE_RESOLVED")!;
    const hit = r.events.find((e) => e.type === "EQUIP_HIT" || e.type === "EQUIP_DESTROYED");
    const absorbed = (hit?.data?.absorbed as number | undefined) ?? 0;
    // Every hit on the defender went to the equipment first
    if ((battle.data!.defenderLosses as number) > 0) expect(absorbed).toBe(4);
    expect(r.nextState.equipment?.b?.lives ?? 0).toBe(4 - absorbed);
  });

  it("Long-range Scanner: the own Scan from its planet reaches 1 route step further", () => {
    const s = state();
    s.equipment = { b: { cardId: "longRangeScanner", ownerId: "player-1", lives: 4, roundsLeft: 3 } };
    const scan: Order = { type: "SCAN", playerId: "player-1", planetId: "b" };
    const r = resolveTurn(s, { "player-1": [scan] }, config);
    expect(Object.keys(r.nextState.scanIntel["player-1"]!.planets!).sort()).toEqual(["a", "b", "c", "d"]);
    expect(r.events.find((e) => e.type === "SCAN_PERFORMED")!.data).toEqual({ radius: 2 });
    // Without it: radius 1 from B
    const plain = resolveTurn(state(), { "player-1": [scan] }, config);
    expect(Object.keys(plain.nextState.scanIntel["player-1"]!.planets!).sort()).toEqual(["a", "b", "c"]);
  });

  it("Autofactory: +1 unit every round while installed (DDR-009 §8), nothing while the planet cannot produce", () => {
    for (let round = 1; round <= 10; round++) {
      const s = { ...state(), round };
      s.equipment = { a: { cardId: "autoFactory", ownerId: "player-1", lives: 3, roundsLeft: 3 } };
      const r = resolveTurn(s, {}, config);
      expect(r.nextState.planets.a!.forces).toBe(10 + 1 + 1);
      expect(r.events.some((e) => e.type === "GENERATE_APPLIED" && e.description.includes("Autofactory"))).toBe(true);
    }
    // Recently conquered: blocked like production
    for (let round = 1; round <= 10; round++) {
      const s = { ...state(), round };
      s.planets.a = { ...s.planets.a!, productionBlockedUntilRound: round };
      s.equipment = { a: { cardId: "autoFactory", ownerId: "player-1", lives: 3, roundsLeft: 3 } };
      expect(resolveTurn(s, {}, config).nextState.planets.a!.forces).toBe(10);
    }
  });

  it("is hidden under fog: the owner, live scans, landed attackers and DEV see it", () => {
    const s = state();
    s.equipment = { b: { cardId: "laserTower", ownerId: "player-1", lives: 4, roundsLeft: 3 } };
    expect(getPlayerView(s, "player-1", config).planets.b!.equipment).toMatchObject({ cardId: "laserTower", lives: 4 });
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment).toBeUndefined();
    // Combat intel is a snapshot: no equipment from it
    s.scanIntel["player-2"] = { round: 3, planetForces: {}, planets: { b: { round: 3, forces: 4, ownerId: "player-1", source: "combat" } } };
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment).toBeUndefined();
    s.scanIntel["player-2"] = { round: 3, planetForces: {}, planets: { b: { round: 3, forces: 4, ownerId: "player-1", source: "scan" } } };
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment).toMatchObject({ cardId: "laserTower", roundsLeft: 3 });
    expect(getPlayerView(s, "player-2", config).cards!.equipped).toEqual([]);
    expect(equipmentViews(s)).toHaveLength(1);
  });

  it("stays as last seen after the scan expires, until a new scan (owner 2026-12-19)", () => {
    let s = state();
    s.equipment = { b: { cardId: "autoFactory", ownerId: "player-1", lives: 0 } };
    const scan: Order = { type: "SCAN", playerId: "player-2", planetId: "c" };
    s = resolveTurn(s, { "player-2": [scan] }, config).nextState; // round 3: the scan is live in rounds 4 and 5
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment).toMatchObject({ cardId: "autoFactory" });
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment!.lastSeenRound).toBeUndefined();
    s = resolveTurn(s, {}, config).nextState;
    s = resolveTurn(s, {}, config).nextState; // round 5 resolved: the scan has expired
    expect(s.round).toBe(6);
    const seen = getPlayerView(s, "player-2", config).planets.b!.equipment;
    expect(seen).toEqual({ planetId: "b", cardId: "autoFactory", ownerId: "player-1", lives: 0, lastSeenRound: 5 });
    // Still shown when the card is gone in truth: it is what was last seen
    s.equipment = {};
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment?.lastSeenRound).toBe(5);
    // A new scan shows the planet as it is and forgets the old sighting
    s = resolveTurn(s, { "player-2": [scan] }, config).nextState;
    expect(getPlayerView(s, "player-2", config).planets.b!.equipment).toBeUndefined();
    expect(s.scanIntel["player-2"]!.lastKnownEquipment).toBeUndefined();
    // The owner never sees a last-seen copy of its own equipment
    expect(getPlayerView(s, "player-1", config).planets.b!.equipment).toBeUndefined();
  });

  it("is deterministic", () => {
    const orders = { "player-1": [equip("autoFactory", "b")], "player-2": [send("c", "b", 12)] };
    const a = resolveTurn(state(), orders, config);
    const b = resolveTurn(state(), orders, config);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

/** The battle hooks of DDR-007 §2–§3 in the combat code. */
describe("battle hooks (DDR-007 §2–§3)", () => {
  /** An rng whose dice come from a list, in order */
  const dice = (values: number[]) => {
    let i = 0;
    const next = () => values[i++ % values.length]!;
    return { rollDie: next, int: (_a: number, _b: number) => next(), next: () => 0.1 };
  };

  it("Risk: absorbed hits do not reach the defending units", () => {
    // Attacker 6 6 6, defender 1 1: the defender loses 2 per roll; 3 lives take the first 3 hits
    let lives = 3;
    const absorbDefenderHits = (n: number) => {
      const taken = Math.min(n, lives);
      lives -= taken;
      return n - taken;
    };
    const r = resolveBattle({ playerId: "x", forces: 3 }, { playerId: "y", forces: 2 }, dice([6, 6, 6, 1, 1]), { absorbDefenderHits });
    expect(r.rounds.map((x) => x.defenderLosses)).toEqual([0, 1, 1]);
    expect(lives).toBe(0);
    expect(r.winnerSide).toBe("attacker");
  });

  it("Risk: the defender's edge rolls one extra die and keeps the best ones", () => {
    const r = riskRoll(3, 2, dice([4, 4, 4, 1, 5, 4]), true);
    expect(r.defenderDice).toEqual([5, 4]);
    expect(r.attackerLosses).toBe(2);
    expect(r.defenderLosses).toBe(0);
    expect(riskRoll(3, 2, dice([4, 4, 4, 1, 5, 4])).defenderDice).toEqual([5, 1]);
  });

  it("Duel: a tie is a defender win with the edge, else 50/50", () => {
    expect(duel(1, 6, dice([3, 3]), "big")).toEqual({ bigLoss: 1, singleLoss: 0 });
    expect(duel(1, 6, dice([3, 3]), "single")).toEqual({ bigLoss: 0, singleLoss: 1 });
    expect(duel(1, 6, dice([3, 3]))).toEqual({ bigLoss: 1, singleLoss: 1 });
    // 1 attacker against 3 defenders: the attacker is the small side, a tie costs it its unit
    expect(duelExchange(1, 3, 6, dice([3, 3, 3]), true)).toEqual({ attackerLosses: 1, defenderLosses: 0 });
  });

  it("sieges: hits go to the equipment first, exchange by exchange", () => {
    for (const combatModel of ["duel", "risk"] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        let lives = 2;
        let hits = 0;
        const absorbDefenderHits = (n: number) => {
          hits += n;
          const taken = Math.min(n, lives);
          lives -= taken;
          return n - taken;
        };
        const r = resolvePlanetBattle(
          { ownerId: "y", defenders: 3, siege: { landed: { x: 4 }, rotation: [], nextStart: 0 } },
          { combatModel, dieSides: 6, exchangesPerRound: 2, hooks: { absorbDefenderHits } },
          createRng(seed)
        );
        expect(2 - lives).toBe(Math.min(hits, 2));
        expect(r.defenderLosses).toBe(hits - (2 - lives));
      }
    }
  });
});
