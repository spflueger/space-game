import { describe, it, expect, vi } from "vitest";
import { addGenerateOrder, addSendForcesOrder, applyServerPlanning, createOrderDraftState, draftAfterPoll, draftFromOrders, sameOrders } from "./orders.js";
import { createTabSync, TAB_CHANNEL } from "./tabSync.js";
import { lobbyReadyButtonState, readyButtonState, readyRoster, readyRosterSummary } from "./readyState.js";
import { roomRow, sortRooms, type RoomSummary } from "./rooms.js";
import { applyFormEdit, planetsPerPlayerOptions } from "./components/AdminPanel.js";
import { SETTING_HELP, settingHelpText } from "./settingHelp.js";
import { DEFAULT_CONFIG, planetCountOptions } from "../config.js";
import type { PlayerView } from "../engine/view.js";

const view: PlayerView = {
  round: 1,
  playerId: "player-1",
  actionBudget: 3,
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
  },
  routes: [
    { from: "p-0", to: "p-1", distance: 1 },
    { from: "p-1", to: "p-0", distance: 1 },
  ],
};

describe("draftFromOrders (cross-tab order sync)", () => {
  it("rebuilds the same draft a tab built by hand", () => {
    let draft = createOrderDraftState(view);
    draft = addSendForcesOrder(draft, view, "p-0", "p-1", 4).nextState;
    draft = addGenerateOrder(draft, view, "p-0").nextState;
    const rebuilt = draftFromOrders(view, draft.orders);
    expect(rebuilt).toEqual(draft);
    expect(rebuilt.remainingBudget).toBe(1);
    expect(rebuilt.allocatedForcesByPlanet["p-0"]).toBe(4);
  });

  it("gives an empty draft for no orders and compares order lists exactly", () => {
    expect(draftFromOrders(view, [])).toEqual(createOrderDraftState(view));
    const a = [{ type: "GENERATE" as const, playerId: "player-1", planetId: "p-0" }];
    expect(sameOrders(a, [...a])).toBe(true);
    expect(sameOrders(a, [])).toBe(false);
  });
});

describe("draftAfterPoll (ADR-002: no budget copy outlives its view)", () => {
  const lobbyView: PlayerView = { ...view, actionBudget: 1 };

  it("takes the new budget when the game starts in round 1 (lobby 1 action, Command Deck 3)", () => {
    const lobby = { roundInfo: { round: 1, status: "lobby" }, view: lobbyView };
    const started = { roundInfo: { round: 1, status: "in_progress" }, view };
    const first = draftAfterPoll(null, lobby, null)!;
    expect(first.draft.remainingBudget).toBe(1);
    const after = draftAfterPoll(lobby, started, first.draft)!;
    expect(after.reset).toBe(true);
    expect(after.draft.totalBudget).toBe(3);
    expect(after.draft.remainingBudget).toBe(3);
  });

  it("keeps the orders but takes budget and forces from a changed view in the same round", () => {
    const before = { roundInfo: { round: 1, status: "in_progress" }, view: lobbyView };
    const now = { roundInfo: { round: 1, status: "in_progress" }, view };
    const draft = addGenerateOrder(createOrderDraftState(lobbyView), lobbyView, "p-0").nextState;
    expect(draft.remainingBudget).toBe(0);
    const after = draftAfterPoll(before, now, draft)!;
    expect(after.reset).toBe(false);
    expect(after.draft.orders).toEqual(draft.orders);
    expect(after.draft.remainingBudget).toBe(2);
    expect(draftAfterPoll(now, { ...now }, after.draft)).toBeNull();
  });
});

describe("applyServerPlanning (ADR-002: the server's numbers replace the preview)", () => {
  it("shows the server's actions and forces left", () => {
    const draft = addSendForcesOrder(createOrderDraftState(view), view, "p-0", "p-1", 4).nextState;
    const shown = applyServerPlanning({ ...draft, remainingBudget: 99 }, view, { budget: 3, actionsLeft: 2, forcesLeft: { "p-0": 6 } });
    expect(shown.totalBudget).toBe(3);
    expect(shown.remainingBudget).toBe(2);
    expect(shown.spentBudget).toBe(1);
    expect(shown.allocatedForcesByPlanet["p-0"]).toBe(4);
    expect(shown.orders).toEqual(draft.orders);
  });
});

