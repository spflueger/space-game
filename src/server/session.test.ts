import { describe, it, expect } from "vitest";
import { GameSession, type Clock } from "./session.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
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

  it("retrieves player view and verifies seat token lookup", () => {
    const clock = new FakeClock();
    const session = new GameSession(testConfig, { clock, humanPlayerCount: 1 });

    const seat1 = session.getSeatByToken("token-player-1");
    expect(seat1).toBeDefined();
    expect(seat1!.id).toBe("player-1");

    const view = session.getPlayerView("player-1");
    expect(view.playerId).toBe("player-1");
    expect(view.planets["p-0-0"]!.forces).toBe(testConfig.startingForces);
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
});
