import { describe, it, expect } from "vitest";
import {
  autoGenerateHint,
  createOrderDraftState,
  addSendForcesOrder,
  addGenerateOrder,
  addScanOrder,
  removeDraftOrder,
  getPlanetActiveBubbleAction,
  getPlanetGenerateCount,
  hasPlanetScanOrder,
  toggleOrSwitchBubbleAction,
  incrementGenerateAction,
  decrementGenerateAction,
  decrementBubbleAction,
  adjustSendForces,
  removeSendRoute,
  generateBlockedReason,
  scanBlockedReason,
  addRetreatOrder,
  isMySiegeOrigin,
  removeRetreatOrder,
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

  describe("toggleOrSwitchBubbleAction", () => {
    it("applies a bubble action when none is present", () => {
      let state = createOrderDraftState(mockView);
      expect(getPlanetActiveBubbleAction(state, "p-0")).toBeNull();

      const res = toggleOrSwitchBubbleAction(state, mockView, "p-0", "GENERATE");
      expect(res.success).toBe(true);
      expect(res.action).toBe("applied");
      expect(res.nextState.orders).toHaveLength(1);
      expect(res.nextState.orders[0]!.type).toBe("GENERATE");
      expect(res.nextState.remainingBudget).toBe(1);
      expect(getPlanetActiveBubbleAction(res.nextState, "p-0")).toBe("GENERATE");
    });

    it("allows drafting both GENERATE and SCAN on the same planet independently", () => {
      // Budget = 2: can afford both 1 GENERATE and 1 SCAN on the same planet
      let state = createOrderDraftState(mockView);
      expect(state.remainingBudget).toBe(2);

      // 1. Apply SCAN on p-0
      const scanRes = toggleOrSwitchBubbleAction(state, mockView, "p-0", "SCAN");
      expect(scanRes.success).toBe(true);
      expect(scanRes.action).toBe("applied");
      state = scanRes.nextState;
      expect(state.remainingBudget).toBe(1);
      expect(hasPlanetScanOrder(state, "p-0")).toBe(true);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);

      // 2. Apply GENERATE on p-0 -> should NOT cancel SCAN! Both now exist!
      const genRes = toggleOrSwitchBubbleAction(state, mockView, "p-0", "GENERATE");
      expect(genRes.success).toBe(true);
      expect(genRes.action).toBe("applied");
      state = genRes.nextState;
      expect(state.remainingBudget).toBe(0);
      expect(hasPlanetScanOrder(state, "p-0")).toBe(true);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);
      expect(state.orders).toHaveLength(2);

      // 3. Increment Generate when budget is 0 fails without touching SCAN
      const incRes = incrementGenerateAction(state, mockView, "p-0");
      expect(incRes.success).toBe(false);
      expect(incRes.error).toContain("Action budget reached");
      expect(hasPlanetScanOrder(state, "p-0")).toBe(true);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);

      // 4. Toggle SCAN off -> cancels SCAN but leaves GENERATE intact
      const scanToggleOff = toggleOrSwitchBubbleAction(state, mockView, "p-0", "SCAN");
      expect(scanToggleOff.success).toBe(true);
      expect(scanToggleOff.action).toBe("cancelled");
      state = scanToggleOff.nextState;
      expect(state.remainingBudget).toBe(1);
      expect(hasPlanetScanOrder(state, "p-0")).toBe(false);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);

      // 5. Decrement GENERATE -> leaves 0 orders
      const decRes = decrementGenerateAction(state, "p-0");
      expect(decRes.success).toBe(true);
      state = decRes.nextState;
      expect(state.remainingBudget).toBe(2);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);
      expect(state.orders).toHaveLength(0);
    });

    it("respects action budget and does not silently wipe other orders when budget is 0", () => {
      const singleBudgetView: PlayerView = { ...mockView, actionBudget: 1 };
      let state = createOrderDraftState(singleBudgetView);
      expect(state.remainingBudget).toBe(1);

      // Apply SCAN
      const scanRes = toggleOrSwitchBubbleAction(state, singleBudgetView, "p-0", "SCAN");
      expect(scanRes.success).toBe(true);
      state = scanRes.nextState;
      expect(state.remainingBudget).toBe(0);
      expect(hasPlanetScanOrder(state, "p-0")).toBe(true);

      // Clicking GENERATE when budget is 0 fails with budget error and does NOT cancel SCAN
      const genRes = toggleOrSwitchBubbleAction(state, singleBudgetView, "p-0", "GENERATE");
      expect(genRes.success).toBe(false);
      expect(genRes.error).toContain("Action budget reached");
      expect(hasPlanetScanOrder(state, "p-0")).toBe(true);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);
    });

    it("cancels/toggles off order when clicking the already active bubble action", () => {
      let state = createOrderDraftState(mockView);
      const applyRes = toggleOrSwitchBubbleAction(state, mockView, "p-0", "SCAN");
      expect(applyRes.success).toBe(true);
      state = applyRes.nextState;
      expect(state.remainingBudget).toBe(1);
      expect(getPlanetActiveBubbleAction(state, "p-0")).toBe("SCAN");

      // Click SCAN again -> toggles off and cancels order
      const toggleOffRes = toggleOrSwitchBubbleAction(state, mockView, "p-0", "SCAN");
      expect(toggleOffRes.success).toBe(true);
      expect(toggleOffRes.action).toBe("cancelled");
      state = toggleOffRes.nextState;
      expect(state.remainingBudget).toBe(2);
      expect(state.orders).toHaveLength(0);
      expect(getPlanetActiveBubbleAction(state, "p-0")).toBeNull();
    });

    it("stacks multiple GENERATE orders on a single planet up to remaining budget, and resets when full", () => {
      // Budget = 3
      const multiBudgetView: PlayerView = { ...mockView, actionBudget: 3 };
      let state = createOrderDraftState(multiBudgetView);
      expect(state.remainingBudget).toBe(3);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);

      // Click 1: 1st Generate
      let res = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE");
      expect(res.success).toBe(true);
      expect(res.action).toBe("applied");
      state = res.nextState;
      expect(state.remainingBudget).toBe(2);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);

      // Click 2: 2nd Generate (stack)
      res = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE");
      expect(res.success).toBe(true);
      expect(res.action).toBe("stacked");
      state = res.nextState;
      expect(state.remainingBudget).toBe(1);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(2);

      // Click 3: 3rd Generate (stack to budget limit)
      res = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE");
      expect(res.success).toBe(true);
      expect(res.action).toBe("stacked");
      state = res.nextState;
      expect(state.remainingBudget).toBe(0);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(3);

      // Click 4: Budget is now 0 and already stacked -> resets/cancels all on this planet!
      res = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE");
      expect(res.success).toBe(true);
      expect(res.action).toBe("cancelled");
      state = res.nextState;
      expect(state.remainingBudget).toBe(3);
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);
      expect(state.orders).toHaveLength(0);
    });

    it("decrements bubble action one by one", () => {
      const multiBudgetView: PlayerView = { ...mockView, actionBudget: 3 };
      let state = createOrderDraftState(multiBudgetView);

      // Stack 2 generates
      state = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE").nextState;
      state = toggleOrSwitchBubbleAction(state, multiBudgetView, "p-0", "GENERATE").nextState;
      expect(getPlanetGenerateCount(state, "p-0")).toBe(2);
      expect(state.remainingBudget).toBe(1);

      // Decrement by 1
      const decRes = decrementBubbleAction(state, "p-0");
      expect(decRes.success).toBe(true);
      expect(decRes.action).toBe("decremented");
      state = decRes.nextState;
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);
      expect(state.remainingBudget).toBe(2);

      // Decrement remaining 1
      const decRes2 = decrementBubbleAction(state, "p-0");
      expect(decRes2.success).toBe(true);
      state = decRes2.nextState;
      expect(getPlanetGenerateCount(state, "p-0")).toBe(0);
      expect(state.remainingBudget).toBe(3);
    });

    it("increments generate action directly without wrapping", () => {
      const singleBudgetView: PlayerView = { ...mockView, actionBudget: 1 };
      let state = createOrderDraftState(singleBudgetView);

      const inc1 = incrementGenerateAction(state, singleBudgetView, "p-0");
      expect(inc1.success).toBe(true);
      state = inc1.nextState;
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);
      expect(state.remainingBudget).toBe(0);

      // Incrementing again when budget is 0 fails with error instead of wrapping
      const inc2 = incrementGenerateAction(state, singleBudgetView, "p-0");
      expect(inc2.success).toBe(false);
      expect(inc2.error).toContain("Action budget reached");
      expect(getPlanetGenerateCount(state, "p-0")).toBe(1);
    });

    it("rejects actions on unowned planets", () => {
      let state = createOrderDraftState(mockView);
      const res = toggleOrSwitchBubbleAction(state, mockView, "p-1", "GENERATE");
      expect(res.success).toBe(false);
      expect(res.error).toContain("not owned");
    });
  });
});

