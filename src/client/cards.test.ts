import { describe, it, expect } from "vitest";
import {
  addBuyCardOrder,
  addPlayCardOrder,
  cardHandTargetError,
  cardMarkers,
  cardTargetError,
  comboHint,
  creditsLeft,
  equipmentBadges,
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
  it("plays cards for their action cost and tracks hand and credits (DDR-010 §2)", () => {
    const v = view();
    let d = createOrderDraftState(v);
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    // Trade is free, Supply uses 1 of the 2 actions
    expect(d.remainingBudget).toBe(1);
    expect(handLeft(v, d.orders)).toEqual(["recycler", "battleCruiser", "supply"]);
    expect(creditsLeft(v, d.orders)).toBe(3);
    const buy = addBuyCardOrder(d, v, "courier");
    expect(buy.success).toBe(true);
    expect(offersLeft(v, buy.nextState.orders)).toEqual(["foundry", "dreadnought"]);
    expect(addBuyCardOrder(buy.nextState, v, "foundry").success).toBe(false);
    // Removing the Trade drops the buy it paid for
    const removed = removeDraftOrder(buy.nextState, 0);
    expect(removed.orders.map((o) => o.type)).toEqual(["PLAY_CARD"]);
    expect(removed.remainingBudget).toBe(1);
  });

  it("adds the actions of a +Actions play and keeps them while other orders use them (DDR-010 §2)", () => {
    const v = view();
    v.cards!.hand = ["logisticsHub", "supply", "supply"];
    let d = createOrderDraftState(v);
    d = addPlayCardOrder(d, v, { cardId: "logisticsHub", targets: {} }).nextState;
    // 2 - 1 + 2
    expect(d.remainingBudget).toBe(3);
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    expect(d.remainingBudget).toBe(1);
    // A Scan uses the last action: taking the Hub back would leave the others without actions
    d = { ...d, remainingBudget: 0, spentBudget: d.spentBudget + 1 };
    expect(removeDraftOrder(d, 0)).toBe(d);
    // Without the Supplies it can go
    const light = removeDraftOrder(removeDraftOrder({ ...d, remainingBudget: 1 }, 2), 1);
    expect(removeDraftOrder(light, 0).remainingBudget).toBe(2);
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

describe("client equip cards and colour combos (DDR-007)", () => {
  const order = (cardId: string, targets: Record<string, string> = {}) => ({
    type: "PLAY_CARD" as const,
    playerId: "p1",
    planetId: Object.values(targets)[0] ?? "",
    cardId,
    targets,
  });

  it("targets an own planet without equipment, at most one queued per planet", () => {
    const v = view();
    v.planets.b!.equipment = { planetId: "b", cardId: "autoFactory", ownerId: "p1", lives: 3, roundsLeft: 2 };
    const t = { cardId: "laserTower", targets: {} };
    expect(cardTargetError(v, [], t, "a")).toBeNull();
    expect(cardTargetError(v, [], t, "b")).toBe("Beta already has equipment");
    expect(cardTargetError(v, [], t, "e")).toBe("Equip needs one of your planets");
    expect(cardTargetError(v, [order("autoFactory", { equip: "a" })], t, "a")).toBe("An equip card is already queued for Alpha");
    expect(cardMarkers([order("laserTower", { equip: "a" })], { a: { x: 0, y: 0, radius: 5 } })).toEqual([
      { planetId: "a", x: 0, y: 0, radius: 5, produce: 0, assault: 0, equip: "laserTower" },
    ]);
  });

  it("shows the badges of the equipment the view carries", () => {
    const v = view();
    v.planets.a!.equipment = { planetId: "a", cardId: "laserTower", ownerId: "p1", lives: 4, roundsLeft: 1 };
    v.planets.e!.equipment = { planetId: "e", cardId: "autoFactory", ownerId: "p2", lives: 2, roundsLeft: 3 };
    const points = { a: { x: 1, y: 2, radius: 5 }, e: { x: 9, y: 9, radius: 6 } };
    expect(equipmentBadges(v, points).map((b) => [b.planetId, b.lives, b.own])).toEqual([
      ["a", 4, true],
      ["e", 2, false],
    ]);
  });

  it("counts combo Credits and hints at the next combo", () => {
    const v = view();
    expect(creditsLeft(v, [order("trade")])).toBe(3);
    // Trade + Recycler (both commerce): bank 1 + 2 + 1, and +1 combo each
    expect(creditsLeft(v, [order("trade"), order("recycler", { scrap: "supply" })])).toBe(1 + 2 + 1 + 2);
    expect(comboHint([order("trade")])).toEqual({ active: [], oneMore: ["commerce"] });
    expect(comboHint([order("trade"), order("recycler", { scrap: "supply" }), order("supply", { produce: "a" })])).toEqual({
      active: ["commerce"],
      oneMore: ["industry"],
    });
  });
});
