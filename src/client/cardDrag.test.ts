import { describe, it, expect } from "vitest";
import { dropCardOnMap, isDrag, lastPlayOnPlanet, queuedCardOrders, undoCardOrder, validCardTargets } from "./cardDrag.js";
import { addBuyCardOrder, addDiscardCardOrder, addPlayCardOrder, handLeft, offersLeft } from "./cards.js";
import { createOrderDraftState } from "./orders.js";
import type { PlayerView } from "../engine/view.js";

function view(): PlayerView {
  return {
    playerId: "p1",
    round: 2,
    planets: {
      a: { id: "a", name: "Alpha", ownerId: "p1", forces: 5 },
      b: { id: "b", name: "Beta", ownerId: "p1", forces: 5, productionBlocked: true },
      e: { id: "e", name: "Enemy", ownerId: "p2", forces: 3 },
      n: { id: "n", name: "Nul", ownerId: null, forces: null },
    },
    routes: [],
    players: {},
    fleets: [],
    actionBudget: 2,
    maxGeneratePerPlanet: 1,
    cardMode: "commandDeck",
    cards: {
      hand: ["supply", "trade", "recycler", "battleCruiser", "strike"],
      drawCount: 10,
      discardCount: 0,
      bank: 1,
      offers: ["courier", "foundry", "dreadnought"],
      marketCount: 20,
      handSize: 5,
      extraDraw: 0,
      drawSorted: [],
      discardSorted: [],
      marketSorted: [],
    },
  } as unknown as PlayerView;
}

describe("card drag and drop (SPEC §3.8.1)", () => {
  it("tells a drag from a click by the pointer travel", () => {
    expect(isDrag(2, 3)).toBe(false);
    expect(isDrag(6, 0)).toBe(true);
  });

  it("highlights only the planets the next target may be", () => {
    const v = view();
    expect([...validCardTargets(v, [], { cardId: "supply", targets: {} })]).toEqual(["a"]);
    expect([...validCardTargets(v, [], { cardId: "strike", targets: {} })].sort()).toEqual(["e", "n"]);
    expect(validCardTargets(v, [], { cardId: "trade", targets: {} }).size).toBe(0);
    // The per-planet production cap counts the plays already queued
    const d = addPlayCardOrder(createOrderDraftState(v), v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    expect(validCardTargets(v, d.orders, { cardId: "battleCruiser", targets: {} }).size).toBe(0);
  });

  it("checks a drop like a click: valid planet, wrong planet, empty space, no target, second target", () => {
    const v = view();
    expect(dropCardOnMap(v, [], { cardId: "supply", targets: {} }, "a")).toEqual({
      ok: true,
      complete: true,
      targeting: { cardId: "supply", targets: { produce: "a" } },
    });
    const wrong = dropCardOnMap(v, [], { cardId: "supply", targets: {} }, "e");
    expect(wrong.ok).toBe(false);
    expect(dropCardOnMap(v, [], { cardId: "supply", targets: {} }, "b").ok).toBe(false);
    expect(dropCardOnMap(v, [], { cardId: "supply", targets: {} }, null).ok).toBe(false);
    // Credits: anywhere on the map
    expect(dropCardOnMap(v, [], { cardId: "trade", targets: {} }, null)).toMatchObject({ ok: true, complete: true });
    // Two targets: the first drop keeps targeting for the second
    const first = dropCardOnMap(v, [], { cardId: "battleCruiser", targets: {} }, "a");
    expect(first).toEqual({ ok: true, complete: false, targeting: { cardId: "battleCruiser", targets: { produce: "a" } } });
    // Scrap needs a hand card: the drop keeps targeting
    expect(dropCardOnMap(v, [], { cardId: "recycler", targets: {} }, null)).toMatchObject({ ok: true, complete: false });
    // The dragged copy stays with the play (identical copies, owner feedback 2026-12-16)
    expect(dropCardOnMap(v, [], { cardId: "battleCruiser", targets: {}, slot: 3 }, "a")).toMatchObject({ targeting: { slot: 3 } });
  });

  it("lists queued plays and buys and takes them back into the hand and the offers", () => {
    const v = view();
    let d = createOrderDraftState(v);
    d = addPlayCardOrder(d, v, { cardId: "trade", targets: {} }).nextState;
    d = addPlayCardOrder(d, v, { cardId: "supply", targets: { produce: "a" } }).nextState;
    d = addBuyCardOrder(d, v, "courier").nextState;
    expect(queuedCardOrders(v, d.orders).map((q) => [q.index, q.name, q.detail])).toEqual([
      [0, "Trade", "played"],
      [1, "Supply", "Produce Alpha"],
      [2, "Courier", "buy"],
    ]);
    expect(lastPlayOnPlanet(d.orders, "a")).toBe(1);
    expect(lastPlayOnPlanet(d.orders, "e")).toBe(-1);

    const noBuy = undoCardOrder(d, 2);
    expect(offersLeft(v, noBuy.orders)).toEqual(["courier", "foundry", "dreadnought"]);
    const noSupply = undoCardOrder(d, 1);
    expect(handLeft(v, noSupply.orders)).toContain("supply");
    expect(noSupply.orders).toHaveLength(2);
    // Taking back the Trade also drops the buy it paid for
    expect(undoCardOrder(d, 0).orders.map((o) => o.type)).toEqual(["PLAY_CARD"]);
    // Only card orders, valid indexes
    expect(undoCardOrder(d, 9)).toBe(d);
  });

  it("queues a voluntary discard from the hand and takes it back (DDR-004 §3)", () => {
    const v = view();
    let d = createOrderDraftState(v);
    d = addDiscardCardOrder(d, v, "strike").nextState;
    expect(handLeft(v, d.orders)).not.toContain("strike");
    expect(d.remainingBudget).toBe(2);
    expect(addDiscardCardOrder(d, v, "strike").success).toBe(false);
    expect(queuedCardOrders(v, d.orders)).toEqual([{ index: 0, type: "DISCARD_CARD", cardId: "strike", name: "Strike", detail: "discard" }]);
    expect(handLeft(v, undoCardOrder(d, 0).orders)).toContain("strike");
  });
});