describe("adjustSendForces and removeSendRoute", () => {
  const view: PlayerView = {
    round: 1,
    playerId: "player-1",
    actionBudget: 3,
    isGameOver: false,
    winnerId: null,
    players: { "player-1": { id: "player-1", name: "P1", isAlive: true } },
    fleets: [],
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: null, forces: null, productionRate: 1 },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
    ],
  };
  const queue = (...amounts: number[]) => {
    let s = createOrderDraftState(view);
    for (const n of amounts) s = addSendForcesOrder(s, view, "a", "b", n).nextState;
    return s;
  };

  it("adds a unit without spending an action, up to the forces on the planet", () => {
    let s = queue(4);
    const up = adjustSendForces(s, view, "a", "b", 1);
    expect(up.success).toBe(true);
    s = up.nextState;
    expect(s.orders).toEqual([expect.objectContaining({ forces: 5 })]);
    expect(s.allocatedForcesByPlanet.a).toBe(5);
    expect(s.remainingBudget).toBe(2);
    expect(adjustSendForces(s, view, "a", "b", 1).success).toBe(false);
  });

  it("takes a unit away but never below 1 in total", () => {
    let s = queue(2);
    s = adjustSendForces(s, view, "a", "b", -1).nextState;
    expect(s.orders).toEqual([expect.objectContaining({ forces: 1 })]);
    expect(s.allocatedForcesByPlanet.a).toBe(1);
    const atOne = adjustSendForces(s, view, "a", "b", -1);
    expect(atOne.success).toBe(false);
    expect(atOne.error).toContain("×");
  });

  it("drops an emptied send of a merged route and refunds its action", () => {
    const s = adjustSendForces(queue(3, 1), view, "a", "b", -1).nextState;
    expect(s.orders).toEqual([expect.objectContaining({ forces: 3 })]);
    expect(s.remainingBudget).toBe(2);
    expect(s.allocatedForcesByPlanet.a).toBe(3);
  });

  it("removes every send on the route and refunds the actions", () => {
    const s = removeSendRoute(queue(2, 1), "a", "b");
    expect(s.orders).toEqual([]);
    expect(s.remainingBudget).toBe(3);
    expect(s.allocatedForcesByPlanet.a).toBe(0);
    expect(adjustSendForces(s, view, "a", "b", 1).success).toBe(false);
  });
});

