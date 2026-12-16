import { describe, it, expect } from "vitest";
import { fleetMarkers, spottedMarkers, parsePointTarget, pointTargetId, rangeRings, toNormalized, toServerOrders, toWorld, flightRoundsTo } from "./deepSpace.js";
import { addSendForcesOrder, createOrderDraftState, setFlyOrder, toggleSurveyOrder } from "./orders.js";
import { getReachablePlanetIds, toRenderModel } from "./render.js";
import type { PlayerView } from "../engine/view.js";

/** Deep Space on the map (DDR-010). */
function view(): PlayerView {
  return {
    playerId: "player-1",
    round: 2,
    planets: {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 10, productionRate: 1, position: { x: 0.5, y: 0.5 } },
      b: { id: "b", name: "B", ownerId: null, forces: null, productionRate: 1, position: { x: 0.6, y: 0.5 }, ownerUnknown: true },
    },
    routes: [],
    players: { "player-1": { id: "player-1", name: "P1", isAlive: true } },
    fleets: [
      { id: "f1", ownerId: "player-1", from: "a", to: "", forces: 4, remainingDistance: 0, fromPos: { x: 0.5, y: 0.5 }, toPos: { x: 0.5, y: 0.7 }, totalRounds: 2, supply: 1, stranded: true },
      { id: "f2", ownerId: "player-1", from: "a", to: "b", forces: 3, remainingDistance: 1, fromPos: { x: 0.5, y: 0.5 }, toPos: { x: 0.7, y: 0.5 }, totalRounds: 2, supply: 1 },
    ],
    actionBudget: 1,
    deepSpace: { unit: 0.1, hitRadius: 0.02, mapRadius: 0.4, supplyRounds: 2, fleetVision: 0.2, surveyRange: 2, scanRange: 1.5, strandedOrderCostsAction: false },
  } as unknown as PlayerView;
}

describe("Deep Space map helpers (DDR-010)", () => {
  it("round-trips point targets and sends them to the server as toPoint", () => {
    const id = pointTargetId({ x: 0.25, y: 0.75 });
    expect(id).toBe("@0.2500,0.7500");
    expect(parsePointTarget(id)).toEqual({ x: 0.25, y: 0.75 });
    expect(parsePointTarget("p-1")).toBeNull();
    const orders = toServerOrders([{ type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: id, forces: 2 }]);
    expect(orders[0]).toMatchObject({ toPlanetId: "", toPoint: { x: 0.25, y: 0.75 } });
  });

  it("keeps the map at its full scale and projects points both ways", () => {
    const model = toRenderModel(view(), 800, 800);
    expect(model.projection!.scale).toBeCloseTo(340 / 0.4);
    expect(model.planets.find((p) => p.id === "b")!.ownerUnknown).toBe(true);
    const w = toWorld(model, { x: 0.3, y: 0.6 });
    const back = toNormalized(model, w.x, w.y);
    expect(back.x).toBeCloseTo(0.3);
    expect(back.y).toBeCloseTo(0.6);
    expect(rangeRings(view(), model)!.oneRound).toBeCloseTo(0.12 * (340 / 0.4));
    expect(flightRoundsTo(view(), { x: 0.5, y: 0.5 }, { x: 0.61, y: 0.5 }, true)).toBe(1);
    expect(flightRoundsTo(view(), { x: 0.5, y: 0.5 }, { x: 0.65, y: 0.5 }, false)).toBe(2);
  });

  it("marks own fleets in space with their supplies; stranded ones say so", () => {
    const m = fleetMarkers(view(), toRenderModel(view(), 800, 800));
    expect(m.map((f) => [f.id, f.stranded, f.roundsLeft, f.supply])).toEqual([
      ["f1", true, 0, 1],
      ["f2", false, 1, 1],
    ]);
    expect(m[0]!.tooltip).toContain("stranded");
  });

  it("shows enemy fleets seen in open space, units and owner only when known (Q20)", () => {
    const v = view();
    (v as { spottedFleets?: unknown }).spottedFleets = [
      { id: "x", ownerId: null, at: { x: 0.4, y: 0.4 }, forces: null, stranded: false },
      { id: "y", ownerId: "player-1", at: { x: 0.6, y: 0.6 }, forces: 5, stranded: true },
    ];
    const m = spottedMarkers(v, toRenderModel(v, 800, 800));
    expect(m.map((f) => [f.id, f.label, f.ownerId])).toEqual([
      ["x", "?", null],
      ["y", "5", "player-1"],
    ]);
    expect(m[0]!.tooltip).toContain("Unknown fleet");
  });

  it("drafts sends to any known planet or a point, Surveys and free Fly orders", () => {
    const v = view();
    expect(getReachablePlanetIds(v, "a")).toEqual(["b"]);
    let draft = createOrderDraftState(v);
    const sent = addSendForcesOrder(draft, v, "a", pointTargetId({ x: 0.4, y: 0.4 }), 2);
    expect(sent.success).toBe(true);
    expect(addSendForcesOrder(draft, v, "a", pointTargetId({ x: 1.4, y: 0.4 }), 2).success).toBe(false);
    draft = toggleSurveyOrder(draft, v, "a").nextState;
    expect(draft.remainingBudget).toBe(0);
    const fly = setFlyOrder(draft, v, "f1", "a");
    expect(fly.success).toBe(true);
    expect(fly.nextState.remainingBudget).toBe(0);
    // A second Fly order for the same fleet replaces the first
    const again = setFlyOrder(fly.nextState, v, "f1", "b").nextState;
    expect(again.orders.filter((o) => o.type === "FLY")).toHaveLength(1);
    expect(setFlyOrder(draft, v, "f2", "a").success).toBe(false);
    // Toggling the Survey again removes it
    expect(toggleSurveyOrder(draft, v, "a").nextState.orders.some((o) => o.type === "SURVEY")).toBe(false);
  });
});