describe("tab sync channel", () => {
  it("passes valid messages on and ignores junk", () => {
    const opened: string[] = [];
    const channel = { postMessage: vi.fn(), close: vi.fn(), onmessage: null as null | ((e: { data: unknown }) => void) };
    const received: unknown[] = [];
    const sync = createTabSync((m) => received.push(m), (name) => {
      opened.push(name);
      return channel;
    });
    expect(opened).toEqual([TAB_CHANNEL]);
    channel.onmessage!({ data: { type: "refresh", gameId: "game-1" } });
    channel.onmessage!({ data: { type: "name", name: "Ada" } });
    channel.onmessage!({ data: { type: "refresh", gameId: 5 } });
    channel.onmessage!({ data: "nope" });
    expect(received).toEqual([{ type: "refresh", gameId: "game-1" }, { type: "name", name: "Ada" }]);
    sync.post({ type: "refresh", gameId: null });
    expect(channel.postMessage).toHaveBeenCalledWith({ type: "refresh", gameId: null });
    sync.close();
    expect(channel.close).toHaveBeenCalled();
  });

  it("is a harmless no-op without BroadcastChannel", () => {
    const sync = createTabSync(() => undefined, () => null);
    expect(() => sync.post({ type: "name", name: "x" })).not.toThrow();
    expect(() => sync.close()).not.toThrow();
  });
});

describe("Ready button state", () => {
  it("names the action of a press, green to mark ready and amber to take it back", () => {
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false })).toMatchObject({ tone: "mark-ready", label: "✓ Mark ready", status: "Planning", disabled: false });
    expect(readyButtonState({ isReady: true, isGameOver: false, spectator: false })).toMatchObject({ tone: "unready", label: "✎ Change orders", status: "✓ You are ready", disabled: false });
  });

  it("uses the same rule in the lobby", () => {
    expect(lobbyReadyButtonState(false)).toMatchObject({ tone: "mark-ready", label: "✓ Mark ready to play" });
    expect(lobbyReadyButtonState(true)).toMatchObject({ tone: "unready", label: "✕ Cancel ready" });
  });

  it("is off for spectators and after the game", () => {
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: true })).toMatchObject({ tone: "inactive", disabled: true, label: "Spectating" });
    expect(readyButtonState({ isReady: true, isGameOver: true, spectator: false })).toMatchObject({ tone: "inactive", disabled: true });
  });

  it("lists the present humans still in the game with their ready ticks", () => {
    const seats = {
      "player-1": { id: "player-1", name: "Ada", isBot: false, ready: true },
      "player-2": { id: "player-2", name: "Bot 2", isBot: true, ready: false },
      "player-3": { id: "player-3", name: "Out", isBot: false, ready: false, surrendered: true },
      "player-4": { id: "player-4", name: "Bea", isBot: false, ready: false },
      "player-10": { id: "player-10", name: "Gone", isBot: false, ready: false },
    };
    const players = { "player-10": { isAlive: false } };
    expect(readyRoster(seats, players, "player-4")).toEqual([
      { id: "player-1", name: "Ada", ready: true, isMe: false },
      { id: "player-4", name: "Bea", ready: false, isMe: true },
    ]);
    expect(readyRoster(undefined, undefined, null)).toEqual([]);
  });

  it("has a short label for the compact top bar", () => {
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false }).shortLabel).toBe("✓ Ready");
    expect(readyButtonState({ isReady: true, isGameOver: false, spectator: false }).shortLabel).toBe("✎ Change");
  });

  it("sums up who is ready for the top bar, and stays quiet for a lone human", () => {
    expect(
      readyRosterSummary([
        { id: "player-1", name: "Ada", ready: true, isMe: false },
        { id: "player-4", name: "Bea", ready: false, isMe: true },
      ])
    ).toEqual({ count: "1/2", names: "✓ Ada · … You" });
    expect(readyRosterSummary([{ id: "player-1", name: "Ada", ready: false, isMe: true }])).toBeNull();
    expect(readyRosterSummary([])).toBeNull();
  });
});

