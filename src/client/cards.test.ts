import { describe, it, expect } from "vitest";
import {
  addBuyCardOrder,
  addPlayCardOrder,
  bidOn,
  cardBubbles,
  changeBid,
  cardFaceText,
  cardHandTargetError,
  cardMarkers,
  cardTargetError,
  creditsLeft,
  equipmentBadges,
  handCardSelector,
  handLeft,
  handLeftSlots,
  selectedHandSlot,
  targetBannerText,
  instantPlayOrder,
  isInstantPlay,
  nextCardTarget,
  offersLeft,
} from "./cards.js";
import { cardText } from "../engine/cards.js";
import { createOrderDraftState, draftFromOrders, removeDraftOrder } from "./orders.js";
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
      hand: ["supply", "trade", "salvageYard", "raider", "supply"],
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
    v.cards!.bank = 2;
    let d = createOrderDraftState(v);
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    // Trade is free, Supply uses 1 of the 2 actions
    expect(d.remainingBudget).toBe(1);
    expect(handLeft(v, d.orders)).toEqual(["salvageYard", "raider", "supply"]);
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

  it("asks for each target and checks it", () => {
    const v = view();
    const d = createOrderDraftState(v);
    const t = { cardId: "supply", targets: {} as Record<string, string> };
    expect(nextCardTarget(t)?.id).toBe("produce");
    expect(cardTargetError(v, d.orders, t, "e")).toMatch(/your planets/);
    expect(cardTargetError(v, d.orders, t, "b")).toMatch(/Recently conquered/);
    expect(cardTargetError(v, d.orders, t, "a")).toBeNull();
    t.targets.produce = "a";
    expect(nextCardTarget(t)).toBeNull();
    const raider = { cardId: "raider", targets: {} as Record<string, string> };
    expect(nextCardTarget(raider)?.id).toBe("assault");
    expect(cardTargetError(v, d.orders, raider, "a")).toMatch(/attack/);
    raider.targets.assault = "e";
    const played = addPlayCardOrder(addPlayCardOrder(d, v, t).nextState, v, raider).nextState;
    expect(formatOrderDisplay(v, played.orders[1]!)).toBe("PLAY Raider: assault Enemy");
    expect(cardMarkers(played.orders, { a: { x: 1, y: 2, radius: 3 }, e: { x: 4, y: 5, radius: 6 } })).toEqual([
      { planetId: "a", x: 1, y: 2, radius: 3, produce: 2, assault: 0 },
      { planetId: "e", x: 4, y: 5, radius: 6, produce: 0, assault: 1 },
    ]);
    // The produce cap counts card plays
    expect(cardTargetError(v, played.orders, { cardId: "supply", targets: {} }, "a")).toMatch(/At most 1/);
  });
  it("picks a Scrap target from the rest of the hand", () => {
    const v = view();
    const d = createOrderDraftState(v);
    const t = { cardId: "salvageYard", targets: {} as Record<string, string> };
    expect(nextCardTarget(t)?.id).toBe("scrap");
    expect(cardHandTargetError(v, d.orders, t, "salvageYard")).toMatch(/another card/);
    expect(cardHandTargetError(v, d.orders, t, "trade")).toBeNull();
    const r = addPlayCardOrder(d, v, { ...t, targets: { scrap: "trade" } });
    expect(r.success).toBe(true);
    expect(handLeft(v, r.nextState.orders)).toEqual(["supply", "raider", "supply"]);
    expect(formatOrderDisplay(v, { type: "BUY_CARD", planetId: "", cardId: "courier" })).toBe("BUY Courier (3)");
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
    ]);    // Hover text: card, effect, lives, rounds; a last-seen badge says so (2026-12-19)
    expect(equipmentBadges(v, points).map((b) => b.title)).toEqual([
      "Laser Tower: Defender's edge · 4 lives · 1 round left",
      "Autofactory: +1 unit per round · 2 lives · 3 rounds left",
    ]);
    v.planets.e!.equipment = { planetId: "e", cardId: "miningStation", ownerId: "p2", lives: 0, lastSeenRound: 7 };
    expect(equipmentBadges(v, points)[1]).toMatchObject({
      lastSeenRound: 7,
      title: "Mining Station: +2 Credits per round · no round limit (last seen in round 7)",
    });
  });

  it("counts Ally Credits only for cards with an Ally bonus (DDR-010 §5)", () => {
    const v = view();
    expect(creditsLeft(v, [order("trade")])).toBe(1 + 1);
    // Trade + Salvage Yard (both commerce, only Trade has an Ally): bank 1 + 1 + 1 Trade Ally + 1
    expect(creditsLeft(v, [order("trade"), order("salvageYard", { scrap: "supply" })])).toBe(1 + 1 + 1 + 1);
    // Courier (Ally +1 Credit) with Trade (Ally +1): bank 1 + 1 + 1 + 3 + 1
    expect(creditsLeft(v, [order("trade"), order("courier")])).toBe(1 + 1 + 1 + 3 + 1);
    expect(creditsLeft(v, [order("courier")])).toBe(1 + 3);
  });
});

