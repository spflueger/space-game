import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import type { RoundRecord, TurnEvent } from "../types.js";
import {
  buildMoveList,
  devRequestUrls,
  godView,
  historyBoard,
  historyOrderMarkers,
  roundEndState,
  stepHistory,
} from "./devHistory.js";

const config = { ...DEFAULT_CONFIG, fogHidesOwnership: true };
const state = createInitialState(config);
const players = { "player-1": { name: "Ada" }, "player-2": { name: "Bot 2" } };

describe("devRequestUrls", () => {
  it("never requests the history in the USER view", () => {
    expect(devRequestUrls("game-1", false)).toEqual({
      stateUrl: "/api/games/game-1/state",
      historyUrl: null,
      downloadUrl: null,
    });
  });

  it("requests the revealed state, the history and the download in the DEV view", () => {
    expect(devRequestUrls("game-1", true)).toEqual({
      stateUrl: "/api/games/game-1/state?revealAll=true",
      historyUrl: "/api/games/game-1/history",
      downloadUrl: "/api/games/game-1/history?download=1",
    });
  });
});

describe("godView", () => {
  it("shows true owners, forces and every fleet", () => {
    const withFleet = {
      ...state,
      fleets: [{ id: "f1", ownerId: "player-2", from: "p-1-0", to: "p-1-1", forces: 3, remainingDistance: 1 }],
    };
    const view = godView(withFleet, "player-1", config);
    expect(view.planets["p-1-0"]).toMatchObject({ ownerId: "player-2", forces: 10 });
    expect(view.planets["p-0-1"]!.forces).toBe(state.planets["p-0-1"]!.forces);
    expect(view.fleets).toHaveLength(1);
    expect(view.playerId).toBe("player-1");
  });

  it("shows every siege, also those the viewer is not part of (DDR-003 §4)", () => {
    const sieged = { ...state, sieges: { "p-1-1": { landed: { "player-2": 4 }, rotation: ["player-2"], nextStart: 0 } } };
    const view = godView(sieged, "player-1", config);
    expect(view.planets["p-1-1"]).toMatchObject({ contested: true, landed: { "player-2": 4 } });
  });
});

describe("godView in Deep Space (DDR-010 §3.5)", () => {
  const deep = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 3 } as GameConfig;
  /** A past round's board: player-2 has a fleet in space flying to a point, player-1 knows little */
  const past = () => {
    const s = createInitialState(deep);
    const home2 = Object.values(s.planets).find((p) => p.ownerId === "player-2")!;
    s.fleets = [
      {
        id: "e1",
        ownerId: "player-2",
        from: home2.id,
        to: "",
        forces: 6,
        remainingDistance: 1,
        fromPos: { ...home2.position! },
        toPos: { x: 0.5, y: 0.5 },
        totalRounds: 2,
        supply: 2,
      },
    ];
    return { s, home2 };
  };

  it("shows a past round like the live DEV view: every planet with owner and units, every fleet with its target", () => {
    const { s, home2 } = past();
    const view = godView(s, "player-1", deep);
    expect(Object.keys(view.planets).sort()).toEqual(Object.keys(s.planets).sort());
    expect(view.planets[home2.id]).toMatchObject({ ownerId: "player-2", forces: home2.forces });
    expect(Object.values(view.planets).some((p) => p.ownerUnknown)).toBe(false);
    expect(view.spottedFleets).toEqual([
      expect.objectContaining({ id: "e1", ownerId: "player-2", forces: 6, target: { at: { x: 0.5, y: 0.5 }, planetId: null } }),
    ]);
  });

  it("the normal player view of the same board stays fogged", () => {
    const { s, home2 } = past();
    const view = getPlayerView(s, "player-1", deep);
    expect(Object.keys(view.planets).length).toBeLessThan(Object.keys(s.planets).length);
    expect(view.planets[home2.id]).toBeUndefined();
    expect(view.fleets).toEqual([]);
    expect(view.spottedFleets ?? []).toEqual([]);
    expect(view.allCards).toBeUndefined();
  });
});

