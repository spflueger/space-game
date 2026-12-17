import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { getPlayerView } from "./view.js";
import { riskRoll, resolveBattle } from "./combat.js";
import { duel, duelExchange, duelTie, resolvePlanetBattle } from "./siege.js";
import { handSize, newPlayerCards } from "./cards.js";
import { botOrders } from "../bot/greedy-bot.js";
import { createInitialState } from "../map/index.js";
import {
  CLASSIC_RULES,
  DEFAULT_CONFIG,
  EXPERIMENTAL_DEFAULTS,
  MODE_PRESETS,
  experimentalRulesOn,
  validateConfig,
  type GameConfig,
} from "../config.js";
import { createRng, type Rng } from "../utils/prng.js";
import type { GameState, Order } from "../types.js";

/** Experimental combat and deck parameters (DDR-008). */

/** A bot game of `rounds` rounds; returns every state, for comparing two configs. */
function playGame(config: GameConfig, rounds: number): string {
  let state: GameState = createInitialState(config);
  const rng = createRng(5);
  const trace: string[] = [JSON.stringify(state)];
  for (let r = 0; r < rounds && !state.isGameOver; r++) {
    const orders: Record<string, Order[]> = {};
    for (const p of Object.values(state.players)) {
      if (p.isAlive) orders[p.id] = botOrders(getPlayerView(state, p.id, config), p.id, config, rng);
    }
    const res = resolveTurn(state, orders, config);
    state = res.nextState;
    trace.push(JSON.stringify(res));
  }
  return trace.join("\n");
}

/** The config without the experimental fields: the code paths from before DDR-008. */
function withoutExperimental(config: GameConfig): GameConfig {
  const c: Record<string, unknown> = { ...config };
  for (const k of Object.keys(EXPERIMENTAL_DEFAULTS)) delete c[k];
  return c as unknown as GameConfig;
}

/** An rng whose `int` and `rollDie` values come from a list, in order; `next` is fixed. */
function listRng(values: number[], next = 0.1): Pick<Rng, "int" | "rollDie" | "next"> & { calls: number } {
  const r = {
    calls: 0,
    int: (_a: number, _b: number) => values[r.calls++ % values.length]!,
    rollDie: () => values[r.calls++ % values.length]!,
    next: () => next,
  };
  return r;
}

describe("experimental rules: the defaults are the current rules (DDR-008)", () => {
  const configs: Array<[string, Partial<GameConfig>]> = [
    ["New rules (Duel, sieges)", {}],
    ["Classic (Risk to the end)", CLASSIC_RULES],
    ["Risk with sieges", { combatModel: "risk", exchangesPerRound: 2 }],
    ["Duel to the end", { combatModel: "duel", exchangesPerRound: 0 }],
    ["Command Deck", MODE_PRESETS["Command Deck"]!],
  ];
  for (const [name, values] of configs) {
    it(`${name}: a seeded bot game is identical with the defaults and without the fields`, () => {
      const config = { ...DEFAULT_CONFIG, ...values, seed: 11, planetCount: 12 } as GameConfig;
      expect(experimentalRulesOn(config)).toBe(false);
      expect(playGame(config, 15)).toBe(playGame(withoutExperimental(config), 15));
    });
  }

  it("duelMaxRatio 2 gives exactly the original 2 v 1 spread", () => {
    for (let a = 1; a <= 9; a++) {
      for (let d = 1; d <= 9; d++) {
        const x = createRng(a * 31 + d);
        const y = createRng(a * 31 + d);
        expect(duelExchange(a, d, 6, x, false, { maxRatio: 2, tieRule: "coin" })).toEqual(duelExchange(a, d, 6, y));
        expect(x.next()).toBe(y.next());
      }
    }
  });

  it("riskDieSides 6 keeps the rollDie stream", () => {
    const a = createRng(9);
    const b = createRng(9);
    expect(riskRoll(3, 2, a, false, { dieSides: 6, attackerDice: 3, defenderDice: 2, tieRule: "defender" })).toEqual(riskRoll(3, 2, b));
    expect(a.next()).toBe(b.next());
  });
});