describe("client: instant draws (DDR-010 §3)", () => {
  const lockedView = () => {
    const v = view();
    v.cards!.hand = ["supply", "trade", "salvageYard", "supply"];
    v.cards!.locked = [
      { type: "PLAY_CARD", playerId: "p1", planetId: "", cardId: "logisticsHub", targets: {}, locked: true },
      { type: "PLAY_CARD", playerId: "p1", planetId: "", cardId: "recycle", targets: { scrap: "salvageYard" }, locked: true },
    ];
    return v;
  };

  it("knows which plays resolve at once", () => {
    expect(isInstantPlay("surveyDrone")).toBe(true);
    expect(isInstantPlay("logisticsHub")).toBe(true);
    expect(isInstantPlay("supply")).toBe(false);
  });

  it("counts the locked plays in the budget, the hand and the Credits, and never as undoable orders", () => {
    const v = lockedView();
    const d = createOrderDraftState(v);
    // 2 actions; the Hub used 1 and gave 2, the Recycle used 1
    expect(d.totalBudget).toBe(2);
    expect(d.remainingBudget).toBe(2);
    // Recycle's Scrap target left the hand with it
    expect(handLeft(v, [])).toEqual(["supply", "trade", "supply"]);
    // Bank 1; the locked Commerce cards have no Ally bonus (DDR-010 §5)
    expect(creditsLeft(v, [])).toBe(1);
    expect(d.orders).toEqual([]);
    expect(draftFromOrders(v, []).remainingBudget).toBe(2);
  });

  it("checks a Draw play like a queued play and returns the order to send", () => {
    const v = view();
    v.cards!.hand = ["surveyDrone", "supply"];
    const d = createOrderDraftState(v);
    const ok = instantPlayOrder(d, v, { cardId: "surveyDrone", targets: {} });
    expect(ok).toEqual({ ok: true, order: { type: "PLAY_CARD", playerId: "p1", planetId: "", cardId: "surveyDrone", targets: {} } });
    // Survey Drone costs no action (owner 2026-12-19); the Logistics Hub's own +2 Actions pay for its one
    const broke = { ...d, remainingBudget: 0 };
    expect(instantPlayOrder(broke, v, { cardId: "surveyDrone", targets: {} }).ok).toBe(true);
    v.cards!.hand = ["logisticsHub", "supply"];
    expect(instantPlayOrder(broke, v, { cardId: "logisticsHub", targets: {} }).ok).toBe(true);
  });
});

