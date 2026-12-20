import { describe, it, expect } from "vitest";
import {
  assaultChip,
  deepTargetAt,
  fleetMarkers,
  flightPreview,
  headingDeg,
  isLaneFlight,
  roundsLabel,
  shipFormation,
  spottedMarkers,
  parsePointTarget,
  pointTargetId,
  rangeRings,
  toNormalized,
  toServerOrders,
  toWorld,
  flightRoundsTo,
  flightTooFar,
} from "./deepSpace.js";
import {
  addSendForcesOrder,
  createOrderDraftState,
  nextSendTag,
  removeDraftOrder,
  retargetSendOrders,
  setFlyOrder,
  toggleSurveyOrder,
} from "./orders.js";
import { addPlayCardOrder, cardMarkers, cardTargetError, nextTargetKind, queuedFleetAssault } from "./cards.js";
import { cardRefAt, cardRefSpots, dropCardOnMap, queuedCardOrders, validCardTargets } from "./cardDrag.js";
import { buildOrderMarkers } from "./feedback.js";
import { getReachablePlanetIds, toRenderModel } from "./render.js";
import type { PlayerView } from "../engine/view.js";

/** Deep Space on the map (DDR-012). */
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

describe("Deep Space map helpers (DDR-012)", () => {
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
    expect(rangeRings(view(), model, "a")!.scan).toBeCloseTo(0.15 * (340 / 0.4));
    expect(rangeRings(view(), model, "a")!.survey).toBeCloseTo(0.2 * (340 / 0.4));
    // A Long-range Scanner on the planet: both reach 1 unit further
    const scanned = view();
    scanned.planets.a!.equipment = { planetId: "a", cardId: "longRangeScanner", ownerId: "player-1", lives: 0, roundsLeft: 2 };
    expect(rangeRings(scanned, model, "a")!.scan).toBeCloseTo(0.25 * (340 / 0.4));
    expect(rangeRings(scanned, model, "a")!.survey).toBeCloseTo(0.3 * (340 / 0.4));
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
    expect(m[0]!.target).toBeNull();
  });

  it("DEV and spectator views: a spotted fleet points to its target and says where it flies", () => {
    const v = view();
    (v as { spottedFleets?: unknown }).spottedFleets = [
      { id: "z", ownerId: "player-1", at: { x: 0.4, y: 0.5 }, forces: 3, stranded: false, target: { at: { x: 0.6, y: 0.5 }, planetId: "a" } },
    ];
    const model = toRenderModel(v, 800, 800);
    const [m] = spottedMarkers(v, model);
    expect(m!.target).not.toBeNull();
    expect(m!.target!.x).toBeGreaterThan(m!.x);
    expect(m!.heading).toBeCloseTo(0);
    expect(m!.tooltip).toContain("flying to");
  });

  it("lets a send along a shown lane take 2 rounds (DDR-014 §4)", () => {
    const v = view();
    v.deepSpace!.maxFlightRounds = 1;
    v.planets.c = { id: "c", name: "C", ownerId: null, forces: null, productionRate: 1, position: { x: 0.7, y: 0.5 } };
    // c is 2 rounds away: too far in open space, fine along a lane
    expect(getReachablePlanetIds(v, "a")).toEqual(["b"]);
    expect(flightTooFar(v, { x: 0.5, y: 0.5 }, "c", "a")).toMatch(/^Too far/);
    expect(flightPreview(v, { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 }, true, { onLane: true })!.tooFar).toBe(false);
    v.routes = [
      { from: "a", to: "c", distance: 1 },
      { from: "c", to: "a", distance: 1 },
    ];
    expect(getReachablePlanetIds(v, "a")).toEqual(["b", "c"]);
    expect(flightTooFar(v, { x: 0.5, y: 0.5 }, "c", "a")).toBeNull();
    expect(addSendForcesOrder(createOrderDraftState(v), v, "a", "c", 2).success).toBe(true);
  });

  it("refuses flights longer than the room's limit and says so on the drag label (owner Q30)", () => {
    const v = view();
    v.deepSpace!.maxFlightRounds = 1;
    v.planets.c = { id: "c", name: "C", ownerId: null, forces: null, productionRate: 1, position: { x: 0.75, y: 0.5 } };
    // b is 1 round away (hit radius counted), a point 1.5 units away 2 rounds, c 3
    expect(getReachablePlanetIds(v, "a")).toEqual(["b"]);
    const far = flightPreview(v, { x: 0.5, y: 0.5 }, { x: 0.65, y: 0.5 }, false)!;
    expect(far).toMatchObject({ rounds: 2, tooFar: true });
    expect(far.label).toBe("2 rounds · too far (max 1 round)");
    expect(flightPreview(v, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }, true)!.tooFar).toBe(false);
    expect(flightTooFar(v, { x: 0.5, y: 0.5 }, "c")).toBe("Too far: 3 rounds, at most 1 round per flight");
    const draft = createOrderDraftState(v);
    expect(addSendForcesOrder(draft, v, "a", pointTargetId({ x: 0.65, y: 0.5 }), 2)).toMatchObject({ success: false, error: expect.stringContaining("Too far") });
    expect(addSendForcesOrder(draft, v, "a", "b", 2).success).toBe(true);
    // A stranded fleet's Fly counts from where it waits (0.5, 0.7)
    expect(setFlyOrder(draft, v, "f1", "c").success).toBe(false);
    expect(setFlyOrder(draft, v, "f1", pointTargetId({ x: 0.5, y: 0.62 })).success).toBe(true);
    // Moving a queued point target beyond the limit is refused too
    const sent = addSendForcesOrder(draft, v, "a", pointTargetId({ x: 0.55, y: 0.5 }), 2).nextState;
    expect(retargetSendOrders(sent, v, "a", pointTargetId({ x: 0.55, y: 0.5 }), pointTargetId({ x: 0.7, y: 0.5 })).success).toBe(false);
    // 0 = no limit
    v.deepSpace!.maxFlightRounds = 0;
    expect(getReachablePlanetIds(v, "a").sort()).toEqual(["b", "c"]);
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

  it("points fleets along their flight and gives a selected fleet its info lines", () => {
    const m = fleetMarkers(view(), toRenderModel(view(), 800, 800));
    // f1 arrived going down (stranded: keeps that heading), f2 flies right
    expect(m[0]!.heading).toBeCloseTo(90);
    expect(m[1]!.heading).toBeCloseTo(0);
    expect(m[1]!.info).toEqual(["3 units → B", "Arrives in 1 round", "Supplies: 1 round"]);
    expect(m[0]!.info[0]).toBe("4 units stranded");
  });

  it("draws a fleet as three ships in a wedge pointing along the heading", () => {
    const right = shipFormation(100, 100, 0, 1);
    expect(right).toHaveLength(3);
    expect(right[0]).toMatchObject({ x: 104.5, y: 100, angle: 0 });
    // The wingmen sit behind the leader, one on each side
    expect(right[1]!.x).toBeLessThan(100);
    expect(right[1]!.y).toBeCloseTo(94.5);
    expect(right[2]!.y).toBeCloseTo(105.5);
    const down = shipFormation(0, 0, 90, 2);
    expect(down[0]!.x).toBeCloseTo(0);
    expect(down[0]!.y).toBeCloseTo(9);
    expect(down.every((p) => p.angle === 90)).toBe(true);
    expect(headingDeg(0, 0, 0, -5)).toBeCloseTo(-90);
    expect(headingDeg(1, 1, 1, 1, 45)).toBe(45);
  });

  it("labels a flight's rounds and warns when the supplies run out on the way", () => {
    const v = view();
    expect(roundsLabel(1)).toBe("1 round");
    expect(roundsLabel(3)).toBe("3 rounds");
    // unit 0.1, supplies 2: a planet 3 rounds away is fine (2 rounds in space), a point 3 rounds away is not
    const from = { x: 0.5, y: 0.5 };
    expect(flightPreview(v, from, { x: 0.8, y: 0.5 }, true)).toEqual({ rounds: 3, label: "3 rounds", outOfSupplies: false, tooFar: false });
    expect(flightPreview(v, from, { x: 0.8, y: 0.5 }, false)).toEqual({
      rounds: 3,
      label: "3 rounds · supplies run out",
      outOfSupplies: true,
      tooFar: false,
    });
    // A lane needs no supplies; a stranded fleet counts with what it has left
    expect(flightPreview(v, from, { x: 0.9, y: 0.5 }, true, { onLane: true })!.outOfSupplies).toBe(false);
    expect(flightPreview(v, from, { x: 0.62, y: 0.5 }, false, { supply: 1 })!.outOfSupplies).toBe(true);
    expect(flightPreview({ ...v, deepSpace: undefined }, from, from, false)).toBeNull();
    expect(isLaneFlight({ ...v, routes: [{ from: "b", to: "a" }] } as unknown as typeof v, "a", "b")).toBe(true);
    expect(isLaneFlight(v, "a", "b")).toBe(false);
  });

  it("finds the drop target: a planet under or right next to the pointer, else the point", () => {
    const v = view();
    const model = toRenderModel(v, 800, 800);
    const b = model.planets.find((p) => p.id === "b")!;
    const onB = deepTargetAt(v, model, b.x + b.radius + 4, b.y, 800, 1, false);
    expect(onB).toMatchObject({ id: "b", toPlanet: true, point: { x: 0.6, y: 0.5 }, onMap: true });
    const empty = toWorld(model, { x: 0.3, y: 0.3 });
    const point = deepTargetAt(v, model, empty.x, empty.y, 800, 1, false);
    expect(point.toPlanet).toBe(false);
    expect(parsePointTarget(point.id)!.x).toBeCloseTo(0.3);
    const off = toWorld(model, { x: 1.3, y: 0.3 });
    expect(deepTargetAt(v, model, off.x, off.y, 800, 1, false).onMap).toBe(false);
  });

  it("moves a queued flight to a point to another point or a planet, keeping its units", () => {
    const v = view();
    const p1 = pointTargetId({ x: 0.4, y: 0.4 });
    const p2 = pointTargetId({ x: 0.3, y: 0.2 });
    let draft = createOrderDraftState({ ...v, actionBudget: 3 });
    draft = addSendForcesOrder(draft, v, "a", p1, 2).nextState;
    draft = addSendForcesOrder(draft, v, "a", p1, 3).nextState;
    const moved = retargetSendOrders(draft, v, "a", p1, p2);
    expect(moved.success).toBe(true);
    expect(moved.nextState.orders.map((o) => (o.type === "SEND_FORCES" ? [o.toPlanetId, o.forces] : null))).toEqual([
      [p2, 2],
      [p2, 3],
    ]);
    expect(moved.nextState.allocatedForcesByPlanet.a).toBe(5);
    expect(moved.nextState.remainingBudget).toBe(draft.remainingBudget);
    expect(retargetSendOrders(draft, v, "a", p1, "b").nextState.orders.every((o) => o.type !== "SEND_FORCES" || o.toPlanetId === "b")).toBe(true);
    // Not onto the origin, off the map, a route without orders, or outside Deep Space
    expect(retargetSendOrders(draft, v, "a", p1, "a").success).toBe(false);
    expect(retargetSendOrders(draft, v, "a", p1, pointTargetId({ x: 1.5, y: 0.2 })).success).toBe(false);
    expect(retargetSendOrders(draft, v, "a", p2, p1).success).toBe(false);
    expect(retargetSendOrders(draft, { ...v, deepSpace: undefined }, "a", p1, p2).success).toBe(false);
  });
});