describe("DDR-003 economy limits in the order draft", () => {
  const view: PlayerView = {
    round: 2,
    playerId: "player-1",
    actionBudget: 3,
    maxGeneratePerPlanet: 1,
    isGameOver: false,
    winnerId: null,
    players: { "player-1": { id: "player-1", name: "P1", isAlive: true } },
    fleets: [],
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-1", forces: 5, productionRate: 1, productionBlocked: true },
      c: { id: "c", name: "C", ownerId: "player-1", forces: 5, productionRate: 1, contested: true },
    },
    routes: [],
  };

  it("caps GENERATE per planet and greys out blocked or contested planets", () => {
    let state = createOrderDraftState(view);
    expect(generateBlockedReason(state, view, "a")).toBeNull();
    state = addGenerateOrder(state, view, "a").nextState;
    expect(generateBlockedReason(state, view, "a")).toMatch(/At most 1/);
    expect(addGenerateOrder(state, view, "a").success).toBe(false);

    expect(generateBlockedReason(state, view, "b")).toMatch(/Recently conquered/);
    expect(addGenerateOrder(state, view, "b").success).toBe(false);
    expect(generateBlockedReason(state, view, "c")).toMatch(/Contested/);
    expect(scanBlockedReason(view, "c")).toMatch(/Contested/);
    expect(scanBlockedReason({ ...view, siegeBlocksPlanet: false }, "c")).toBeNull();
    expect(generateBlockedReason(state, { ...view, siegeBlocksPlanet: false }, "c")).toBeNull();
    expect(addScanOrder(state, view, "c").success).toBe(false);
  });

  it("the bubble resets a capped GENERATE instead of stacking beyond the cap", () => {
    let state = createOrderDraftState(view);
    state = toggleOrSwitchBubbleAction(state, view, "a", "GENERATE").nextState;
    const res = toggleOrSwitchBubbleAction(state, view, "a", "GENERATE");
    expect(res.action).toBe("cancelled");
    expect(getPlanetGenerateCount(res.nextState, "a")).toBe(0);
  });
});