describe("client: card face icon bubbles (DDR-010 §5)", () => {
  const bubbles = (id: string) => cardBubbles(id).map((b) => `${b.kind}:${b.icon}${b.label}`);

  it("shows action cost, role and category on every card", () => {
    expect(bubbles("supply")).toEqual(["actions:⚡1", "role:⚙", "category:↻"]);
    expect(bubbles("trade")).toEqual(["actions:⚡0", "role:◈", "category:↻", "ally:✚"]);
    expect(bubbles("mercenaryContract")).toEqual(["actions:⚡1", "role:◈", "category:✕"]);
    // The Production Beacon is equipment with its own rules: no destruction bubble
    expect(bubbles("productionBeacon")).toEqual(["actions:⚡1", "role:⚙", "category:🛡"]);
  });

  it("shows the destruction type of an equip card and the Ally of a card that has one", () => {
    expect(bubbles("laserTower")).toEqual(["actions:⚡1", "role:⚔", "category:🛡", "destroy:♥4"]);
    expect(bubbles("longRangeScanner")).toEqual(["actions:⚡1", "role:👁", "category:🛡", "destroy:⚑"]);
    expect(bubbles("raider")).toEqual(["actions:⚡1", "role:⚔", "category:↻", "ally:✚"]);
    expect(cardBubbles("raider")[3]!.how).toBe(
      "Ally: +1 Assault: once more when you play another Military card in the same round, with the same targets."
    );
    expect(cardBubbles("trade")[0]!.how).toBe("Free to play: uses no action.");
    expect(cardBubbles("laserTower")[3]!.how).toContain("Destroyed (out of the game) at 0 lives");
    for (const id of ["supply", "laserTower", "raider", "mercenaryContract"]) {
      for (const b of cardBubbles(id)) expect(b.how.length).toBeGreaterThan(10);
    }
  });

  it("has a compact note per bubble for the card zoom", () => {
    const notes = (id: string) => cardBubbles(id).map((b) => b.short);
    expect(notes("supply")).toEqual(["Costs 1 action", "Industry card", "Permanent: back to your discard pile"]);
    expect(notes("trade")[0]).toBe("Free: uses no action");
    expect(notes("laserTower").slice(2)).toEqual(["Equipment: installed on the map", "4 lives, then destroyed"]);
    expect(notes("longRangeScanner")[3]).toBe("Destroyed when the planet is lost");
    expect(notes("shipyard")[3]).toBe("Destroyed when its planet is attacked");
    expect(notes("raider")[3]).toBe("Ally: +1 Assault with another Military card");
    // Compact: every note fits a narrow callout
    for (const id of ["supply", "trade", "laserTower", "raider", "courier", "megaForge", "mercenaryContract"]) {
      for (const b of cardBubbles(id)) expect(b.short.length).toBeLessThanOrEqual(48);
    }
  });

  it("keeps the face text short: lives and destruction live in the bubbles", () => {
    expect(cardFaceText("laserTower")).toBe("Defender's edge · 4 rounds");
    // No round limit (2026-12-19): only the effect
    expect(cardFaceText("longRangeScanner")).toBe("Scan +1 range");
    expect(cardFaceText("supply")).toBe(cardText("supply"));
    expect(cardBubbles("nope")).toEqual([]);
  });

  it("bids on the trade row: the cost first, +/- within the Credits, one bid per slot (DDR-010 §7)", () => {
    const v = view();
    v.tradeRow = { row: ["courier", "dreadnought", "courier"], deckCount: 4, consumables: ["scoutProbe"] };
    v.cards!.bank = 8;
    const d0 = createOrderDraftState(v);
    // Not in that slot, or not a consumable
    expect(addBuyCardOrder(d0, v, "courier", 1).success).toBe(false);
    expect(addBuyCardOrder(d0, v, "dreadnought").success).toBe(false);
    const a = addBuyCardOrder(d0, v, "dreadnought", 1);
    expect(a.success).toBe(true);
    expect(bidOn(a.nextState.orders, 1)).toMatchObject({ cardId: "dreadnought", slot: 1, bid: 7 });
    expect(creditsLeft(v, a.nextState.orders)).toBe(1);
    expect(addBuyCardOrder(a.nextState, v, "dreadnought", 1).error).toMatch(/already bid/);
    // Raise by the Credits left, no further; lower to the printed cost, no lower
    const up = changeBid(a.nextState, v, 1, 1);
    expect(bidOn(up.nextState.orders, 1)?.bid).toBe(8);
    expect(creditsLeft(v, up.nextState.orders)).toBe(0);
    expect(changeBid(up.nextState, v, 1, 1).success).toBe(false);
    const down = changeBid(up.nextState, v, 1, -1);
    expect(bidOn(down.nextState.orders, 1)?.bid).toBe(7);
    expect(changeBid(down.nextState, v, 1, -1).error).toMatch(/at least 7/);
    expect(changeBid(d0, v, 0, 1).success).toBe(false);
    // A second slot with the same card is its own bid; a consumable has no slot
    const b = addBuyCardOrder(createOrderDraftState(v), v, "courier", 2);
    expect(bidOn(b.nextState.orders, 2)?.bid).toBe(3);
    expect(bidOn(b.nextState.orders, 0)).toBeUndefined();
    const c = addBuyCardOrder(b.nextState, v, "scoutProbe");
    expect(c.success).toBe(true);
    expect(c.nextState.orders[1]).not.toHaveProperty("slot");
    expect(creditsLeft(v, c.nextState.orders)).toBe(4);
  });
});