describe("Deep Space Assault on fleets (DDR-012 §7)", () => {
  function cardView(): PlayerView {
    const v = view();
    v.cardMode = "commandDeck";
    // One send and three plays of 1 action each (DDR-010 §2)
    v.actionBudget = 5;
    v.fleets[1]!.assault = 2;
    v.cards = { hand: ["strike", "raider", "raider", "supply"], bank: 0, offers: [] } as unknown as PlayerView["cards"];
    return v;
  }

  it("tags every Deep Space send, keeping tags unique; no tags outside Deep Space", () => {
    const v = cardView();
    let draft = createOrderDraftState(v);
    draft = addSendForcesOrder(draft, v, "a", "b", 2).nextState;
    draft = addSendForcesOrder(draft, v, "a", pointTargetId({ x: 0.4, y: 0.4 }), 1).nextState;
    expect(draft.orders.map((o) => (o.type === "SEND_FORCES" ? o.tag : null))).toEqual(["s1", "s2"]);
    expect(nextSendTag(removeDraftOrder(draft, 0).orders)).toBe("s3");
    const plain = { ...v, deepSpace: undefined, routes: [{ from: "a", to: "b", distance: 1 }] } as PlayerView;
    const sent = addSendForcesOrder(createOrderDraftState(plain), plain, "a", "b", 2).nextState.orders[0];
    expect(sent).not.toHaveProperty("tag");
  });

  it("takes own fleets and queued sends as targets, never planets", () => {
    const v = cardView();
    const draft = addSendForcesOrder(createOrderDraftState(v), v, "a", "b", 2).nextState;
    const t = { cardId: "strike", targets: {} };
    expect(nextTargetKind(v, t)).toBe("fleet");
    expect([...validCardTargets(v, draft.orders, t)].sort()).toEqual(["fleet:f1", "fleet:f2", "send:s1"]);
    expect(cardTargetError(v, draft.orders, t, "b")).toContain("goes on one of your fleets");
    expect(cardTargetError(v, draft.orders, t, "send:s9")).not.toBeNull();
    expect(dropCardOnMap(v, draft.orders, t, null)).toEqual({ ok: false, error: "Drop Strike on one of your fleets or a flight arrow" });
    expect(dropCardOnMap(v, draft.orders, t, "send:s1")).toMatchObject({ ok: true, complete: true, targeting: { targets: { assault: "send:s1" } } });
    // Outside Deep Space the planet rules stay
    expect(nextTargetKind({ deepSpace: undefined }, t)).toBe("attackPlanet");
  });

  it("shows the Assault on the fleet badge and the arrow, Ally bonuses included, and names the target", () => {
    const v = cardView();
    let draft = addSendForcesOrder(createOrderDraftState(v), v, "a", "b", 2).nextState;
    draft = addPlayCardOrder(draft, v, { cardId: "raider", targets: { assault: "send:s1" } }).nextState;
    draft = addPlayCardOrder(draft, v, { cardId: "raider", targets: { assault: "fleet:f2" } }).nextState;
    draft = addPlayCardOrder(draft, v, { cardId: "strike", targets: { assault: "fleet:f1" } }).nextState;
    // Two Raiders: their Ally bonus (+1 Assault, DDR-010 §5) goes to their own target
    expect(Object.fromEntries(queuedFleetAssault(draft.orders))).toEqual({ "send:s1": 2, "fleet:f2": 2, "fleet:f1": 1 });
    const model = toRenderModel(v, 800, 800);
    const markers = fleetMarkers(v, model, draft.orders);
    expect(markers.map((m) => [m.id, m.assault])).toEqual([
      ["f1", 1],
      ["f2", 4],
    ]);
    expect(assaultChip(4)).toBe("⚔−4");
    expect(assaultChip(0)).toBeNull();
    expect(markers[1]!.info.at(-1)).toContain("Assault 4");
    const points = { a: { x: 0, y: 0, radius: 10 }, b: { x: 200, y: 0, radius: 10 } };
    const arrow = buildOrderMarkers(draft.orders, v, points, 2).arrows[0]!;
    expect(arrow).toMatchObject({ cardTarget: "send:s1", assault: 2 });
    // No planet marker for a fleet's Assault
    expect(cardMarkers(draft.orders, points)).toEqual([]);
    expect(queuedCardOrders(v, draft.orders).map((q) => q.detail)).toEqual(["Assault fleet → B", "Assault fleet → B", "Assault fleet → deep space"]);
  });

  it("moves plays to the route's other send when a send goes, else back to the hand", () => {
    const v = cardView();
    let draft = addSendForcesOrder(createOrderDraftState(v), v, "a", "b", 2).nextState;
    draft = addSendForcesOrder(draft, v, "a", "b", 1).nextState;
    draft = addPlayCardOrder(draft, v, { cardId: "strike", targets: { assault: "send:s2" } }).nextState;
    draft = removeDraftOrder(draft, 1);
    expect(draft.orders.find((o) => o.type === "PLAY_CARD")).toMatchObject({ targets: { assault: "send:s1" } });
    draft = removeDraftOrder(draft, 0);
    expect(draft.orders).toEqual([]);
  });

  it("finds the fleet or arrow under a drop point", () => {
    const spots = cardRefSpots([{ id: "f1", x: 0, y: 0 }], [{ cardTarget: "send:s1", labelX: 100, labelY: 0, x2: 200, y2: 0 }, { labelX: 50, labelY: 50, x2: 60, y2: 60 }], {
      fleet: 20,
      disc: 15,
      end: 10,
    });
    expect(spots).toHaveLength(3);
    expect(cardRefAt(spots, 5, 5)).toBe("fleet:f1");
    expect(cardRefAt(spots, 108, 0)).toBe("send:s1");
    expect(cardRefAt(spots, 195, 3)).toBe("send:s1");
    expect(cardRefAt(spots, 150, 0)).toBeNull();
  });
});