describe("experimental Duel rules (DDR-008 §1)", () => {
  /** Counts the dice of every duel: bestRoll draws bigDice values, then 1 for the single side */
  const diceCounts = (a: number, d: number, maxRatio: number): number[] => {
    const counts: number[] = [];
    let n = 0;
    const rng = {
      int: () => {
        n++;
        return 3;
      },
      rollDie: () => 3,
      next: () => {
        counts.push(n - 1);
        n = 0;
        return 0.9;
      },
    };
    duelExchange(a, d, 6, rng, false, { maxRatio });
    return counts;
  };

  it("maxRatio spreads the big side round-robin; 1 never uses 2 dice", () => {
    expect(diceCounts(3, 10, 1)).toEqual([1, 1, 1]);
    expect(diceCounts(3, 10, 2)).toEqual([2, 2, 2]);
    expect(diceCounts(3, 10, 3)).toEqual([3, 3, 3]);
    expect(diceCounts(3, 8, 3)).toEqual([3, 3, 2]);
    expect(diceCounts(3, 4, 5)).toEqual([2, 1, 1]);
    expect(diceCounts(10, 3, 5)).toEqual([4, 3, 3]);
    for (let d = 1; d <= 12; d++) expect(Math.max(...diceCounts(3, d, 1))).toBe(1);
  });

  it("tie rules: coin, defender, attacker, both, none; the defender's edge overrides", () => {
    const tie = () => listRng([4, 4], 0.9); // a tie, and the coin says "neither"
    expect(duel(1, 6, tie(), duelTie("coin", true))).toEqual({ bigLoss: 0, singleLoss: 0 });
    expect(duel(1, 6, tie(), duelTie("both", true))).toEqual({ bigLoss: 1, singleLoss: 1 });
    expect(duel(1, 6, tie(), duelTie("none", true))).toEqual({ bigLoss: 0, singleLoss: 0 });
    // Big side = attacker: "defender" kills the attacker's unit, "attacker" the defender's
    expect(duel(1, 6, tie(), duelTie("defender", true))).toEqual({ bigLoss: 1, singleLoss: 0 });
    expect(duel(1, 6, tie(), duelTie("attacker", true))).toEqual({ bigLoss: 0, singleLoss: 1 });
    expect(duel(1, 6, tie(), duelTie("attacker", false))).toEqual({ bigLoss: 1, singleLoss: 0 });
    expect(duelTie("attacker", true, true)).toBe("big");
    expect(duelTie("both", false, true)).toBe("single");
    // In an exchange: 2 attackers against 2 defenders, all ties, attacker wins ties
    expect(duelExchange(2, 2, 6, listRng([4]), false, { tieRule: "attacker" })).toEqual({ attackerLosses: 0, defenderLosses: 2 });
    expect(duelExchange(2, 2, 6, listRng([4]), true, { tieRule: "attacker" })).toEqual({ attackerLosses: 2, defenderLosses: 0 });
  });

  it("applies the tie rule to planet battles with several attackers too", () => {
    const r = resolvePlanetBattle(
      { ownerId: "y", defenders: 2, siege: { landed: { a: 1, b: 1 }, rotation: ["a", "b"], nextStart: 0 } },
      { combatModel: "duel", dieSides: 6, exchangesPerRound: 1, duel: { tieRule: "defender" } },
      listRng([4])
    );
    expect(r.defenders).toBe(2);
    expect(r.byColour.a!.losses + r.byColour.b!.losses).toBe(2);
  });
});

describe("experimental Risk rules (DDR-008 §2)", () => {
  it("dice counts per side", () => {
    const r = riskRoll(10, 10, listRng([5]), false, { attackerDice: 4, defenderDice: 3 });
    expect(r.attackerDice).toHaveLength(4);
    expect(r.defenderDice).toHaveLength(3);
    expect(r.attackerLosses + r.defenderLosses).toBe(3);
    expect(riskRoll(10, 10, listRng([5]), false, { attackerDice: 1, defenderDice: 1 }).defenderDice).toHaveLength(1);
  });

  it("riskDieSides 2 rolls 1–2 through int", () => {
    const seen = new Set<number>();
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) {
      const r = riskRoll(3, 2, rng, false, { dieSides: 2 });
      for (const v of [...r.attackerDice, ...r.defenderDice]) seen.add(v);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });

  it("tie rule: attacker wins ties unless the defender has the edge", () => {
    expect(riskRoll(3, 2, listRng([4]), false, { tieRule: "attacker" })).toMatchObject({ attackerLosses: 0, defenderLosses: 2 });
    expect(riskRoll(3, 2, listRng([4]), false, { tieRule: "defender" })).toMatchObject({ attackerLosses: 2, defenderLosses: 0 });
    expect(riskRoll(3, 2, listRng([4]), true, { tieRule: "attacker" })).toMatchObject({ attackerLosses: 2, defenderLosses: 0 });
    // Classic battles pass the options through
    const b = resolveBattle({ playerId: "x", forces: 2 }, { playerId: "y", forces: 2 }, listRng([4]), {}, { tieRule: "attacker" });
    expect(b.winnerSide).toBe("attacker");
    expect(b.attackerLosses).toBe(0);
  });

});

