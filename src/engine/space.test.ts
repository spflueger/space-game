import { describe, it, expect } from "vitest";
import { fightSkirmish, resolveCrossingSkirmishes, spaceRiskExchange } from "./space.js";
import { resolveTurn } from "./index.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, CLASSIC_RULES, NEW_RULES, type GameConfig } from "../config.js";
import type { Fleet, GameState, Order, Route } from "../types.js";
import { createRng } from "../utils/prng.js";

/** An rng that plays back fixed values: dice and ints from one queue, `next` from fractions. */
function scriptedRng(ints: number[], fractions: number[] = []) {
  const take = () => {
    const v = ints.shift();
    if (v === undefined) throw new Error("scripted rng ran out of ints");
    return v;
  };
  return {
    int: (min: number, max: number) => Math.max(min, Math.min(max, take())),
    next: () => fractions.shift() ?? 0.99,
    rollDie: take,
  };
}

const routes: Route[] = [
  { from: "a", to: "b", distance: 1 },
  { from: "b", to: "a", distance: 1 },
];
const fleet = (id: string, ownerId: string, from: string, to: string, forces: number, remainingDistance = 1): Fleet => ({
  id,
  ownerId,
  from,
  to,
  forces,
  remainingDistance,
});
const duelOptions = { combatModel: "duel" as const, dieSides: 6, exchangesPerRound: 2 };

describe("space skirmishes (DDR-003 §10)", () => {
  it("Risk in space: up to 2 dice each, no defender advantage, ties 50/50 both or neither", () => {
    expect(spaceRiskExchange(3, 3, scriptedRng([6, 5, 4, 3]))).toEqual({ aLosses: 0, bLosses: 2 });
    expect(spaceRiskExchange(1, 5, scriptedRng([3, 3, 1], [0.2]))).toEqual({ aLosses: 1, bLosses: 1 });
    expect(spaceRiskExchange(1, 5, scriptedRng([3, 3, 1], [0.7]))).toEqual({ aLosses: 0, bLosses: 0 });
  });

  it("stops after exchangesPerRound, or fights until one side is gone with 0", () => {
    const limited = fightSkirmish(20, 20, duelOptions, createRng(3));
    expect(limited.exchanges).toBe(2);
    expect(limited.aLosses).toBeLessThan(20);
    expect(limited.bLosses).toBeLessThan(20);
    for (let seed = 1; seed <= 20; seed++) {
      const full = fightSkirmish(6, 4, { ...duelOptions, exchangesPerRound: 0 }, createRng(seed));
      expect(full.aLosses === 6 || full.bLosses === 4).toBe(true);
    }
  });

  it("only enemy fleets on the same route in opposite directions fight; one player's fleets form one group", () => {
    const fleets = [
      fleet("f1", "red", "a", "b", 3),
      fleet("f2", "red", "a", "b", 2),
      fleet("f3", "blue", "b", "a", 4),
      fleet("f4", "blue", "a", "b", 9), // same direction as red: no fight
      fleet("f5", "red", "b", "a", 7), // red's own fleet the other way: no fight with red
    ];
    const { skirmishes, fleets: after } = resolveCrossingSkirmishes(fleets, routes, duelOptions, createRng(5));
    expect(skirmishes.map((s) => [s.a.playerId, s.a.forces, s.b.playerId, s.b.forces])).toEqual([
      ["blue", 9, "red", 7],
      ["red", 5, "blue", 4],
    ]);
    const total = (ids: string[]) => after.filter((f) => ids.includes(f.id)).reduce((s, f) => s + f.forces, 0);
    const [first, second] = skirmishes;
    expect(total(["f1", "f2"])).toBe(5 - second!.a.losses);
    expect(total(["f3"])).toBe(4 - second!.b.losses);
    expect(total(["f4"])).toBe(9 - first!.a.losses);
    expect(total(["f5"])).toBe(7 - first!.b.losses);
  });

  it("on longer routes fleets meet once, in the round they pass each other", () => {
    const long: Route[] = [
      { from: "a", to: "b", distance: 3 },
      { from: "b", to: "a", distance: 3 },
    ];
    const meet = (redLeft: number, blueLeft: number) =>
      resolveCrossingSkirmishes(
        [fleet("r", "red", "a", "b", 5, redLeft), fleet("u", "blue", "b", "a", 5, blueLeft)],
        long,
        duelOptions,
        createRng(1)
      ).skirmishes.length;
    expect(meet(3, 3)).toBe(0); // 3 apart: they are still apart after the move
    expect(meet(3, 2)).toBe(1); // 2 apart: they meet in the middle
    expect(meet(2, 2)).toBe(1); // 1 apart: they pass each other
    expect(meet(1, 1)).toBe(0); // already passed each other
  });

  it("uses no rng without a skirmish", () => {
    const rng = createRng(9);
    const before = rng.getState();
    resolveCrossingSkirmishes([fleet("r", "red", "a", "b", 5)], routes, duelOptions, rng);
    expect(rng.getState()).toBe(before);
  });
});

