import { describe, it, expect } from "vitest";
import { botOrders } from "./greedy-bot.js";
import { getPlayerView } from "../engine/view.js";
import { validateOrders } from "../engine/orders.js";
import { DEFAULT_CONFIG } from "../config.js";
import type { GameState } from "../types.js";
import { createRng } from "../utils/prng.js";

describe("botOrders (greedy bot)", () => {
  const state: GameState = {
    round: 1,
    planets: {
      "p-0": { id: "p-0", name: "Home 1", ownerId: "player-1", forces: 10, productionRate: 1 },
      "p-1": { id: "p-1", name: "Neutral 1", ownerId: null, forces: 5, productionRate: 1 },
      "p-2": { id: "p-2", name: "Neutral 2", ownerId: null, forces: 5, productionRate: 1 },
      "p-3": { id: "p-3", name: "Home 2", ownerId: "player-2", forces: 10, productionRate: 1 },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
      { from: "p-1", to: "p-2", distance: 1 },
      { from: "p-2", to: "p-1", distance: 1 },
      { from: "p-2", to: "p-3", distance: 1 },
      { from: "p-3", to: "p-2", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "Player 1", isAlive: true },
      "player-2": { id: "player-2", name: "Player 2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  };

  it("uses the full budget when actionsPerPlanet is 2", () => {
    const config = { ...DEFAULT_CONFIG, actionsPerPlanet: 2 };
    const view = getPlayerView(state, "player-1", config);
    expect(view.actionBudget).toBe(2);
    const orders = botOrders(view, "player-1", config, createRng(7));
    expect(orders).toHaveLength(2);
    const validation = validateOrders(state, "player-1", orders, config);
    expect(validation.rejectedOrders).toHaveLength(0);
  });

  it("produces valid orders that pass validateOrders without exceeding budget", () => {
    const view = getPlayerView(state, "player-1");
    const rng = createRng(42);

    const orders = botOrders(view, "player-1", DEFAULT_CONFIG, rng);

    expect(orders.length).toBeLessThanOrEqual(view.actionBudget);

    const validation = validateOrders(state, "player-1", orders, DEFAULT_CONFIG);
    expect(validation.valid).toBe(true);
    expect(validation.rejectedOrders).toEqual([]);
  });

  it("attacks adjacent neutral planet when it has force advantage", () => {
    // p-0 has 10 forces, p-1 is neutral with 5 forces (estimated 5)
    // Bot should send forces to capture p-1
    const view = getPlayerView(state, "player-1");
    const orders = botOrders(view, "player-1", DEFAULT_CONFIG);

    expect(orders).toHaveLength(1);
    expect(orders[0]!.type).toBe("SEND_FORCES");
    if (orders[0]!.type === "SEND_FORCES") {
      expect(orders[0]!.planetId).toBe("p-0");
      expect(orders[0]!.toPlanetId).toBe("p-1");
      expect(orders[0]!.forces).toBeGreaterThan(5);
      expect(orders[0]!.forces).toBeLessThan(10);
    }
  });

  it("falls back to GENERATE when no profitable attack is available", () => {
    // Modify p-0 to have only 2 forces (cannot attack 5 neutral forces with advantage)
    const weakState: GameState = {
      ...state,
      planets: {
        ...state.planets,
        "p-0": { ...state.planets["p-0"]!, forces: 2 },
      },
    };

    const view = getPlayerView(weakState, "player-1");
    const orders = botOrders(view, "player-1", DEFAULT_CONFIG);

    expect(orders).toHaveLength(1);
    expect(orders[0]!.type).toBe("GENERATE");
    expect(orders[0]!.planetId).toBe("p-0");
  });

  it("is deterministic", () => {
    const view = getPlayerView(state, "player-1");
    const orders1 = botOrders(view, "player-1", DEFAULT_CONFIG);
    const orders2 = botOrders(view, "player-1", DEFAULT_CONFIG);
    expect(orders1).toEqual(orders2);
  });

  it("respects the GENERATE cap and skips planets that cannot produce (DDR-003)", () => {
    const config = { ...DEFAULT_CONFIG, actionsPerPlanet: 3, maxGeneratePerPlanet: 1 };
    const blocked: GameState = {
      ...state,
      planets: {
        ...state.planets,
        "p-1": { ...state.planets["p-1"]!, ownerId: "player-1", forces: 1, productionBlockedUntilRound: 1 },
      },
    };
    const view = getPlayerView(blocked, "player-1", config);
    const orders = botOrders(view, "player-1", config, createRng(3));
    const generates = orders.filter((o) => o.type === "GENERATE");
    expect(generates.every((o) => o.planetId !== "p-1")).toBe(true);
    expect(generates.filter((o) => o.planetId === "p-0").length).toBeLessThanOrEqual(1);
    expect(validateOrders(blocked, "player-1", orders, config).rejectedOrders).toEqual([]);
  });

  it("retreats an outnumbered landed force and reinforces own contested planets with valid orders", () => {
    const config = { ...DEFAULT_CONFIG, combatModel: "duel", exchangesPerRound: 1 } as typeof DEFAULT_CONFIG;
    const sieged: GameState = {
      ...state,
      planets: {
        ...state.planets,
        "p-1": { ...state.planets["p-1"]!, ownerId: "player-2", forces: 20 },
        "p-2": { ...state.planets["p-2"]!, ownerId: "player-2", forces: 9 },
      },
      sieges: {
        "p-1": { landed: { "player-1": 3 }, rotation: ["player-1"], nextStart: 0 },
        "p-2": { landed: { "player-1": 2 }, rotation: ["player-1"], nextStart: 0 },
      },
    };
    const view = getPlayerView(sieged, "player-1", config);
    const orders = botOrders(view, "player-1", config, createRng(1));
    expect(orders).toContainEqual({ type: "RETREAT", playerId: "player-1", planetId: "p-1", toPlanetId: "p-0" });
    expect(validateOrders(sieged, "player-1", orders, config).rejectedOrders).toEqual([]);

    // The defender side reinforces its contested planet p-2 from p-3
    const defenderView = getPlayerView(sieged, "player-2", config);
    const defenderOrders = botOrders(defenderView, "player-2", config, createRng(1));
    expect(defenderOrders.some((o) => o.type === "SEND_FORCES" && o.toPlanetId === "p-2")).toBe(true);
    expect(validateOrders(sieged, "player-2", defenderOrders, config).rejectedOrders).toEqual([]);
  });
});
