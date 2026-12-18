import { describe, it, expect } from "vitest";
import { resolveTurn } from "./index.js";
import { actionBudget, validateOrders } from "./orders.js";
import { getPlayerView } from "./view.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, MODE_PRESETS, NEW_RULES, CLASSIC_RULES, validateConfig, type GameConfig } from "../config.js";
import { createInitialState, isMapFair, HILL_PLANET_ID } from "../map/index.js";
import type { GameState, Order } from "../types.js";

describe("Limited Moves (DDR-005 §3)", () => {
  const planets = {
    a: { id: "a", name: "A", ownerId: "p1", forces: 5, productionRate: 1 },
    b: { id: "b", name: "B", ownerId: "p1", forces: 5, productionRate: 1 },
    c: { id: "c", name: "C", ownerId: "p1", forces: 5, productionRate: 1 },
    d: { id: "d", name: "D", ownerId: "p1", forces: 5, productionRate: 1 },
  };

  it("gives a fixed budget however many planets, and 0 without planets", () => {
    const cfg = { actionsPerPlanet: 1, actionBudgetMode: "fixed" as const, fixedActions: 3 };
    expect(actionBudget({ planets }, "p1", cfg)).toBe(3);
    expect(actionBudget({ planets }, "p2", cfg)).toBe(0);
    expect(actionBudget({ planets }, "p1", { actionsPerPlanet: 1 })).toBe(4);
  });

  it("validates orders against the fixed budget and shows it in the view", () => {
    const cfg = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Limited Moves"] } as GameConfig;
    const orders: Order[] = ["a", "b", "c", "d"].map((id) => ({ type: "SCAN", playerId: "p1", planetId: id }));
    const v = validateOrders({ planets, routes: [] }, "p1", orders, cfg);
    expect(v.acceptedOrders).toHaveLength(3);
    const state: GameState = {
      round: 1,
      planets,
      routes: [],
      players: { p1: { id: "p1", name: "P1", isAlive: true } },
      fleets: [],
      scanIntel: {},
    };
    expect(getPlayerView(state, "p1", cfg).actionBudget).toBe(3);
  });
});