describe("RETREAT in the order draft (DDR-003 §6)", () => {
  const view: PlayerView = {
    round: 4,
    playerId: "player-1",
    actionBudget: 1,
    retreatCostsAction: false,
    isGameOver: false,
    winnerId: null,
    players: { "player-1": { id: "player-1", name: "P1", isAlive: true } },
    fleets: [],
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 5, productionRate: 1 },
      b: { id: "b", name: "B", ownerId: "player-2", forces: 9, productionRate: 1, contested: true, landed: { "player-1": 4 } },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
    ],
  };

  it("queues a free retreat once per planet and removes it without touching the budget", () => {
    let state = createOrderDraftState(view);
    const res = addRetreatOrder(state, view, "b", "a");
    expect(res.success).toBe(true);
    state = res.nextState;
    expect(state.remainingBudget).toBe(1);
    expect(addRetreatOrder(state, view, "b", "a").success).toBe(false);
    state = removeDraftOrder(state, 0);
    expect(state.remainingBudget).toBe(1);
  });

  it("charges an action when the room says so, and needs landed forces and a route", () => {
    const costly = { ...view, retreatCostsAction: true };
    const state = createOrderDraftState(costly);
    const res = addRetreatOrder(state, costly, "b", "a");
    expect(res.nextState.remainingBudget).toBe(0);
    expect(addRetreatOrder(state, costly, "a", "b").error).toMatch(/No landed forces/);
    expect(addRetreatOrder(state, costly, "b", "b").error).toMatch(/No direct route/);
  });

  it("removes a queued retreat by its planet (the × on the map arrow)", () => {
    const state = addRetreatOrder(createOrderDraftState(view), view, "b", "a").nextState;
    expect(removeRetreatOrder(state, "b").orders).toEqual([]);
    expect(removeRetreatOrder(state, "a")).toBe(state);
  });

  it("treats only a planet with our landed units that we do not own as a retreat origin", () => {
    expect(isMySiegeOrigin(view, "player-1", "b")).toBe(true);
    expect(isMySiegeOrigin(view, "player-1", "a")).toBe(false);
    expect(isMySiegeOrigin(view, "player-2", "b")).toBe(false);
    expect(isMySiegeOrigin(view, "player-1", "missing")).toBe(false);
  });
});

describe("autoGenerateHint (DDR-003 §9)", () => {
  it("shows only while the setting is on and actions are left", () => {
    expect(autoGenerateHint("farthestFromHome", 2)).toContain("farthest from home");
    expect(autoGenerateHint("random", 1)).toContain("random");
    expect(autoGenerateHint("off", 3)).toBeNull();
    expect(autoGenerateHint(undefined, 3)).toBeNull();
    expect(autoGenerateHint("random", 0)).toBeNull();
    expect(autoGenerateHint("random", 2, true)).toBeNull();
  });
});