describe("buildMoveList", () => {
  it("lists conquests, eliminations and game over per round", () => {
    const events: TurnEvent[] = [
      { type: "GENERATE_APPLIED", round: 1, playerId: "player-1", description: "x" },
      {
        type: "PLANET_CONQUERED",
        round: 1,
        playerId: "player-1",
        planetId: "p-0-1",
        description: "Ada conquered Sector 1 - 1 from Neutral",
        data: { previousOwnerId: null },
      },
      { type: "PLAYER_ELIMINATED", round: 1, playerId: "player-2", description: "Bot 2 has been eliminated" },
    ];
    const rounds: RoundRecord[] = [
      { round: 1, stateBefore: state, orders: {}, events },
      { round: 2, stateBefore: state, orders: {}, events: [] },
    ];
    expect(buildMoveList(rounds, players)).toEqual([
      {
        round: 1,
        items: [
          { icon: "⚔", text: `Ada took ${state.planets["p-0-1"]!.name} from Neutral` },
          { icon: "💀", text: "Bot 2 has been eliminated" },
        ],
      },
      { round: 2, items: [] },
    ]);
  });
});

describe("stepHistory", () => {
  it("moves between rounds and back to live (null)", () => {
    expect(stepHistory(null, 3, "prev")).toBe(2);
    expect(stepHistory(2, 3, "prev")).toBe(1);
    expect(stepHistory(0, 3, "prev")).toBe(0);
    expect(stepHistory(1, 3, "next")).toBe(2);
    expect(stepHistory(2, 3, "next")).toBeNull();
    expect(stepHistory(null, 3, "next")).toBeNull();
    expect(stepHistory(2, 3, "first")).toBe(0);
    expect(stepHistory(1, 3, "live")).toBeNull();
    expect(stepHistory(null, 0, "prev")).toBeNull();
  });
});

describe("historyOrderMarkers", () => {
  const points = Object.fromEntries(
    Object.values(state.planets).map((p, i) => [p.id, { x: i * 50, y: i * 30, radius: 10 }])
  );

  it("draws every player's orders and fleets in transit, read-only, from each player's side", () => {
    const record: RoundRecord = {
      round: 1,
      stateBefore: {
        ...state,
        fleets: [{ id: "f1", ownerId: "player-2", from: "p-1-0", to: "p-1-2", forces: 4, remainingDistance: 1 }],
      },
      orders: {
        "player-1": [
          { type: "SEND_FORCES", playerId: "player-1", planetId: "p-0-0", toPlanetId: "p-0-2", forces: 5 },
          { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
        ],
        "player-2": [{ type: "SCAN", playerId: "player-2", planetId: "p-1-0" }],
      },
      events: [],
    };
    const view = godView(record.stateBefore, "player-1", config);
    const markers = historyOrderMarkers(record, view, points, 2);
    expect(markers.arrows.map((a) => [a.key, a.forces, a.kind])).toEqual([
      ["player-1:p-0-0->p-0-2", 5, "attack"],
      ["player-2:p-1-0->p-1-2", 4, "attack"],
    ]);
    expect(markers.arrows.every((a) => !a.canIncrease && !a.canDecrease)).toBe(true);
    expect(markers.badges.map((b) => b.key).sort()).toEqual(["player-1:gen-p-0-0", "player-2:scan-p-1-0"]);
  });
});

describe("history start / end boards (T96)", () => {
  const at = (round: number) => ({ ...state, round });
  const record = {
    rounds: [
      { round: 1, stateBefore: at(1), orders: {}, events: [] },
      { round: 2, stateBefore: at(2), orders: {}, events: [] },
    ] as RoundRecord[],
    currentState: at(3),
  };

  it("ends a round on the next round's start, the last one on the current state", () => {
    expect(roundEndState(record, 0)!.round).toBe(2);
    expect(roundEndState(record, 1)!.round).toBe(3);
    expect(roundEndState(record, 2)).toBeNull();
    expect(roundEndState(record, -1)).toBeNull();
  });

  it("shows the start with orders, the start without orders while replaying, then the end", () => {
    expect(historyBoard(record, 0, "start")).toMatchObject({ showOrders: true, shows: "start" });
    expect(historyBoard(record, 0, "start")!.state.round).toBe(1);
    expect(historyBoard(record, 0, "playing")).toMatchObject({ showOrders: false, shows: "start" });
    expect(historyBoard(record, 0, "end")).toMatchObject({ showOrders: false, shows: "end" });
    expect(historyBoard(record, 0, "end")!.state.round).toBe(2);
    expect(historyBoard(record, 5, "start")).toBeNull();
  });

  it("falls back to the start board when the end is unknown", () => {
    const noCurrent = { rounds: record.rounds, currentState: undefined as unknown as typeof state };
    expect(historyBoard(noCurrent, 1, "end")).toMatchObject({ shows: "start", showOrders: false });
  });
});
