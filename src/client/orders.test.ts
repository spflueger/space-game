import { describe, it, expect } from "vitest";
import {
  createOrderDraftState,
  addSendForcesOrder,
  addGenerateOrder,
  addScanOrder,
  removeDraftOrder,
} from "./orders.js";
import type { PlayerView } from "../engine/view.js";

describe("OrderDraftState machine", () => {
  const mockView: PlayerView = {
    round: 1,
    playerId: "player-1",
    actionBudget: 2,
    isGameOver: false,
    winnerId: null,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    planets: {
      "p-0": { id: "p-0", name: "Home 1", ownerId: "player-1", forces: 10, productionRate: 1 },
      "p-1": { id: "p-1", name: "Neutral 1", ownerId: null, forces: null, productionRate: 1 },
      "p-2": { id: "p-2", name: "Home 2", ownerId: "player-2", forces: null, productionRate: 1 },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
    ],
  };

  it("tracks budget and disallows overspending", () => {
    let state = createOrderDraftState(mockView);
    expect(state.remainingBudget).toBe(2);

    const gen1 = addGenerateOrder(state, mockView, "p-0");
    expect(gen1.success).toBe(true);
    state = gen1.nextState;
    expect(state.remainingBudget).toBe(1);

    const scan1 = addScanOrder(state, mockView, "p-0");
    expect(scan1.success).toBe(true);
    state = scan1.nextState;
    expect(state.remainingBudget).toBe(0);

    // Over budget
    const gen2 = addGenerateOrder(state, mockView, "p-0");
    expect(gen2.success).toBe(false);
    expect(gen2.error).toContain("Action budget reached");
  });

  it("validates forces availability on SEND_FORCES", () => {
    let state = createOrderDraftState(mockView);

    // p-0 has 10 forces. Trying to send 12 should fail
    const tooMany = addSendForcesOrder(state, mockView, "p-0", "p-1", 12);
    expect(tooMany.success).toBe(false);
    expect(tooMany.error).toContain("only 10 available");

    // Sending non-adjacent planet should fail
    const nonAdjacent = addSendForcesOrder(state, mockView, "p-0", "p-2", 4);
    expect(nonAdjacent.success).toBe(false);
    expect(nonAdjacent.error).toContain("No direct route");

    // Valid send
    const validSend = addSendForcesOrder(state, mockView, "p-0", "p-1", 6);
    expect(validSend.success).toBe(true);
    state = validSend.nextState;
    expect(state.allocatedForcesByPlanet["p-0"]).toBe(6);

    // Second send cannot exceed remaining (10 - 6 = 4)
    const secondSendTooMany = addSendForcesOrder(state, mockView, "p-0", "p-1", 5);
    expect(secondSendTooMany.success).toBe(false);
  });

  it("removes draft order and refunds budget and forces", () => {
    let state = createOrderDraftState(mockView);
    const send = addSendForcesOrder(state, mockView, "p-0", "p-1", 6);
    state = send.nextState;
    expect(state.remainingBudget).toBe(1);
    expect(state.allocatedForcesByPlanet["p-0"]).toBe(6);

    // Remove order
    state = removeDraftOrder(state, 0);
    expect(state.remainingBudget).toBe(2);
    expect(state.allocatedForcesByPlanet["p-0"]).toBe(0);
    expect(state.orders).toHaveLength(0);
  });
});
