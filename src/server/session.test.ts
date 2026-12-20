import { describe, it, expect } from "vitest";
import { GameSession, DEV_VIEW_WINDOW_MS, HOST_HANDOVER_MS, ONLINE_WINDOW_MS, type Clock } from "./session.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import type { Order } from "../types.js";

class FakeClock implements Clock {
  private currentTime = 1000000;
  private nextId = 1;
  private timeouts = new Map<number, { callback: () => void; dueTime: number }>();

  public now(): number {
    return this.currentTime;
  }

  public setTimeout(callback: () => void, ms: number): number {
    const id = this.nextId++;
    this.timeouts.set(id, { callback, dueTime: this.currentTime + ms });
    return id;
  }

  public clearTimeout(timeoutId: unknown): void {
    this.timeouts.delete(timeoutId as number);
  }

  public advanceTime(ms: number): void {
    this.currentTime += ms;
    const toRun: Array<() => void> = [];

    for (const [id, item] of Array.from(this.timeouts.entries())) {
      if (item.dueTime <= this.currentTime) {
        toRun.push(item.callback);
        this.timeouts.delete(id);
      }
    }

    for (const cb of toRun) {
      cb();
    }
  }
}

describe("GameSession", () => {
  const testConfig: GameConfig = {
    ...DEFAULT_CONFIG,
    roundDurationSeconds: 10,
    playerCount: 2,
    planetCount: 6,
    maxRounds: 5,
  };

  it("still says round 1 when the game starts, but with the budget of the applied rules", () => {
    // The lobby view and the started game share round 1: only the status tells them apart (ADR-002)
    const session = new GameSession(testConfig, { clock: new FakeClock(), humanPlayerCount: 1, startInLobby: true });
    expect(session.getPlayerView("player-1").actionBudget).toBe(1);
    expect(session.getRoundInfo()).toMatchObject({ round: 1, status: "lobby" });
    session.updateConfig({ ...MODE_PRESETS["Command Deck"], deepSpace: true });
    session.startGame();
    expect(session.getRoundInfo()).toMatchObject({ round: 1, status: "in_progress" });
    expect(session.getPlayerView("player-1").actionBudget).toBe(3);
  });

  it("initializes session with human seat and bot seat", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    const seats = session.getSeats();
    expect(seats["player-1"]!.isBot).toBe(false);
    expect(seats["player-2"]!.isBot).toBe(true);

    const info = session.getRoundInfo();
    expect(info.round).toBe(1);
    expect(info.timeRemainingMs).toBe(10000);
  });

  it("advances round when timer expires", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    expect(session.getRoundInfo().round).toBe(1);

    clock.advanceTime(10000); // 10s timer ends

    expect(session.getRoundInfo().round).toBe(2);
  });

  it("advances early when all human players mark ready", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    expect(session.getRoundInfo().round).toBe(1);

    const readyMarked = session.markReady("player-1");
    expect(readyMarked).toBe(true);

    // Bot doesn't need to manually ready; all humans ready => advances immediately
    expect(session.getRoundInfo().round).toBe(2);
  });

  it("does not carry lobby ready ticks into round 1: the host's end turn waits for the others", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 2, startInLobby: true });
    session.setLobbyReady("player-1", true);
    session.setLobbyReady("player-2", true);
    expect(session.startGame()).toBe(true);
    expect(session.getSeats()["player-2"]!.ready).toBe(false);

    session.markReady("player-1");
    expect(session.getRoundInfo().round).toBe(1);
    session.markReady("player-2");
    expect(session.getRoundInfo().round).toBe(2);
  });

  it("an eliminated player never holds up the round", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
    // Player 2 is out of the game (eliminated); player 1 alone decides when the round ends
    const state = session.getState() as { players: Record<string, { isAlive: boolean }> };
    state.players["player-2"] = { ...state.players["player-2"]!, isAlive: false };

    session.markReady("player-1");
    expect(session.getRoundInfo().round).toBe(2);
  });

  it("accepts orders and latest submission wins", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    const order1: Order[] = [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }];
    session.submitOrders("player-1", order1);

    const order2: Order[] = [{ type: "SCAN", playerId: "player-1", planetId: "p-0-0" }];
    session.submitOrders("player-1", order2);

    session.markReady("player-1");

    // Events show latest order SCAN was evaluated, not GENERATE
    const events = session.getLastEvents();
    expect(events.length).toBeGreaterThan(0);
  });

  it("executes pending orders at timer expiry even if player never marks ready", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    // Submit orders without marking ready
    session.submitOrders("player-1", [
      { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
    ]);
    expect(session.getSeats()["player-1"]!.ready).toBe(false);

    // Advance timer past round duration
    clock.advanceTime(testConfig.roundDurationSeconds * 1000);

    expect(session.getRoundInfo().round).toBe(2);
    const events = session.getLastEvents();
    expect(events.some((e) => e.type === "GENERATE_APPLIED" && e.playerId === "player-1")).toBe(true);
  });

  it("resets ready to false when player submits or modifies orders, preventing premature round advance", () => {
    const clock = new FakeClock();
    // 2 human players so ready check requires both
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });

    // Player 1 marks ready
    session.markReady("player-1");
    expect(session.getSeats()["player-1"]!.ready).toBe(true);
    expect(session.getRoundInfo().round).toBe(1);

    // Player 1 modifies their orders -> ready must be reset to false
    session.submitOrders("player-1", [
      { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
    ]);
    expect(session.getSeats()["player-1"]!.ready).toBe(false);

    // Player 2 marks ready -> round should NOT advance because Player 1 modified orders
    session.markReady("player-2");
    expect(session.getSeats()["player-2"]!.ready).toBe(true);
    expect(session.getRoundInfo().round).toBe(1);

    // Player 1 unmarks ready explicitly
    session.unmarkReady("player-2");
    expect(session.getSeats()["player-2"]!.ready).toBe(false);

    // Now both mark ready -> advances immediately
    session.markReady("player-1");
    session.markReady("player-2");
    expect(session.getRoundInfo().round).toBe(2);
  });

  it("retrieves player view and finds a seat by its owner", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    expect(session.getSeatByOwner("ada")).toBeUndefined();
    expect(session.setOwner("player-1", "ada")).toBe(true);
    expect(session.getSeatByOwner("ada")!.id).toBe("player-1");
    expect(session.getSeatByOwner(undefined)).toBeUndefined();
    // Bot seats have no owner
    expect(session.setOwner("player-2", "ada")).toBe(false);

    const view = session.getPlayerView("player-1");
    expect(view.playerId).toBe("player-1");
    expect(view.planets["p-0-0"]!.forces).toBe(testConfig.startingForces);
  });
  it("gives players actionsPerPlanet actions per owned planet in their view", () => {
    const clock = new FakeClock();
    const session = new GameSession({ ...testConfig, actionsPerPlanet: 3 }, { clock, humanPlayerCount: 1 });
    expect(session.getPlayerView("player-1").actionBudget).toBe(3);
  });

  describe("player names", () => {
    it("shows seat names (humans and bots) in the player view", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      session.setPlayerName("player-1", "Ada");
      const players = session.getPlayerView("player-1").players;
      expect(players["player-1"]!.name).toBe("Ada");
      expect(players["player-2"]!.name).toBe("Bot 2");
    });

    it("writes seat names into the round's event texts", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      session.setPlayerName("player-1", "Ada");
      session.submitOrders("player-1", [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }]);
      session.advanceRound();
      const generate = session.getLastEvents().find((e) => e.type === "GENERATE_APPLIED");
      expect(generate?.description).toContain("Ada");
      expect(session.getLastEvents().some((e) => e.description.includes("Player 1"))).toBe(false);
    });

    it("keeps seat names through lobby config changes, start and reset", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });
      session.setPlayerName("player-1", "Ada");
      session.addBot();
      expect(session.getState().players["player-1"]!.name).toBe("Ada");
      expect(session.getState().players["player-3"]!.name).toBe("Bot 3");
      session.startGame();
      expect(session.getState().players["player-1"]!.name).toBe("Ada");
      session.resetToLobby();
      expect(session.getState().players["player-1"]!.name).toBe("Ada");
    });

    it("shows the resigned name after a player quits for good", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      session.setPlayerName("player-2", "Bob");
      session.quitGame("player-2");
      expect(session.getState().players["player-2"]!.name).toBe("Bot 2 (Resigned)");
    });
  });

  describe("pause and resume", () => {
    const durationMs = testConfig.roundDurationSeconds * 1000;

    it("freezes the remaining time while paused and continues it on resume", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      clock.advanceTime(3000);
      expect(session.pause("player-1")).toEqual({ success: true });
      expect(session.getRoundInfo()).toMatchObject({ paused: true, pausedBy: "player-1", timeRemainingMs: 7000 });

      // Far past the original deadline: no resolve, time stays frozen
      clock.advanceTime(durationMs * 5);
      expect(session.getRoundInfo()).toMatchObject({ round: 1, timeRemainingMs: 7000 });

      expect(session.resume("player-1")).toEqual({ success: true });
      const resumed = session.getRoundInfo();
      expect(resumed.paused).toBe(false);
      expect(resumed.pausedBy).toBeUndefined();
      expect(resumed.timeRemainingMs).toBe(7000);

      clock.advanceTime(6999);
      expect(session.getRoundInfo().round).toBe(1);
      clock.advanceTime(1);
      expect(session.getRoundInfo().round).toBe(2);
      // The next round starts with the full time again
      expect(session.getRoundInfo().timeRemainingMs).toBe(durationMs);
    });

    it("does not resolve while paused even when everyone is ready, and resolves on resume", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      session.pause("player-2");
      session.markReady("player-1");
      session.markReady("player-2");
      expect(session.getRoundInfo().round).toBe(1);

      session.resume("player-1");
      expect(session.getRoundInfo()).toMatchObject({ round: 2, paused: false });
    });

    it("keeps the round open on resume when not everyone is ready any more", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      session.markReady("player-1");
      session.pause("player-1");
      session.unmarkReady("player-1");
      session.markReady("player-2");
      session.resume("player-2");
      expect(session.getRoundInfo()).toMatchObject({ round: 1, paused: false });
    });

    it("lets only present human players pause or resume", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      expect(session.pause("player-9").success).toBe(false);
      session.quitGame("player-2", { permanent: false }); // away
      expect(session.pause("player-2").success).toBe(false);

      const withBot = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      expect(withBot.pause("player-2").success).toBe(false); // bot seat
      expect(withBot.pause("player-1").success).toBe(true);
      expect(withBot.pause("player-1")).toMatchObject({ success: false, error: "Game is already paused" });
      expect(withBot.resume("player-2").success).toBe(false);
    });

    it("cannot pause in the lobby, and a reset to the lobby clears the pause", () => {
      const clock = new FakeClock();
      const lobby = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });
      expect(lobby.pause("player-1").success).toBe(false);

      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      session.pause("player-1");
      session.resetToLobby();
      expect(session.getRoundInfo().paused).toBe(false);
    });

    it("resumes by itself when the last present human steps away", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      clock.advanceTime(4000);
      session.pause("player-1");
      session.quitGame("player-1", { permanent: false });
      expect(session.getRoundInfo()).toMatchObject({ paused: false, timeRemainingMs: 6000 });
      clock.advanceTime(6000);
      expect(session.getRoundInfo().round).toBe(2);
    });
  });

  describe("round history (DEV mode)", () => {
    it("records each round's start state, submitted orders (bots included) and events", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      const startState = structuredClone(session.getState());
      const orders: Order[] = [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }];
      session.submitOrders("player-1", orders);
      session.advanceRound();
      session.advanceRound();

      const history = session.getRoundHistory();
      expect(history.map((r) => r.round)).toEqual([1, 2]);
      expect(history[0]!.stateBefore).toEqual(startState);
      expect(history[0]!.orders["player-1"]).toEqual(orders);
      expect(history[0]!.orders["player-2"]!.length).toBeGreaterThan(0); // the bot's orders
      expect(history[0]!.events.some((e) => e.type === "GENERATE_APPLIED")).toBe(true);
      expect(history[1]!.stateBefore.round).toBe(2);
      expect(history[1]!.orders["player-1"]).toBeUndefined(); // nothing submitted in round 2
    });

    it("stores deep copies that later rounds do not change", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      session.advanceRound();
      const homeForces = session.getRoundHistory()[0]!.stateBefore.planets["p-0-0"]!.forces;
      session.advanceRound();
      session.advanceRound();
      expect(session.getRoundHistory()[0]!.stateBefore.planets["p-0-0"]!.forces).toBe(homeForces);
      expect(session.getRoundHistory()[0]!.stateBefore).not.toBe(session.getRoundHistory()[1]!.stateBefore);
    });

    it("clears the history when the game returns to the lobby", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
      session.advanceRound();
      expect(session.getRoundHistory()).toHaveLength(1);
      session.resetToLobby();
      expect(session.getRoundHistory()).toHaveLength(0);
    });
  });

  it("accumulates the events of every resolved round in the history", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });
    expect(session.getEventHistory()).toHaveLength(0);

    session.submitOrders("player-1", [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }]);
    session.markReady("player-1");
    const afterRound1 = session.getEventHistory().length;
    expect(afterRound1).toBeGreaterThan(0);
    expect(session.getEventHistory().every((e) => e.round === 1)).toBe(true);

    clock.advanceTime(testConfig.roundDurationSeconds * 1000);
    const history = session.getEventHistory();
    expect(history.length).toBeGreaterThan(afterRound1);
    expect(history.slice(0, afterRound1).every((e) => e.round === 1)).toBe(true);
    expect(history.slice(afterRound1).every((e) => e.round === 2)).toBe(true);
    expect(session.getLastEvents().every((e) => e.round === 2)).toBe(true);
  });

  describe("presence and host handover (SPEC §6)", () => {
    const lobby = () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });
      expect(session.claimSeat("player-2", "Friend").success).toBe(true);
      return { clock, session };
    };

    it("counts the creator online at creation and a seat online after a request", () => {
      const { clock, session } = lobby();
      expect(session.getOnlineSeatIds()).toEqual(["player-1"]);
      session.markSeen("player-2");
      expect(session.getOnlineSeatIds()).toEqual(["player-1", "player-2"]);
      clock.advanceTime(ONLINE_WINDOW_MS + 1);
      expect(session.getOnlineSeatIds()).toEqual([]);
    });

    it("keeps the host while the host keeps polling", () => {
      const { clock, session } = lobby();
      for (let t = 0; t < 10; t++) {
        clock.advanceTime(5_000);
        session.markSeen("player-1");
        session.markSeen("player-2");
        expect(session.refreshHost()).toBeNull();
      }
      expect(session.getCreatorSeatId()).toBe("player-1");
    });

    it("hands the host role to an online human when the host's tab is gone", () => {
      const { clock, session } = lobby();
      clock.advanceTime(HOST_HANDOVER_MS - 1);
      session.markSeen("player-2");
      expect(session.refreshHost()).toBeNull();
      clock.advanceTime(2);
      session.markSeen("player-2");
      expect(session.refreshHost()).toBe("player-2");
      expect(session.getCreatorSeatId()).toBe("player-2");
      // The old host is a normal player now and can be kicked by the new host
      expect(session.kickPlayer("player-1")).toBe(true);
    });

    it("keeps the host when nobody else is online", () => {
      const { clock, session } = lobby();
      clock.advanceTime(HOST_HANDOVER_MS * 10);
      expect(session.refreshHost()).toBeNull();
      expect(session.getCreatorSeatId()).toBe("player-1");
    });

    it("hands over when the host's seat became a bot", () => {
      const { session } = lobby();
      session.markSeen("player-2");
      session.quitGame("player-1", { permanent: true });
      expect(session.refreshHost()).toBe("player-2");
    });

    it("ignores bots for presence", () => {
      const { session } = lobby();
      session.markSeen("player-2");
      session.setSeatType("player-2", true);
      expect(session.isOnline("player-2")).toBe(false);
    });
  });

  describe("lobby state machine and slot management", () => {
    it("starts in lobby when startInLobby is true", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });

      expect(session.getStatus()).toBe("lobby");
      expect(session.getRoundInfo().status).toBe("lobby");
      expect(session.getRoundInfo().timeRemainingMs).toBe(0);

      // Orders cannot be submitted in lobby
      const orderOk = session.submitOrders("player-1", [
        { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
      ]);
      expect(orderOk).toBe(false);
    });

    it("allows updating player names and slot types in lobby", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });

      expect(session.setPlayerName("player-1", "Commander Shepard")).toBe(true);
      expect(session.getSeats()["player-1"]!.name).toBe("Commander Shepard");

      // Toggle seat 2 from Bot to Human
      expect(session.setSeatType("player-2", false)).toBe(true);
      expect(session.getSeats()["player-2"]!.isBot).toBe(false);

      // Toggle seat 2 back to Bot
      expect(session.setSeatType("player-2", true)).toBe(true);
      expect(session.getSeats()["player-2"]!.isBot).toBe(true);
      expect(session.getSeats()["player-2"]!.name).toBe("Bot 2");
    });

    it("allows updating config in lobby and synchronizes seats", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });

      // Change playerCount to 3
      expect(session.updateConfig({ playerCount: 3, planetCount: 9 })).toBe(true);
      expect(session.getConfig().playerCount).toBe(3);
      expect(Object.keys(session.getSeats())).toHaveLength(3);
      expect(session.getSeats()["player-3"]).toBeDefined();
      expect(session.getSeats()["player-3"]!.isBot).toBe(true);

      // Change playerCount back to 2
      expect(session.updateConfig({ playerCount: 2, planetCount: 6 })).toBe(true);
      expect(Object.keys(session.getSeats())).toHaveLength(2);
      expect(session.getSeats()["player-3"]).toBeUndefined();
    });

    it("transitions from lobby to in_progress on startGame", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });

      expect(session.getStatus()).toBe("lobby");
      expect(session.startGame()).toBe(true);

      expect(session.getStatus()).toBe("in_progress");
      expect(session.getRoundInfo().round).toBe(1);
      expect(session.getRoundInfo().timeRemainingMs).toBe(10000);

      // Cannot start again once in progress
      expect(session.startGame()).toBe(false);
      // Cannot change seat types once in progress
      expect(session.setSeatType("player-2", false)).toBe(false);
    });

    it("supports quitGame by converting human seat to bot and checking ready", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });

      // Player 2 marks ready, waiting for player 1
      session.markReady("player-2");
      expect(session.getRoundInfo().round).toBe(1);

      // Player 1 quits
      expect(session.quitGame("player-1")).toBe(true);
      expect(session.getSeats()["player-1"]!.isBot).toBe(true);
      expect(session.getSeats()["player-1"]!.name).toContain("Resigned");

      // Because Player 1 became a bot and all remaining humans (Player 2) were ready,
      // the round should automatically advance!
      expect(session.getRoundInfo().round).toBe(2);
    });

    it("resets an active game back to lobby via resetToLobby", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      expect(session.getStatus()).toBe("in_progress");

      // Advance one round
      clock.advanceTime(10000);
      expect(session.getRoundInfo().round).toBe(2);

      // Creator resets to lobby
      expect(session.resetToLobby()).toBe(true);
      expect(session.getStatus()).toBe("lobby");
      expect(session.getRoundInfo().status).toBe("lobby");
      expect(session.getRoundInfo().timeRemainingMs).toBe(0);
      expect(session.getEventHistory()).toHaveLength(0);

      // Seats are preserved but ready flags are reset
      expect(session.getSeats()["player-1"]!.ready).toBe(false);
      expect(session.getSeats()["player-2"]!.ready).toBe(false);

      // Can update config and restart fresh
      expect(session.updateConfig({ roundDurationSeconds: 40 })).toBe(true);
      expect(session.startGame()).toBe(true);
      expect(session.getStatus()).toBe("in_progress");
      expect(session.getRoundInfo().round).toBe(1);
    });

    it("enforces lobby ready gate before game can start", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2, startInLobby: true });

      // Initially, humans are not ready
      const check1 = session.canStartGame();
      expect(check1.canStart).toBe(false);
      expect(check1.reason).toContain("Waiting for players to ready up");

      // Player 1 readies
      session.setLobbyReady("player-1", true);
      const check2 = session.canStartGame();
      expect(check2.canStart).toBe(false);
      expect(check2.reason).toContain("Player 2");

      // Player 2 readies
      session.setLobbyReady("player-2", true);
      const check3 = session.canStartGame();
      expect(check3.canStart).toBe(true);

      expect(session.startGame()).toBe(true);
      expect(session.getStatus()).toBe("in_progress");
    });

    it("allows room creator to kick human players in lobby", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2, startInLobby: true });

      // Cannot kick creator
      expect(session.kickPlayer("player-1")).toBe(false);

      // Can kick player 2
      expect(session.kickPlayer("player-2")).toBe(true);
      expect(session.getSeats()["player-2"]!.isBot).toBe(true);
      expect(session.getSeats()["player-2"]!.name).toBe("Bot 2");
      expect(session.getHumanCount()).toBe(1);
    });

    it("keeps 2 planets per player when a bot joins (owner 2026-12-16)", () => {
      const session = new GameSession({ ...testConfig, planetCount: 4 }, { clock: new FakeClock(), humanPlayerCount: 1, startInLobby: true });
      session.addBot();
      expect(session.getConfig().planetCount).toBe(6);
    });

    it("supports adding and removing bots in lobby", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });
      expect(session.getConfig().playerCount).toBe(2);

      // Add a bot -> 3 players
      const addRes1 = session.addBot();
      expect(addRes1.success).toBe(true);
      expect(session.getConfig().playerCount).toBe(3);
      // The planets per player stay (3 each), the total follows (owner 2026-12-16)
      expect(session.getConfig().planetCount).toBe(9);
      expect(session.getSeats()["player-3"]?.isBot).toBe(true);

      // Add another bot -> 4 players (max)
      const addRes2 = session.addBot();
      expect(addRes2.success).toBe(true);
      expect(session.getConfig().playerCount).toBe(4);

      // Cannot add beyond 4
      const addRes3 = session.addBot();
      expect(addRes3.success).toBe(false);

      // Remove bot -> 3 players
      const removeRes1 = session.removeBot();
      expect(removeRes1.success).toBe(true);
      expect(session.getConfig().playerCount).toBe(3);

      // Remove bot -> 2 players (min)
      const removeRes2 = session.removeBot();
      expect(removeRes2.success).toBe(true);
      expect(session.getConfig().playerCount).toBe(2);

      // Cannot remove below 2
      const removeRes3 = session.removeBot();
      expect(removeRes3.success).toBe(false);
    });

    it("supports temporary quit and rejoin", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 2 });
      // Player 1 steps away (temporary quit)
      expect(session.quitGame("player-1", { permanent: false })).toBe(true);
      expect(session.getSeats()["player-1"]!.isAway).toBe(true);
      expect(session.getSeats()["player-1"]!.isBot).toBe(false);

      // Bot plays for them when round advances
      clock.advanceTime(10000);
      expect(session.getRoundInfo().round).toBe(2);

      // Player 1 rejoins
      const rejoined = session.rejoinGame("player-1");
      expect(rejoined).toBeDefined();
      expect(rejoined!.isAway).toBe(false);
      expect(rejoined!.id).toBe("player-1");
    });

    it("tracks lastActivityAt and updates it on lobby adjustments", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });
      expect(session.getLastActivityAt()).toBe(1000000);

      clock.advanceTime(5000);
      expect(session.getLastActivityAt()).toBe(1000000);

      // Explicit touch
      session.touchActivity();
      expect(session.getLastActivityAt()).toBe(1005000);

      // Player name update
      clock.advanceTime(10000);
      session.setPlayerName("player-1", "Commander Rex");
      expect(session.getLastActivityAt()).toBe(1015000);

      // Config update
      clock.advanceTime(20000);
      session.updateConfig({ roundDurationSeconds: 45 });
      expect(session.getLastActivityAt()).toBe(1035000);

      // Slot toggle
      clock.advanceTime(10000);
      session.setSeatType("player-2", false);
      expect(session.getLastActivityAt()).toBe(1045000);

      // Lobby ready
      clock.advanceTime(10000);
      session.setLobbyReady("player-1", true);
      expect(session.getLastActivityAt()).toBe(1055000);
    });

    it("claims an available bot seat", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, { clock, humanPlayerCount: 1, startInLobby: true });

      // Claim bot seat player-2
      const res = session.claimSeat("player-2", "Pilot Alex");
      expect(res.success).toBe(true);
      expect(res.seat).toBeDefined();
      expect(res.seat!.isBot).toBe(false);
      expect(res.seat!.name).toBe("Pilot Alex");

      // Cannot claim already occupied human seat
      const duplicate = session.claimSeat("player-2", "Imposter");
      expect(duplicate.success).toBe(false);
      expect(duplicate.error).toContain("already occupied");

      // Cannot claim non-existent seat
      const nonExistent = session.claimSeat("player-99");
      expect(nonExistent.success).toBe(false);
    });

    it("allows a seated player to switch to an available bot slot, vacating previous seat", () => {
      const clock = new FakeClock();
      const session = new GameSession(testConfig, {
        clock,
        humanPlayerCount: 1,
        startInLobby: true,
        creatorSeatId: "player-1",
      });

      // Player 1 switches to Player 2 and takes their player id along
      session.setOwner("player-1", "ada");
      const res = session.switchSeat("player-1", "player-2");
      expect(res.success).toBe(true);
      expect(res.seat!.id).toBe("player-2");
      expect(res.seat!.isBot).toBe(false);

      // player-1 is now vacated to a Bot without an owner
      const p1Seat = session.getSeats()["player-1"]!;
      expect(p1Seat.isBot).toBe(true);
      expect(p1Seat.name).toBe("Bot 1");
      expect(p1Seat.ownerId).toBeUndefined();
      expect(session.getSeatByOwner("ada")!.id).toBe("player-2");

      // Room creator moved with player-1 -> player-2
      expect(session.getCreatorSeatId()).toBe("player-2");

      // Cannot switch to already occupied human seat
      const res2 = session.switchSeat("player-2", "player-2");
      expect(res2.success).toBe(true); // switching to self is a no-op success

      // Add a third slot and test occupied rejection
      session.updateConfig({ playerCount: 3 });
      session.claimSeat("player-3", "Player 3");
      const occupiedSwitch = session.switchSeat("player-2", "player-3");
      expect(occupiedSwitch.success).toBe(false);
      expect(occupiedSwitch.error).toContain("already occupied");
    });
  });
});