describe("experimental rules reach the round code (DDR-008)", () => {
  const tiny = (seed: number): GameState => ({
    round: seed,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 30, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 12, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
  });
  const attack: Record<string, Order[]> = {
    "player-1": [{ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "b", forces: 12 }],
  };
  /** The battle results of 10 seeded rounds as one string */
  const battles = (config: GameConfig): string =>
    Array.from({ length: 10 }, (_, i) =>
      JSON.stringify(resolveTurn(tiny(i + 1), attack, config).events.find((e) => e.type === "BATTLE_RESOLVED")?.data)
    ).join("|");

  for (const [name, base, patch] of [
    ["Risk to the end: riskDieSides", CLASSIC_RULES, { riskDieSides: 20 }],
    ["Risk to the end: riskTieRule", CLASSIC_RULES, { riskTieRule: "attacker" }],
    ["Risk sieges: riskAttackerDice", { ...CLASSIC_RULES, exchangesPerRound: 2 }, { riskAttackerDice: 1 }],
    ["Duel sieges: duelMaxRatio", {}, { duelMaxRatio: 1 }],
    ["Duel sieges: duelTieRule", {}, { duelTieRule: "both" }],
  ] as Array<[string, Partial<GameConfig>, Partial<GameConfig>]>) {
    it(name, () => {
      const config = { ...DEFAULT_CONFIG, ...base, crossingFleets: "pass", seed: 3 } as GameConfig;
      const changed = { ...config, ...patch } as GameConfig;
      expect(battles(changed)).not.toBe(battles(config));
      expect(battles(changed)).toBe(battles(changed));
    });
  }
});

describe("experimental deck rules (DDR-008 §3)", () => {
  it("handSizeSteps: one more card per step reached, capped by the max", () => {
    const steps = [7, 10, 14, 19, 25];
    for (let n = 0; n <= 30; n++) expect(handSize(n, 5, 9, steps)).toBe(handSize(n, 5, 9));
    expect([1, 2, 3, 4, 9].map((n) => handSize(n, 4, 9, [2, 4]))).toEqual([4, 5, 5, 6, 6]);
    expect(handSize(30, 5, 6, [1, 2, 3])).toBe(6);
    expect(handSize(30, 5, 9, [])).toBe(5);
  });

  it("marketOffers sets the offers per round", () => {
    expect(newPlayerCards(createRng(1), 5, undefined, undefined, 5).offers).toHaveLength(5);
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], marketOffers: 1, seed: 2 } as GameConfig;
    const s = createInitialState(config);
    expect(s.cards!["player-1"]!.offers).toHaveLength(1);
    const next = resolveTurn(s, {}, config).nextState;
    expect(next.cards!["player-1"]!.offers).toHaveLength(1);
  });
});

describe("experimental settings: validation and summary flag (DDR-008)", () => {
  const valid = (patch: Partial<GameConfig>) => validateConfig({ ...DEFAULT_CONFIG, ...patch } as GameConfig).map((e) => e.field);

  it("accepts the ranges and rejects the rest", () => {
    expect(valid({})).toEqual([]);
    expect(valid({ duelMaxRatio: 5, riskAttackerDice: 4, riskDefenderDice: 3, riskDieSides: 20, marketOffers: 6, handSizeSteps: [] })).toEqual([]);
    expect(valid({ duelMaxRatio: 0 })).toEqual(["duelMaxRatio"]);
    expect(valid({ duelMaxRatio: 6 })).toEqual(["duelMaxRatio"]);
    expect(valid({ duelTieRule: "x" as never })).toEqual(["duelTieRule"]);
    expect(valid({ riskAttackerDice: 5 })).toEqual(["riskAttackerDice"]);
    expect(valid({ riskDefenderDice: 0 })).toEqual(["riskDefenderDice"]);
    expect(valid({ riskDieSides: 1 })).toEqual(["riskDieSides"]);
    expect(valid({ riskTieRule: "both" as never })).toEqual(["riskTieRule"]);
    expect(valid({ handSizeSteps: [7, 7] })).toEqual(["handSizeSteps"]);
    expect(valid({ handSizeSteps: [3, 2.5] as never })).toEqual(["handSizeSteps"]);
    expect(valid({ marketOffers: 0 })).toEqual(["marketOffers"]);
  });

  it("flags any change from the defaults", () => {
    expect(experimentalRulesOn(DEFAULT_CONFIG)).toBe(false);
    expect(experimentalRulesOn({})).toBe(false);
    expect(experimentalRulesOn({ duelTieRule: "both" })).toBe(true);
    // DDR-009 §3: the default draws a flat hand; the old planet steps are now an experiment
    expect(experimentalRulesOn({ handSizeSteps: [7, 10, 14, 19, 25] })).toBe(true);
    expect(experimentalRulesOn({ handSizeSteps: [] })).toBe(false);
  });
});