describe("room list rows", () => {
  const base: RoomSummary = {
    id: "game-3",
    phase: "waiting",
    playerCount: 3,
    planetCount: 12,
    humanCount: 1,
    openSeats: 2,
    round: 1,
    creatorSeatId: "player-1",
    hostName: "Ada",
    hostOnline: false,
    mySeatId: null,
  };

  it("offers Join for a waiting room with open seats and marks an away host", () => {
    const row = roomRow(base);
    expect(row).toMatchObject({ action: "join", canClose: false, statusLabel: "Waiting", statusClass: "room-waiting", mine: false });
    expect(row.title).toContain("Ada (away)");
  });

  it("offers Open for own rooms, Close only to the host of a waiting room, nothing for full or finished rooms", () => {
    expect(roomRow({ ...base, mySeatId: "player-1" })).toMatchObject({ action: "open", canClose: true });
    expect(roomRow({ ...base, mySeatId: "player-2" })).toMatchObject({ action: "open", canClose: false });
    expect(roomRow({ ...base, openSeats: 0 }).action).toBeNull();
    expect(roomRow({ ...base, phase: "active", round: 4 })).toMatchObject({ action: null, statusLabel: "Active · round 4" });
    expect(roomRow({ ...base, phase: "completed", mySeatId: "player-1" })).toMatchObject({ action: "open", canClose: false, statusLabel: "Completed" });
  });

  it("offers Watch for casual rooms with room for a watcher, and Open for rooms this player watches", () => {
    expect(roomRow({ ...base, canWatch: true })).toMatchObject({ action: "join", canWatch: true, watching: false });
    expect(roomRow({ ...base, phase: "active", canWatch: true })).toMatchObject({ action: null, canWatch: true });
    // Competitive or full rooms say canWatch: false
    expect(roomRow({ ...base, canWatch: false }).canWatch).toBe(false);
    // Players in a seat never get Watch
    expect(roomRow({ ...base, mySeatId: "player-1", canWatch: true }).canWatch).toBe(false);
    const watched = roomRow({ ...base, phase: "active", watching: true, canWatch: true, spectatorCount: 2 });
    expect(watched).toMatchObject({ action: "open", watching: true, canWatch: false });
    expect(watched.details).toContain("👁 2");
    expect(sortRooms([{ ...base, id: "game-x", createdAt: 9 }, { ...base, id: "game-w", watching: true, createdAt: 1 }]).map((r) => r.id)).toEqual([
      "game-w",
      "game-x",
    ]);
  });

  it("sorts own rooms first, then waiting, active and completed, newest first", () => {
    const rooms: RoomSummary[] = [
      { ...base, id: "game-q", phase: "completed", createdAt: 100 },
      { ...base, id: "game-c", phase: "active", createdAt: 200 },
      { ...base, id: "game-z", createdAt: 300 },
      { ...base, id: "game-a", createdAt: 400 },
      { ...base, id: "game-m", phase: "active", mySeatId: "player-2", createdAt: 500 },
    ];
    // Random room ids: the order comes from the creation time, never from the id
    expect(sortRooms(rooms).map((r) => r.id)).toEqual(["game-m", "game-a", "game-z", "game-c", "game-q"]);
  });
});

describe("lobby planet count selector", () => {
  it("keeps the planets per player when the player count changes, never an invalid value (owner 2026-12-16)", () => {
    expect(applyFormEdit({ playerCount: 4, planetCount: 28 }, "playerCount", 3)).toMatchObject({ playerCount: 3, planetCount: 21 });
    expect(applyFormEdit({ playerCount: 3, planetCount: 18 }, "playerCount", 4)).toMatchObject({ playerCount: 4, planetCount: 24 });
    // 33 per player do not fit 4 players: the map limit
    expect(applyFormEdit({ playerCount: 3, planetCount: 99 }, "playerCount", 4)).toMatchObject({ planetCount: 100 });
    expect(applyFormEdit({ playerCount: 3, planetCount: 99 }, "playerCount", 2)).toMatchObject({ planetCount: 66 });
    expect(planetsPerPlayerOptions(4)).toEqual(Array.from({ length: 24 }, (_, i) => i + 2));
    expect(applyFormEdit({ playerCount: 4, planetCount: 20 }, "planetCount", 21)).toMatchObject({ planetCount: 20 });
    expect(applyFormEdit({ playerCount: 4, planetCount: 20 }, "planetCount", 22)).toMatchObject({ planetCount: 24 });
    // Other fields are untouched
    expect(applyFormEdit({ playerCount: 4, planetCount: 20, seed: 1 }, "seed", 7)).toEqual({ playerCount: 4, planetCount: 20, seed: 7 });
  });

  it("produces only offered values for every player count and input", () => {
    for (const from of [2, 3, 4]) {
      for (const to of [2, 3, 4]) {
        for (const planets of planetCountOptions(from)) {
          const next = applyFormEdit({ playerCount: from, planetCount: planets }, "playerCount", to);
          expect(planetCountOptions(to)).toContain(next.planetCount);
        }
      }
    }
  });
});

describe("setting help", () => {
  it("explains every lobby setting with at least two value examples", () => {
    const fields = Object.keys(DEFAULT_CONFIG).filter(
      (k) => !["startingDeck", "marketDeck", "sectorBonusPool"].includes(k)
    );
    for (const f of fields) {
      expect(SETTING_HELP[f], f).toBeDefined();
      expect(SETTING_HELP[f]!.examples.length, f).toBeGreaterThanOrEqual(2);
    }
    expect(settingHelpText("planetCount")).toContain("multiples of the player count");
    expect(settingHelpText("unknown")).toBe("");
  });
});
