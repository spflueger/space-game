import { describe, it, expect } from "vitest";
import { GameSession, type Clock } from "./session.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import type { Order } from "../types.js";

/** The market phase on the server (DDR-013): command phase, market phase, then one resolution. */

class FakeClock implements Clock {
  private time = 1_000_000;
  private nextId = 1;
  private readonly timeouts = new Map<number, { callback: () => void; due: number }>();
  now(): number {
    return this.time;
  }
  setTimeout(callback: () => void, ms: number): number {
    const id = this.nextId++;
    this.timeouts.set(id, { callback, due: this.time + ms });
    return id;
  }
  clearTimeout(id: unknown): void {
    this.timeouts.delete(id as number);
  }
  advanceTime(ms: number): void {
    this.time += ms;
    for (const [id, t] of [...this.timeouts.entries()]) {
      if (t.due <= this.time) {
        this.timeouts.delete(id);
        t.callback();
      }
    }
  }
}

const deckConfig = {
  ...DEFAULT_CONFIG,
  ...MODE_PRESETS["Command Deck"],
  creditsExpire: false,
  playerCount: 2,
  planetCount: 12,
  roundDurationSeconds: 60,
  marketDurationSeconds: 20,
  maxRounds: 30,
} as GameConfig;

function setup(config: GameConfig = deckConfig, humanPlayerCount = 2) {
  const clock = new FakeClock();
  const session = new GameSession(config, { clock, humanPlayerCount });
  return { clock, session };
}

const home = (session: GameSession, seat: string) => session.getState().players[seat]!.homePlanetId!;

describe("GameSession market phase (DDR-013)", () => {
  it("runs a round through the command phase and the market phase before it resolves", () => {
    const { session } = setup();
    expect(session.getRoundInfo()).toMatchObject({ round: 1, phase: "command" });

    session.markReady("player-1");
    session.markReady("player-2");
    // The command phase is over, the round is not resolved yet, and ready starts over
    expect(session.getRoundInfo()).toMatchObject({ round: 1, phase: "market" });
    expect(session.getSeats()["player-1"]!.ready).toBe(false);
    expect(session.getRoundHistory()).toHaveLength(0);

    session.markReady("player-1");
    expect(session.getRoundInfo().phase).toBe("market");
    session.markReady("player-2");
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command" });
    expect(session.getRoundHistory()).toHaveLength(1);
  });

  it("uses the round timer for the command phase and marketDurationSeconds for the market phase", () => {
    const { clock, session } = setup();
    expect(session.getRoundInfo().timeRemainingMs).toBe(60_000);
    clock.advanceTime(60_000);
    expect(session.getRoundInfo()).toMatchObject({ round: 1, phase: "market", timeRemainingMs: 20_000 });
    clock.advanceTime(19_999);
    expect(session.getRoundInfo().phase).toBe("market");
    clock.advanceTime(1);
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command", timeRemainingMs: 60_000 });
  });

  it("keeps buys out of the command phase and locks the command orders in the market phase", () => {
    const { session } = setup();
    const offer = session.getPlayerView("player-1").cards!.offers[0]!;
    const buy: Order = { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: offer };
    const scan: Order = { type: "SCAN", playerId: "player-1", planetId: home(session, "player-1") };
    session.submitOrders("player-1", [scan, buy]);
    expect(session.getPendingOrders("player-1")).toEqual([scan]);

    session.markReady("player-1");
    session.markReady("player-2");
    // A market submission without the scan still keeps it: command orders are locked
    session.submitOrders("player-1", [buy]);
    expect(session.getPendingOrders("player-1")).toEqual([scan, buy]);
    // Buys can be taken back
    session.submitOrders("player-1", []);
    expect(session.getPendingOrders("player-1")).toEqual([scan]);
  });

  it("pauses the market phase and resumes it with the time that was left", () => {
    const { clock, session } = setup();
    clock.advanceTime(60_000);
    clock.advanceTime(5_000);
    expect(session.pause("player-1").success).toBe(true);
    clock.advanceTime(100_000);
    expect(session.getRoundInfo()).toMatchObject({ round: 1, phase: "market", paused: true, timeRemainingMs: 15_000 });
    expect(session.resume("player-1").success).toBe(true);
    clock.advanceTime(15_000);
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command" });
  });

  it("refuses instant plays in the market phase and rerolls in the command phase", () => {
    const { session } = setup();
    expect(session.reroll("player-1")).toEqual({ success: false, error: "Rerolls are only possible in the market phase" });
    session.markReady("player-1");
    session.markReady("player-2");
    const card = session.getPlayerView("player-1").cards!.hand[0]!;
    const play = { type: "PLAY_CARD" as const, playerId: "player-1", planetId: "", cardId: card };
    expect(session.instantPlay("player-1", play)).toEqual({
      success: false,
      error: "Cards are only played in the command phase",
    });
    expect(session.reroll("player-1").success).toBe(true);
  });

  it("has no market phase without the Command Deck", () => {
    const { session } = setup({ ...DEFAULT_CONFIG, playerCount: 2, planetCount: 12, roundDurationSeconds: 60 });
    session.markReady("player-1");
    session.markReady("player-2");
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command" });
  });

  it("skips the market phase when no present human is left: bots buy at resolution", () => {
    const { clock, session } = setup(deckConfig, 1);
    session.quitGame("player-1", { permanent: false });
    clock.advanceTime(60_000);
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command" });
  });

  it("ends the market phase when the last human who is not ready steps away", () => {
    const { session } = setup();
    session.markReady("player-1");
    session.markReady("player-2");
    session.markReady("player-1");
    session.quitGame("player-2", { permanent: false });
    expect(session.getRoundInfo()).toMatchObject({ round: 2, phase: "command" });
  });
});