describe("identical hand copies (owner feedback 2026-12-16)", () => {
  // hand: supply(0), trade(1), salvageYard(2), raider(3), supply(4)
  it("highlights the copy that was clicked, else the first one left", () => {
    const hand = handLeftSlots(view(), []);
    expect(hand.map((c) => c.slot)).toEqual([0, 1, 2, 3, 4]);
    expect(selectedHandSlot(hand, { cardId: "supply", targets: {}, slot: 4 })).toBe(4);
    expect(selectedHandSlot(hand, { cardId: "supply", targets: {}, slot: 0 })).toBe(0);
    expect(selectedHandSlot(hand, { cardId: "supply", targets: {} })).toBe(0);
    // A slot that holds another card falls back to the first copy
    expect(selectedHandSlot(hand, { cardId: "supply", targets: {}, slot: 1 })).toBe(0);
    expect(selectedHandSlot(hand, null)).toBeNull();
  });

  it("removes the played copy, not the first one", () => {
    const v = view();
    const d = addPlayCardOrder(createOrderDraftState(v), v, { cardId: "supply", targets: { produce: "a" }, slot: 4 }).nextState;
    expect(handLeftSlots(v, d.orders).map((c) => c.slot)).toEqual([0, 1, 2, 3]);
    // Without a remembered copy (e.g. after a reload) the first free copy goes
    const plain = addPlayCardOrder(createOrderDraftState(v), v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    expect(handLeftSlots(v, plain.orders).map((c) => c.slot)).toEqual([1, 2, 3, 4]);
    // Then the other copy: both gone, whatever the order
    const both = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "b" } });
    if (both.success) expect(handLeft(v, both.nextState.orders)).toEqual(["trade", "salvageYard", "raider"]);
  });

  it("removes the Scrap target copy that was clicked, and refuses the played copy as its own target", () => {
    const v = view();
    const t = { cardId: "salvageYard", targets: {}, slot: 2 };
    expect(cardHandTargetError(v, [], t, "salvageYard", 2)).toContain("not the one you play");
    const r = addPlayCardOrder(createOrderDraftState(v), v, { ...t, targets: { scrap: "supply" }, targetSlots: { scrap: 4 } });
    expect(r.success).toBe(true);
    expect(handLeftSlots(v, r.nextState.orders).map((c) => c.slot)).toEqual([0, 1, 3]);
  });

  it("finds the tile of the copy", () => {
    expect(handCardSelector("supply", 4)).toBe('#card-hand [data-card="supply"][data-slot="4"]');
    expect(handCardSelector("supply")).toBe('#card-hand [data-card="supply"]');
  });
});

describe("target banner (SPEC §3.8.1)", () => {
  it("names the card and what to pick, tap on touch", () => {
    expect(targetBannerText({ cardId: "supply", targets: {} }, false)).toEqual({ card: "Supply", prompt: "Produce: Click one of your planets" });
    expect(targetBannerText({ cardId: "raider", targets: {} }, true)?.prompt).toBe("Assault: Tap the planet you attack");
  });

  it("is empty without a play or when every target is picked", () => {
    // Deep Space (DDR-012 §7): an Assault waits for a fleet
    expect(targetBannerText({ cardId: "raider", targets: {} }, false, true)?.prompt).toBe("Assault: Click one of your fleets or a flight arrow");
    expect(targetBannerText(null, false)).toBeNull();
    expect(targetBannerText({ cardId: "trade", targets: {} }, false)).toBeNull();
    expect(targetBannerText({ cardId: "supply", targets: { produce: "a" } }, false)).toBeNull();
  });
});
