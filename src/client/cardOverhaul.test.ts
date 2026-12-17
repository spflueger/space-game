import { describe, it, expect } from "vitest";
import {
  addPlayCardOrder,
  cardTargetError,
  creditsLeft,
  keptCards,
  nextCardTarget,
  toggleKeepCardOrder,
  withPlanetTarget,
} from "./cards.js";
import { createOrderDraftState, draftFromOrders, musterBlockedReason, removeDraftOrder, toggleMusterOrder, addSendForcesOrder } from "./orders.js";
import { queuedCardOrders } from "./cardDrag.js";
import { planetNetworkStatus } from "./components/PlanetActionPanel.js";
import type { PlayerView } from "../engine/view.js";

/** Client side of the revised Command Deck (DDR-009). */
function view(): PlayerView {
  return {
    playerId: "p1",
    round: 2,
    planets: {
      a: { id: "a", name: "Alpha", ownerId: "p1", forces: 9 },
      b: { id: "b", name: "Beta", ownerId: "p1", forces: 5 },
      c: { id: "c", name: "Gamma", ownerId: "p1", forces: 5, productionBlocked: true },
      e: { id: "e", name: "Enemy", ownerId: "p2", forces: null },
    },
    routes: [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
      { from: "a", to: "e", distance: 1 },
      { from: "e", to: "a", distance: 1 },
    ],
    players: { p1: { id: "p1", name: "Me", isAlive: true, homePlanetId: "a" } },
    fleets: [],
    actionBudget: 3,
    cardMode: "commandDeck",
    cardProductionPerPlanet: 2,
    musterUnits: 1,
    network: { base: ["a", "b"], beacon: [] },
    cards: {
      hand: ["supply", "supply", "supply", "stealth", "mercenaryContract", "trade", "recon"],
      drawCount: 10,
      discardCount: 0,
      bank: 3,
      offers: ["courier"],
      marketCount: 20,
      handSize: 5,
      extraDraw: 0,
      maxRetained: 2,
    },
  } as unknown as PlayerView;
}

describe("client: effects and targets (DDR-009 §1, §2)", () => {
  it("asks for the targets of the chosen effect only", () => {
    expect(nextCardTarget({ cardId: "supply", targets: {}, choosing: true })).toBeNull();
    expect(nextCardTarget({ cardId: "supply", targets: {}, mode: "primary" })?.id).toBe("produce");
    expect(nextCardTarget({ cardId: "supply", targets: {}, mode: "secondary" })).toBeNull();
    expect(nextCardTarget({ cardId: "recon", targets: {}, mode: "primary" })?.target).toBe("otherPlanet");
  });

  it("plays the alternative with its mode", () => {
    const v = view();
    const d = addPlayCardOrder(createOrderDraftState(v), v, { cardId: "supply", targets: {}, mode: "secondary" }).nextState;
    expect(d.orders[0]).toMatchObject({ type: "PLAY_CARD", cardId: "supply", mode: "secondary" });
    expect(creditsLeft(v, d.orders)).toBe(4);
    expect(queuedCardOrders(v, d.orders)[0]!.detail).toBe("Alternative: played");
  });

  it("limits production cards per planet to two in the draft", () => {
    const v = view();
    let d = createOrderDraftState(v);
    for (let i = 0; i < 2; i++) d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" }, mode: "primary" }).nextState;
    expect(cardTargetError(v, d.orders, { cardId: "supply", targets: {}, mode: "primary" }, "a")).toBe("At most 2 production cards per planet per round");
    expect(cardTargetError(v, d.orders, { cardId: "supply", targets: {}, mode: "primary" }, "b")).toBeNull();
  });

  it("targets a queued Move with Stealth by clicking its destination", () => {
    const v = view();
    let d = createOrderDraftState(v);
    const t = { cardId: "stealth", targets: {}, mode: "primary" as const };
    expect(cardTargetError(v, d.orders, t, "e")).toContain("queued moves");
    d = addSendForcesOrder(d, v, "a", "e", 4).nextState;
    expect(cardTargetError(v, d.orders, t, "e")).toBeNull();
    const next = withPlanetTarget(d.orders, t, "e");
    expect(next.targets).toEqual({ stealth: "a>e" });
    d = addPlayCardOrder(d, v, next).nextState;
    expect(queuedCardOrders(v, d.orders)[0]!.detail).toBe("Stealth Alpha → Enemy");
    expect(cardTargetError(v, d.orders, t, "e")).toBe("That move already has Stealth");
  });

  it("Mercenary Contract uses an action and Credits in the draft, and gives them back on undo", () => {
    const v = view();
    let d = createOrderDraftState(v);
    const t = { cardId: "mercenaryContract", targets: { hire: "a" } };
    expect(addPlayCardOrder(d, v, t).error).toBe("Needs 4 Credits, you have 3");
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    d = addPlayCardOrder(d, v, t).nextState;
    expect(d.remainingBudget).toBe(2);
    // 3 + 2 (Trade) − 4 (Pay) + 2 (Commerce combo of Trade and Contract, DDR-007 §4)
    expect(creditsLeft(v, d.orders)).toBe(3);
    expect(draftFromOrders(v, d.orders).remainingBudget).toBe(2);
    const undone = removeDraftOrder(d, 1);
    expect(undone.remainingBudget).toBe(3);
    // Taking the Trade back leaves the contract unpaid: it goes too
    expect(removeDraftOrder(d, 0).orders).toEqual([]);
  });
});

describe("client: keep cards and Muster (DDR-009 §3, §6)", () => {
  it("keeps at most 2 cards, toggles, and drops a keep when the card is played", () => {
    const v = view();
    let d = createOrderDraftState(v);
    d = toggleKeepCardOrder(d, v, "trade").nextState;
    d = toggleKeepCardOrder(d, v, "recon").nextState;
    expect(keptCards(d.orders)).toEqual(["trade", "recon"]);
    expect(toggleKeepCardOrder(d, v, "stealth").error).toBe("You can keep at most 2 cards for the next round");
    d = toggleKeepCardOrder(d, v, "recon").nextState;
    expect(keptCards(d.orders)).toEqual(["trade"]);
    // Playing the kept Trade drops its keep mark
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    expect(keptCards(d.orders)).toEqual([]);
    expect(d.remainingBudget).toBe(3);
  });

  it("queues one Muster per planet for 1 action, also after two production cards", () => {
    const v = view();
    let d = createOrderDraftState(v);
    for (let i = 0; i < 2; i++) d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" }, mode: "primary" }).nextState;
    d = toggleMusterOrder(d, v, "a").nextState;
    expect(d.remainingBudget).toBe(2);
    expect(musterBlockedReason(d, v, "a")).toBe("At most one Muster per planet per round");
    expect(musterBlockedReason(d, v, "c")).toContain("Recently conquered");
    // Toggle off gives the action back
    d = toggleMusterOrder(d, v, "a").nextState;
    expect(d.remainingBudget).toBe(3);
    expect(musterBlockedReason(d, { ...v, cardMode: "off" }, "a")).toContain("Command Deck");
  });

  it("tells whether a planet is in the production network", () => {
    const v = view();
    expect(planetNetworkStatus(v, "a")).toBe("capital");
    expect(planetNetworkStatus({ network: { base: ["a"], beacon: ["c"] } }, "c")).toBe("beacon");
    expect(planetNetworkStatus(v, "c")).toBe("none");
    expect(planetNetworkStatus({}, "c")).toBeNull();
  });
});