describe("crossingFleets in resolveTurn (DDR-003 §10)", () => {
  const state = (): GameState => ({
    round: 1,
    turn: 1,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 20, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 20, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-3", forces: 5, productionRate: 1 },
    },
    routes,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
      "player-3": { id: "player-3", name: "P3", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  });
  const orders: Record<string, Order[]> = {
    "player-1": [{ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "b", forces: 10 }],
    "player-2": [{ type: "SEND_FORCES", playerId: "player-2", planetId: "b", toPlanetId: "a", forces: 10 }],
  };

  it("presets: skirmishes are on in every preset by default (DDR-009 §2)", () => {
    expect(NEW_RULES.crossingFleets).toBe("skirmish");
    expect(CLASSIC_RULES.crossingFleets).toBe("skirmish");
  });

  it("pass: the fleets fly past each other and arrive whole", () => {
    const config = { ...DEFAULT_CONFIG, crossingFleets: "pass" } as GameConfig;
    const { events } = resolveTurn(state(), orders, config, 7);
    expect(events.some((e) => e.type === "SPACE_SKIRMISH")).toBe(false);
    const battles = events.filter((e) => e.type === "BATTLE_RESOLVED");
    expect(battles.map((e) => e.data!.attackingForces)).toEqual([10, 10]);
  });

  it("skirmish: the fleets fight in space first, survivors attack with fewer units, only the two see it", () => {
    const config = { ...DEFAULT_CONFIG, crossingFleets: "skirmish", exchangesPerRound: 2 } as GameConfig;
    const { events } = resolveTurn(state(), orders, config, 7);
    const sk = events.find((e) => e.type === "SPACE_SKIRMISH")!;
    expect(sk).toBeDefined();
    const data = sk.data as { a: { playerId: string; losses: number }; b: { playerId: string; losses: number }; exchanges: number };
    expect(data.exchanges).toBe(2);
    expect(data.a.losses + data.b.losses).toBeGreaterThan(0);
    // The skirmish comes before the planet battles
    const firstBattle = events.findIndex((e) => e.type === "BATTLE_RESOLVED");
    expect(events.indexOf(sk)).toBeLessThan(firstBattle);
    const attackOn = (planetId: string) =>
      events.find((e) => e.type === "BATTLE_RESOLVED" && e.planetId === planetId)?.data?.attackingForces;
    const lossesOf = (playerId: string) => (data.a.playerId === playerId ? data.a.losses : data.b.losses);
    expect(attackOn("b")).toBe(10 - lossesOf("player-1"));
    expect(attackOn("a")).toBe(10 - lossesOf("player-2"));
    expect(filterEventsForPlayer(events, "player-1").some((e) => e.type === "SPACE_SKIRMISH")).toBe(true);
    expect(filterEventsForPlayer(events, "player-2").some((e) => e.type === "SPACE_SKIRMISH")).toBe(true);
    expect(filterEventsForPlayer(events, "player-3").some((e) => e.type === "SPACE_SKIRMISH")).toBe(false);
  });

  it("is deterministic for the same seed", () => {
    const config = { ...DEFAULT_CONFIG, crossingFleets: "skirmish" } as GameConfig;
    expect(resolveTurn(state(), orders, config, 7)).toEqual(resolveTurn(state(), orders, config, 7));
  });
});