describe("deck action budget (DDR-010 §2)", () => {
  const owned = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${i}`, { id: `x${i}`, name: `X${i}`, ownerId: "p1", forces: 1, productionRate: 1 }]));
  const cfg = { actionsPerPlanet: 1, actionBudgetMode: "deck" as const, baseActions: 3, planetsPerAction: 4 };

  it("gives baseActions plus one per planetsPerAction planets, and 0 without planets", () => {
    expect([1, 3, 4, 7, 8, 9].map((n) => actionBudget({ planets: owned(n) }, "p1", cfg))).toEqual([3, 3, 4, 4, 5, 5]);
    expect(actionBudget({ planets: owned(9) }, "p2", cfg)).toBe(0);
    expect(actionBudget({ planets: owned(9) }, "p1", { ...cfg, baseActions: 0, planetsPerAction: 1 })).toBe(9);
    // Defaults 3 and 4 when the fields are missing
    expect(actionBudget({ planets: owned(4) }, "p1", { actionsPerPlanet: 1, actionBudgetMode: "deck" })).toBe(4);
  });

  it("is the budget of the Command Deck presets and is validated", () => {
    expect(MODE_PRESETS["Command Deck"]!.actionBudgetMode).toBe("deck");
    expect(MODE_PRESETS["Deck + Hill"]!.actionBudgetMode).toBe("deck");
    expect(DEFAULT_CONFIG.actionBudgetMode).toBe("perPlanet");
    const bad = { ...DEFAULT_CONFIG, actionBudgetMode: "deck", baseActions: -1, planetsPerAction: 0 } as GameConfig;
    expect(validateConfig(bad).map((e) => e.field)).toEqual(["baseActions", "planetsPerAction"]);
    expect(validateConfig({ ...DEFAULT_CONFIG, actionBudgetMode: "deck" })).toEqual([]);
  });

  it("limits the orders and shows the budget in the view", () => {
    const planets = owned(4);
    const full = { ...DEFAULT_CONFIG, ...cfg } as GameConfig;
    const orders: Order[] = Object.keys(planets).map((id) => ({ type: "SCAN", playerId: "p1", planetId: id }));
    orders.push({ type: "SCAN", playerId: "p1", planetId: "x0" });
    expect(validateOrders({ planets, routes: [] }, "p1", orders, full).acceptedOrders).toHaveLength(4);
    const state: GameState = { round: 1, planets, routes: [], players: { p1: { id: "p1", name: "P1", isAlive: true } }, fleets: [], scanIntel: {} };
    expect(getPlayerView(state, "p1", full).actionBudget).toBe(4);
  });
});

describe("King of the Hill (DDR-005 §2)", () => {
  const hillConfig = (seed: number, playerCount = 2): GameConfig =>
    ({
      ...DEFAULT_CONFIG,
      ...MODE_PRESETS["King of the Hill"],
      seed,
      playerCount,
      planetCount: playerCount * 6,
    }) as GameConfig;

  it("places a fair, neutral Hill in the centre for 2, 3 and 4 players", () => {
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 5; seed++) {
        const st = createInitialState(hillConfig(seed, players));
        const hill = st.planets[HILL_PLANET_ID]!;
        expect(hill.ownerId).toBeNull();
        expect(hill.forces).toBe(10);
        expect(hill.position).toEqual({ x: 0.5, y: 0.5 });
        expect(st.routes.filter((r) => r.from === HILL_PLANET_ID)).toHaveLength(players);
        expect(isMapFair(st)).toBe(true);
        expect(st.hill).toEqual({ planetId: HILL_PLANET_ID, points: Object.fromEntries(Object.keys(st.players).map((p) => [p, 0])) });
      }
    }
    expect(createInitialState({ ...DEFAULT_CONFIG, seed: 2 }).hill).toBeUndefined();
  });

  const state = (hillOwner: string | null, points: Record<string, number>): GameState => ({
    round: 5,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      e: { id: "e", name: "E", ownerId: "player-2", forces: 5, productionRate: 1 },
      hill: { id: "hill", name: "The Hill", ownerId: hillOwner, forces: 3, productionRate: 1 },
    },
    routes: [],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    hill: { planetId: "hill", points },
  });

  it("gives the Hill owner one public point per round, and nothing while contested", () => {
    const cfg = hillConfig(1);
    const { nextState, events } = resolveTurn(state("player-1", { "player-1": 2, "player-2": 0 }), {}, cfg, 3);
    expect(nextState.hill!.points["player-1"]).toBe(3);
    const log2 = filterEventsForPlayer(events, "player-2");
    expect(log2.some((e) => e.type === "HILL_POINT" && e.data?.points === 3)).toBe(true);
    expect(getPlayerView(nextState, "player-2", cfg).hill).toEqual({
      planetId: "hill",
      points: { "player-1": 3, "player-2": 0 },
      pointsToWin: 10,
    });

    const contested = state("player-1", { "player-1": 2, "player-2": 0 });
    contested.sieges = { hill: { landed: { "player-2": 2 }, rotation: ["player-2"], nextStart: 0 } };
    const r = resolveTurn(contested, {}, { ...cfg, combatModel: "duel", exchangesPerRound: 1 }, 3);
    if (r.nextState.sieges?.hill) expect(r.nextState.hill!.points["player-1"]).toBe(2);

    const neutral = resolveTurn(state(null, { "player-1": 0, "player-2": 0 }), {}, cfg, 3);
    expect(neutral.nextState.hill!.points).toEqual({ "player-1": 0, "player-2": 0 });
  });

  it("ends the game when a player reaches the points to win", () => {
    const { nextState, events } = resolveTurn(state("player-2", { "player-1": 5, "player-2": 9 }), {}, hillConfig(1), 3);
    expect(nextState.isGameOver).toBe(true);
    expect(nextState.winnerId).toBe("player-2");
    expect(events.find((e) => e.type === "GAME_OVER")?.data?.reason).toBe("hill");
  });

  it("ranks by Hill points first at the round limit", () => {
    const cfg = { ...hillConfig(1), maxRounds: 5 } as GameConfig;
    const s = state(null, { "player-1": 1, "player-2": 4 });
    s.planets.a!.forces = 50; // more units, fewer points
    const { nextState } = resolveTurn(s, {}, cfg, 3);
    expect(nextState.isGameOver).toBe(true);
    expect(nextState.winnerId).toBe("player-2");
  });
});

describe("mode presets (DDR-005 §4)", () => {
  it("are valid configs on top of the New rules, and the old presets switch every mode off", () => {
    for (const [name, values] of Object.entries(MODE_PRESETS)) {
      const cfg = { ...DEFAULT_CONFIG, ...values } as GameConfig;
      expect(validateConfig(cfg), name).toEqual([]);
      expect(cfg.combatModel).toBe(NEW_RULES.combatModel);
    }
    for (const rules of [NEW_RULES, CLASSIC_RULES]) {
      expect(rules).toMatchObject({ cardMode: "off", victoryCondition: "elimination", actionBudgetMode: "perPlanet" });
    }
    expect(MODE_PRESETS["Deck + Hill"]).toMatchObject({ cardMode: "commandDeck", victoryCondition: "hill" });
  });

  it("rejects invalid mode settings", () => {
    const bad = { ...DEFAULT_CONFIG, cardMode: "x", baseHandSize: 0, victoryCondition: "flags", fixedActions: 0 } as unknown as GameConfig;
    const fields = validateConfig(bad).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(["cardMode", "baseHandSize", "victoryCondition", "fixedActions"]));
  });
});