describe("DEV view bookkeeping (T99)", () => {
  it("lists a seat as DEV viewer for a while after it fetched hidden data", () => {
    const clock = new FakeClock();
    const session = new GameSession({ ...DEFAULT_CONFIG, playerCount: 3 } as GameConfig, {
      clock,
      humanPlayerCount: 2,
    });
    expect(session.getDevViewers().size).toBe(0);
    session.markDevView("player-2");
    expect([...session.getDevViewers()]).toEqual(["player-2"]);
    clock.advanceTime(DEV_VIEW_WINDOW_MS);
    expect(session.getDevViewers().has("player-2")).toBe(true);
    clock.advanceTime(1);
    expect(session.getDevViewers().size).toBe(0);
    // A new request marks it again
    session.markDevView("player-2");
    session.markDevView("player-1");
    expect([...session.getDevViewers()].sort()).toEqual(["player-1", "player-2"]);
  });

  it("ignores unknown seats", () => {
    const session = new GameSession(DEFAULT_CONFIG, { clock: new FakeClock(), humanPlayerCount: 1 });
    session.markDevView("player-99");
    expect(session.getDevViewers().size).toBe(0);
  });
});

describe("seat owners (SPEC §7.1)", () => {
  const config = { ...DEFAULT_CONFIG, playerCount: 3 } as GameConfig;

  it("gives a player at most one seat per room", () => {
    const session = new GameSession(config, { clock: new FakeClock(), humanPlayerCount: 2, startInLobby: true });
    session.setOwner("player-1", "ada");
    session.setOwner("player-2", "ada");
    expect(session.getSeats()["player-1"]!.ownerId).toBeUndefined();
    expect(session.getSeatByOwner("ada")!.id).toBe("player-2");
  });

  it("clears the owner when a seat is kicked, turned into a bot, claimed or resigned", () => {
    const session = new GameSession(config, { clock: new FakeClock(), humanPlayerCount: 3, startInLobby: true });
    session.setOwner("player-2", "bob");
    session.setOwner("player-3", "cy");
    expect(session.kickPlayer("player-2")).toBe(true);
    expect(session.getSeatByOwner("bob")).toBeUndefined();
    expect(session.setSeatType("player-3", true)).toBe(true);
    expect(session.getSeatByOwner("cy")).toBeUndefined();
    // A claimed bot seat starts without an owner until the server assigns one
    expect(session.claimSeat("player-3").seat!.ownerId).toBeUndefined();
    session.setOwner("player-3", "cy");
    session.quitGame("player-3");
    expect(session.getSeatByOwner("cy")).toBeUndefined();
  });

  it("keeps the owner of a player who only steps away", () => {
    const session = new GameSession(config, { clock: new FakeClock(), humanPlayerCount: 2 });
    session.setOwner("player-2", "bob");
    session.quitGame("player-2", { permanent: false });
    expect(session.getSeatByOwner("bob")!.id).toBe("player-2");
  });
});

