import { describe, it, expect } from "vitest";
import { actionBudget, hasMarketPhase, orderActionCost, orderPlanning, phaseOrders, validateOrders } from "./orders.js";
import type { GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";

const mockConfig: Pick<GameConfig, "actionsPerPlanet"> = {
  actionsPerPlanet: 2,
};

describe("actionBudget", () => {
  it("calculates budget as actionsPerPlanet * owned planets", () => {
    const state: Pick<GameState, "planets"> = {
      planets: {
        p1: { id: "p1", name: "P1", ownerId: "player-1", forces: 10, productionRate: 1 },
        p2: { id: "p2", name: "P2", ownerId: "player-1", forces: 5, productionRate: 1 },
        p3: { id: "p3", name: "P3", ownerId: "player-2", forces: 8, productionRate: 1 },
        p4: { id: "p4", name: "P4", ownerId: null, forces: 3, productionRate: 1 },
      },
    };

    expect(actionBudget(state, "player-1", { actionsPerPlanet: 1 })).toBe(2);
    expect(actionBudget(state, "player-1", { actionsPerPlanet: 3 })).toBe(6);
    expect(actionBudget(state, "player-2", { actionsPerPlanet: 2 })).toBe(2);
    expect(actionBudget(state, "player-3", { actionsPerPlanet: 2 })).toBe(0);
  });
});

describe("orderActionCost and orderPlanning (ADR-002)", () => {
  const send: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "p1", toPlanetId: "p2", forces: 4 };
  const retreat: Order = { type: "RETREAT", playerId: "player-1", planetId: "p3", toPlanetId: "p1" };

  it("charges one action per order, retreats and flights only when the room says so", () => {
    expect(orderActionCost(send, {})).toBe(1);
    expect(orderActionCost(retreat, {})).toBe(0);
    expect(orderActionCost(retreat, { retreatCostsAction: true })).toBe(1);
    expect(orderActionCost({ type: "FLY", playerId: "player-1", fleetId: "f1", toPlanetId: "p2" } as Order, {})).toBe(0);
    expect(orderActionCost({ type: "FLY", playerId: "player-1", fleetId: "f1", toPlanetId: "p2" } as Order, { strandedOrderCostsAction: true })).toBe(1);
  });

  it("gives the deck budget of round 1 with one planet: 3 actions (DDR-010 §2)", () => {
    const state: Pick<GameState, "planets"> = {
      planets: {
        p1: { id: "p1", name: "P1", ownerId: "player-1", forces: 10, productionRate: 1 },
        p2: { id: "p2", name: "P2", ownerId: null, forces: 3, productionRate: 1 },
      },
    };
    const planning = orderPlanning(state, "player-1", [send], { actionsPerPlanet: 1, actionBudgetMode: "deck", baseActions: 3, planetsPerAction: 4 });
    expect(planning).toEqual({ budget: 3, actionsLeft: 2, forcesLeft: { p1: 6 } });
  });
});

describe("validateOrders", () => {
  const state: Pick<GameState, "planets" | "routes"> = {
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
  };

  it("accepts valid orders within action budget", () => {
    const orders: Order[] = [
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 6 },
      { type: "GENERATE", playerId: "player-1", planetId: "p-0" },
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(true);
    expect(result.acceptedOrders).toHaveLength(2);
    expect(result.rejectedOrders).toHaveLength(0);
  });

  it("rejects orders exceeding action budget", () => {
    // Player 1 owns 1 planet, actionsPerPlanet = 1 => budget = 1
    const orders: Order[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "p-0" },
      { type: "SCAN", playerId: "player-1", planetId: "p-0" },
    ];

    const result = validateOrders(state, "player-1", orders, { actionsPerPlanet: 1 });
    expect(result.valid).toBe(false);
    expect(result.acceptedOrders).toHaveLength(1);
    expect(result.rejectedOrders).toHaveLength(1);
    expect(result.rejectedOrders[0]!.reason).toContain("budget exceeded");
  });

  it("rejects orders on planets not owned by the player", () => {
    const orders: Order[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "p-1" }, // p-1 is neutral
      { type: "GENERATE", playerId: "player-1", planetId: "p-3" }, // p-3 is player-2
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(false);
    expect(result.acceptedOrders).toHaveLength(0);
    expect(result.rejectedOrders).toHaveLength(2);
  });

  it("rejects SEND_FORCES to non-adjacent planets", () => {
    const orders: Order[] = [
      // p-0 is not directly connected to p-2
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-2", forces: 2 },
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(false);
    expect(result.rejectedOrders[0]!.reason).toContain("No route exists");
  });

  it("rejects SEND_FORCES when forces exceed planet garrisons", () => {
    const orders: Order[] = [
      // p-0 has 10 forces, sending 12
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 12 },
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(false);
    expect(result.rejectedOrders[0]!.reason).toContain("Insufficient forces");
  });

  it("rejects SEND_FORCES when sum of multiple dispatches exceeds planet forces", () => {
    const orders: Order[] = [
      // p-0 has 10 forces: dispatch 6 then dispatch 5 (total 11 > 10)
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 6 },
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 5 },
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(false);
    expect(result.acceptedOrders).toHaveLength(1);
    expect(result.rejectedOrders).toHaveLength(1);
    expect(result.rejectedOrders[0]!.reason).toContain("Insufficient forces");
  });

  it("rejects invalid forces counts (0 or negative or non-integer)", () => {
    const orders: Order[] = [
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: 0 },
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0", toPlanetId: "p-1", forces: -3 },
    ];

    const result = validateOrders(state, "player-1", orders, mockConfig);
    expect(result.valid).toBe(false);
    expect(result.acceptedOrders).toHaveLength(0);
    expect(result.rejectedOrders).toHaveLength(2);
  });
});

describe("phaseOrders (DDR-013 §1)", () => {
  const base = { playerId: "player-1", planetId: "p1" };
  const send: Order = { ...base, type: "SEND_FORCES", toPlanetId: "p2", forces: 3 };
  const play: Order = { ...base, type: "PLAY_CARD", cardId: "trade" };
  const buy: Order = { ...base, type: "BUY_CARD", cardId: "raider" };
  const buy2: Order = { ...base, type: "BUY_CARD", cardId: "courier", slot: 1, bid: 4 };

  it("drops buys from a command phase submission", () => {
    expect(phaseOrders("command", [], [send, buy, play])).toEqual([send, play]);
  });

  it("replaces the held command orders in the command phase", () => {
    expect(phaseOrders("command", [send, play], [play])).toEqual([play]);
  });

  it("keeps the held command orders in the market phase and takes only the submitted buys", () => {
    expect(phaseOrders("market", [send, play], [buy, play, buy2])).toEqual([send, play, buy, buy2]);
  });

  it("ignores changed command orders in the market phase", () => {
    expect(phaseOrders("market", [send], [play, buy])).toEqual([send, buy]);
  });

  it("replaces earlier buys in the market phase", () => {
    expect(phaseOrders("market", [send, buy], [buy2])).toEqual([send, buy2]);
    expect(phaseOrders("market", [send, buy], [])).toEqual([send]);
  });
});

describe("hasMarketPhase (DDR-013 §4)", () => {
  it("is on only with the Command Deck", () => {
    expect(hasMarketPhase({ cardMode: "commandDeck" })).toBe(true);
    expect(hasMarketPhase({ cardMode: "off" })).toBe(false);
    expect(hasMarketPhase({})).toBe(false);
  });
});
