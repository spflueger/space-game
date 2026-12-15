import { describe, it, expect } from "vitest";
import {
  addBuyCardOrder,
  addPlayCardOrder,
  cardHandTargetError,
  cardMarkers,
  cardTargetError,
  creditsLeft,
  handLeft,
  nextCardTarget,
  offersLeft,
} from "./cards.js";
import { createOrderDraftState, removeDraftOrder } from "./orders.js";
import { formatOrderDisplay } from "./render.js";
import type { PlayerView } from "../engine/view.js";

function view(): PlayerView {
  return {
    playerId: "p1",
    round: 2,
    planets: {
      a: { id: "a", name: "Alpha", ownerId: "p1", forces: 5 },
      b: { id: "b", name: "Beta", ownerId: "p1", forces: 5, productionBlocked: true },
      e: { id: "e", name: "Enemy", ownerId: "p2", forces: 3 },
    },
    routes: [],
    players: {},
    fleets: [],
    actionBudget: 2,
    maxGeneratePerPlanet: 1,
    cardMode: "commandDeck",
    cards: {
      hand: ["supply", "trade", "recycler", "battleCruiser", "supply"],
      drawCount: 10,
      discardCount: 0,
      bank: 1,
      offers: ["courier", "foundry", "dreadnought"],
      marketCount: 20,
      handSize: 5,
      extraDraw: 0,
    },
  } as unknown as PlayerView;
}

describe("client card drafting (DDR-004)", () => {
  it("plays cards without spending actions and tracks hand and credits", () => {
    const v = view();
    let d = createOrderDraftState(v);
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    expect(d.remainingBudget).toBe(2);
    expect(handLeft(v, d.orders)).toEqual(["recycler", "battleCruiser", "supply"]);
    expect(creditsLeft(v, d.orders)).toBe(2);
    const buy = addBuyCardOrder(d, v, "courier");
    expect(buy.success).toBe(true);
    expect(offersLeft(v, buy.nextState.orders)).toEqual(["foundry", "dreadnought"]);
    expect(addBuyCardOrder(buy.nextState, v, "foundry").success).toBe(false);
    // Removing the Trade drops the buy it paid for
    const removed = removeDraftOrder(buy.nextState, 0);
    expect(removed.orders.map((o) => o.type)).toEqual(["PLAY_CARD"]);
    expect(removed.remainingBudget).toBe(2);
  });

  it("asks for each target in keyword order and checks it", () => {
    const v = view();
    const d = createOrderDraftState(v);
    const t = { cardId: "battleCruiser", targets: {} as Record<string, string> };
    expect(nextCardTarget(t)?.id).toBe("produce");
    expect(cardTargetError(v, d.orders, t, "e")).toMatch(/your planets/);
    expect(cardTargetError(v, d.orders, t, "b")).toMatch(/Recently conquered/);
    expect(cardTargetError(v, d.orders, t, "a")).toBeNull();
    t.targets.produce = "a";
    expect(nextCardTarget(t)?.id).toBe("assault");
    expect(cardTargetError(v, d.orders, t, "a")).toMatch(/attack/);
    t.targets.assault = "e";
    expect(nextCardTarget(t)).toBeNull();
    const played = addPlayCardOrder(d, v, t).nextState;
    expect(formatOrderDisplay(v, played.orders[0]!)).toBe("PLAY Battle Cruiser: produce Alpha, assault Enemy");
    expect(cardMarkers(played.orders, { a: { x: 1, y: 2, radius: 3 }, e: { x: 4, y: 5, radius: 6 } })).toEqual([
      { planetId: "a", x: 1, y: 2, radius: 3, produce: 2, assault: 0 },
      { planetId: "e", x: 4, y: 5, radius: 6, produce: 0, assault: 2 },
    ]);
    // The produce cap counts card plays
    expect(cardTargetError(v, played.orders, { cardId: "supply", targets: {} }, "a")).toMatch(/At most 1/);
  });

  it("picks a Scrap target from the rest of the hand", () => {
    const v = view();
    const d = createOrderDraftState(v);
    const t = { cardId: "recycler", targets: {} as Record<string, string> };
    expect(nextCardTarget(t)?.id).toBe("scrap");
    expect(cardHandTargetError(v, d.orders, t, "recycler")).toMatch(/another card/);
    expect(cardHandTargetError(v, d.orders, t, "trade")).toBeNull();
    const r = addPlayCardOrder(d, v, { ...t, targets: { scrap: "trade" } });
    expect(r.success).toBe(true);
    expect(handLeft(v, r.nextState.orders)).toEqual(["supply", "battleCruiser", "supply"]);
    expect(formatOrderDisplay(v, { type: "BUY_CARD", planetId: "", cardId: "courier" })).toBe("BUY Courier (2)");
  });
});