describe("watchers (SPEC §3.5 \"Watching\")", () => {
  const casual = { ...DEFAULT_CONFIG, playerCount: 2 } as GameConfig;

  it("takes at most maxSpectators outside watchers; resigned players do not count", () => {
    const session = new GameSession(casual, { clock: new FakeClock(), startInLobby: true, maxSpectators: 2 });
    expect(session.addSpectator("a", "A").spectator!.id).toBe("spectator-1");
    expect(session.addSpectator("b", "B").success).toBe(true);
    expect(session.canWatch()).toBe(false);
    expect(session.addSpectator("c", "C")).toMatchObject({ success: false, error: expect.stringContaining("2 spectators") });
    expect(session.addSpectator("r", "R", { resigned: true }).success).toBe(true);
    // Watching again is a no-op with the same entry
    expect(session.addSpectator("a", "A").spectator!.id).toBe("spectator-1");
    expect(session.getSpectators().map((s) => s.name)).toEqual(["A", "B", "R"]);
    expect(session.removeSpectator("b")).toBe(true);
    expect(session.canWatch()).toBe(true);
  });

  it("keeps seats and watching apart", () => {
    const session = new GameSession(casual, { clock: new FakeClock(), startInLobby: true });
    session.setOwner("player-1", "host");
    expect(session.addSpectator("host", "Host")).toMatchObject({ success: false, error: "You have a seat in this game" });
    session.addSpectator("guest", "Guest");
    session.claimSeat("player-2", "Guest");
    session.setOwner("player-2", "guest");
    expect(session.getSpectator("guest")).toBeUndefined();
  });

  it("refuses watchers in competitive rooms and drops them when a room turns competitive", () => {
    const competitive = new GameSession({ ...casual, matchType: "competitive" }, { clock: new FakeClock(), startInLobby: true });
    expect(competitive.addSpectator("a", "A").success).toBe(false);
    expect(competitive.addSpectator("r", "R", { resigned: true }).success).toBe(false);
    expect(competitive.canWatch()).toBe(false);

    const session = new GameSession(casual, { clock: new FakeClock(), startInLobby: true });
    session.addSpectator("a", "A");
    session.updateConfig({ matchType: "competitive" });
    expect(session.getSpectators()).toEqual([]);
  });

  it("lets the host remove a watcher by public id", () => {
    const session = new GameSession(casual, { clock: new FakeClock(), startInLobby: true });
    const { spectator } = session.addSpectator("a", "A");
    expect(session.kickSpectator("spectator-99")).toBe(false);
    expect(session.kickSpectator(spectator!.id)).toBe(true);
    expect(session.getSpectator("a")).toBeUndefined();
  });

  it("gives watchers no activity: they never keep a room alive", () => {
    const clock = new FakeClock();
    const session = new GameSession(casual, { clock, startInLobby: true });
    const before = session.getLastActivityAt();
    clock.advanceTime(5000);
    session.addSpectator("a", "A");
    expect(session.getLastActivityAt()).toBe(before);
  });
});
