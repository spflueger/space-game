import { describe, it, expect } from "vitest";
import { getPlayerView } from "../engine/view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState } from "../types.js";
import {
  addRetreatOrder,
  createOrderDraftState,
  draftedRelocation,
  orderActionCost,
  relocationBlockedReason,
  relocationStatus,
  toggleRelocateCapitalOrder,
} from "./orders.js";
import { creditsLeft, dropUnpaidBuys } from "./cards.js";
import { dashSegments, formatOrderDisplay, toRenderModel } from "./render.js";
import { planetCapitalStatus } from "./components/PlanetActionPanel.js";
import { deduplicatePreviewRoutes, previewMapCounts } from "./components/LobbyMapPreview.js";
import { settingHelpText } from "./settingHelp.js";

/** Client side of capital relocation and Warp routes (SPEC §3.11, §4). */

const P1 = "player-1";
const P2 = "player-2";
const config = { ...DEFAULT_CONFIG, cardMode: "commandDeck", capitalProductionRadius: 1 } as GameConfig;

function state(bank = 12): GameState {
  const planet = (id: string, ownerId: string | null, x: number, warp = false) => ({
    id,
    name: id.toUpperCase(),
    ownerId,
    forces: 5,
    productionRate: 1,
    position: { x, y: 0.5 },
    ...(warp ? { warp: true as const } : {}),
  });
  return {
    round: 4,
    turn: 4,
    planets: { c0: planet("c0", P1, 0.1), c1: planet("c1", P1, 0.3), w0: planet("w0", P1, 0.4, true), w1: planet("w1", P2, 0.6, true), e0: planet("e0", P2, 0.9) },
    routes: [
      ["c0", "c1"],
      ["c1", "w0"],
      ["w1", "e0"],
      ["c1", "e0"],
    ].flatMap(([a, b]) => [
      { from: a!, to: b!, distance: 1 },
      { from: b!, to: a!, distance: 1 },
    ]).concat([
      { from: "w0", to: "w1", distance: 1, warp: true } as never,
      { from: "w1", to: "w0", distance: 1, warp: true } as never,
    ]),
    players: {
      [P1]: { id: P1, name: "P1", isAlive: true, homePlanetId: "c0" },
      [P2]: { id: P2, name: "P2", isAlive: true, homePlanetId: "e0" },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    cards: {
      [P1]: { draw: [], hand: [], discard: [], bank, offers: ["courier"], market: [], extraDraw: 0 },
      [P2]: { draw: [], hand: [], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 },
    },
  };
}

describe("capital relocation in the order draft", () => {
  it("queues a relocation for 10 Credits and no action, and toggles it off again", () => {
    const view = getPlayerView(state(), P1, config);
    const draft = createOrderDraftState(view);
    const res = toggleRelocateCapitalOrder(draft, view, "c1");
    expect(res.success).toBe(true);
    expect(res.nextState.remainingBudget).toBe(draft.remainingBudget);
    expect(orderActionCost(draft, res.nextState.orders[0]!)).toBe(0);
    expect(creditsLeft(view, res.nextState.orders)).toBe(2);
    expect(draftedRelocation(res.nextState)).toBe("c1");
    expect(formatOrderDisplay(view, res.nextState.orders[0]!)).toBe("MOVE CAPITAL to C1 (10 Credits)");
    expect(toggleRelocateCapitalOrder(res.nextState, view, "c1").nextState.orders).toEqual([]);
  });

  it("explains why a relocation is not possible", () => {
    const view = getPlayerView(state(), P1, config);
    const draft = createOrderDraftState(view);
    expect(relocationBlockedReason(draft, view, "c0")).toBe("This planet is already your capital");
    expect(relocationBlockedReason(draft, view, "e0")).toBe("A capital can only move to a planet you control");
    expect(relocationBlockedReason(draft, getPlayerView(state(9), P1, config), "c1")).toBe("Needs 10 Credits");
    const queued = toggleRelocateCapitalOrder(draft, view, "c1").nextState;
    expect(relocationBlockedReason(queued, view, "w0")).toBe("A capital relocation is already queued this round");
    const pending = state();
    pending.players[P1] = { ...pending.players[P1]!, capitalRelocation: { planetId: "c1", orderedRound: 3, activatesAfterRound: 5 } };
    expect(relocationBlockedReason(draft, getPlayerView(pending, P1, config), "w0")).toBe("A capital relocation is already pending");
    const off = { ...config, cardMode: "off" } as GameConfig;
    expect(relocationBlockedReason(draft, getPlayerView({ ...state(), cards: undefined }, P1, off), "c1")).toContain("Command Deck");
  });

  it("is dropped like an unpaid buy when the Credits no longer cover it", () => {
    const orders = [{ type: "RELOCATE_CAPITAL" as const, playerId: P1, planetId: "c1" }];
    expect(dropUnpaidBuys(orders, 10)).toEqual(orders);
    expect(dropUnpaidBuys(orders, 9)).toEqual([]);
  });

  it("shows the pending relocation and its rounds left", () => {
    const s = state();
    s.players[P1] = { ...s.players[P1]!, capitalRelocation: { planetId: "c1", orderedRound: 3, activatesAfterRound: 5 } };
    const view = getPlayerView(s, P1, config);
    expect(relocationStatus(view)).toMatchObject({ planetId: "c1", roundsLeft: 2 });
    expect(planetCapitalStatus(view, "c1")).toBe("🏛 Capital moves here after 2 more rounds (this one included)");
    expect(planetCapitalStatus(view, "c0")).toBe("🏛 Your capital (keeps its benefits until the relocation completes)");
    expect(planetCapitalStatus(view, "w0")).toBeNull();
    expect(relocationStatus(getPlayerView({ ...s, round: 5 }, P1, config))?.roundsLeft).toBe(1);
    expect(relocationStatus(getPlayerView(state(), P1, config))).toBeNull();
  });
});

describe("Warp routes on the client", () => {
  it("marks Warp planets and Warp routes in the render model and keeps them apart from normal routes", () => {
    const model = toRenderModel(getPlayerView(state(), P1, config));
    expect(model.planets.filter((p) => p.warp).map((p) => p.id).sort()).toEqual(["w0", "w1"]);
    expect(model.routes.filter((r) => r.warp).map((r) => [r.fromId, r.toId].sort().join("-"))).toEqual(["w0-w1"]);
    expect(dashSegments(0, 0, 30, 0)).toEqual([
      [0, 0, 10, 0],
      [17, 0, 27, 0],
    ]);
  });

  it("refuses a retreat over a Warp route", () => {
    const s = state();
    s.sieges = { w1: { landed: { [P1]: 3 }, rotation: [P1], nextStart: 0 } };
    const view = getPlayerView(s, P1, config);
    const res = addRetreatOrder(createOrderDraftState(view), view, "w1", "w0");
    expect(res.success).toBe(false);
    expect(res.error).toBe("A Warp route can only be used from a Warp planet you control");
  });

  it("counts Warp planets, Warp routes and extra routes for the map preview", () => {
    const routes = [
      { from: "a", to: "b" },
      { from: "b", to: "a" },
      { from: "a", to: "b", warp: true },
      { from: "b", to: "a", warp: true },
      { from: "b", to: "c", extra: true },
      { from: "c", to: "b", extra: true },
    ];
    expect(deduplicatePreviewRoutes(routes)).toHaveLength(3);
    const planets = [
      { id: "a", name: "A", ownerId: null, warp: true },
      { id: "b", name: "B", ownerId: null, warp: true },
      { id: "c", name: "C", ownerId: "player-1" },
    ];
    expect(previewMapCounts({ planets, routes })).toEqual({ warpPlanets: 2, warpRoutes: 1, extraRoutes: 1 });
  });

  it("explains the new map settings in the admin tooltips", () => {
    expect(settingHelpText("extraRoutes")).toContain("chokepoints");
    expect(settingHelpText("extraRoutes")).toContain("0–4");
    expect(settingHelpText("capitalPlacement")).toContain("Inner Ring");
  });
});
