import { describe, it, expect } from "vitest";
import { GameSession, type Clock } from "./session.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { Order } from "../types.js";

class FakeClock implements Clock {
  private time = 1_000_000;
  private nextId = 1;
  private readonly timeouts = new Map<number, { cb: () => void; due: number }>();
  now(): number {
    return this.time;
  }
  setTimeout(cb: () => void, ms: number): number {
    const id = this.nextId++;
    this.timeouts.set(id, { cb, due: this.time + ms });
    return id;
  }
  clearTimeout(id: unknown): void {
    this.timeouts.delete(id as number);
  }
  advance(ms: number): void {
    this.time += ms;
    for (const [id, t] of [...this.timeouts]) {
      if (t.due <= this.time) {
        this.timeouts.delete(id);
        t.cb();
      }
    }
  }
}

const config: GameConfig = { ...DEFAULT_CONFIG, playerCount: 3, planetCount: 9, roundDurationSeconds: 10, maxRounds: 20 };

function threeHumans(clock = new FakeClock()) {
  const session = new GameSession(config, { clock, humanPlayerCount: 3 });
  return { session, clock };
}

const ownedBy = (session: GameSession, playerId: string) =>
  Object.values(session.getState().planets).filter((p) => p.ownerId === playerId);

describe("GameSession surrender and spectators (SPEC §3.5)", () => {
  it("makes the player a spectator at once, and their planets neutral at the next resolution", () => {
    const { session } = threeHumans();
    const homes = ownedBy(session, "player-3").map((p) => ({ id: p.id, forces: p.forces }));
    expect(session.surrender("player-3")).toEqual({ success: true });
    expect(session.isSpectator("player-3")).toBe(true);
    // Simultaneous: nothing changes on the board until the round resolves
    expect(ownedBy(session, "player-3")).toHaveLength(homes.length);
    expect(session.getRoundInfo().round).toBe(1);

    session.advanceRound();
    expect(ownedBy(session, "player-3")).toHaveLength(0);
    const state = session.getState();
    expect(state.players["player-3"]).toMatchObject({ isAlive: false, surrendered: true });
    // Units stay on the now neutral home planet (production only goes to owners)
    for (const h of homes) expect(state.planets[h.id]!.forces).toBe(h.forces);
    expect(state.isGameOver).toBe(false);
    expect(session.getEventHistory().some((e) => e.type === "PLAYER_SURRENDERED" && e.playerId === "player-3")).toBe(true);
  });

  it("records the surrender in the round history so the round replays from stateBefore", () => {
    const { session } = threeHumans();
    session.surrender("player-2");
    session.advanceRound();
    const [record] = session.getRoundHistory();
    expect(record!.surrendered).toEqual(["player-2"]);
    expect(record!.stateBefore.players["player-2"]!.surrendered).toBe(true);
    expect(record!.events[0]!.type).toBe("PLAYER_SURRENDERED");
    expect(record!.orders["player-2"]).toBeUndefined();
  });

  it("drops the surrendering player's queued orders and refuses any further action", () => {
    const { session } = threeHumans();
    const home = ownedBy(session, "player-1")[0]!;
    const orders: Order[] = [{ type: "GENERATE", playerId: "player-1", planetId: home.id }];
    expect(session.submitOrders("player-1", orders)).toBe(true);
    session.surrender("player-1");
    expect(session.getPendingOrders("player-1")).toEqual([]);
    expect(session.submitOrders("player-1", orders)).toBe(false);
    expect(session.markReady("player-1")).toBe(false);
    expect(session.pause("player-1").success).toBe(false);
    expect(session.surrender("player-1").success).toBe(false);
  });

  it("does not let a spectator hold up the round: the others' ready resolves it", () => {
    const { session } = threeHumans();
    session.surrender("player-1");
    session.markReady("player-2");
    expect(session.getRoundInfo().round).toBe(1);
    session.markReady("player-3");
    expect(session.getRoundInfo().round).toBe(2);
  });

  it("resolves at once and ends the game when only one player is left", () => {
    const clock = new FakeClock();
    const session = new GameSession({ ...config, playerCount: 2, planetCount: 6 }, { clock, humanPlayerCount: 2 });
    session.surrender("player-2");
    const info = session.getRoundInfo();
    expect(info.isGameOver).toBe(true);
    expect(info.winnerId).toBe("player-1");
    expect(session.getStatus()).toBe("game_over");
    // The winner can no longer act either
    expect(session.markReady("player-1")).toBe(false);
  });

  it("treats an eliminated player as a spectator too, but not anyone in the lobby", () => {
    const lobby = new GameSession(config, { humanPlayerCount: 3, startInLobby: true });
    expect(lobby.isSpectator("player-1")).toBe(false);
    expect(lobby.surrender("player-1").success).toBe(false);

    const { session } = threeHumans();
    expect(session.isSpectator("player-2")).toBe(false);
    session.surrender("player-2");
    session.advanceRound();
    expect(session.isSpectator("player-2")).toBe(true);
  });

  it("lets the bots play on when the last present human surrenders while paused", () => {
    const clock = new FakeClock();
    const session = new GameSession(config, { clock, humanPlayerCount: 1 });
    expect(session.pause("player-1").success).toBe(true);
    session.surrender("player-1");
    expect(session.isPaused()).toBe(false);
    clock.advance(10_000);
    expect(session.getRoundInfo().round).toBe(2);
    expect(ownedBy(session, "player-1")).toHaveLength(0);
  });

  it("clears surrenders when the room goes back to the lobby", () => {
    const { session } = threeHumans();
    session.surrender("player-2");
    session.resetToLobby();
    expect(session.getSeats()["player-2"]!.surrendered).toBeUndefined();
    expect(session.isSpectator("player-2")).toBe(false);
  });
});

describe("GameSession profile binding", () => {
  it("binds one seat per profile per room and moves the binding with a seat switch", () => {
    const session = new GameSession(config, { humanPlayerCount: 1, startInLobby: true });
    expect(session.bindProfile("player-1", "prof-a")).toBe(true);
    expect(session.getSeatByProfile("prof-a")!.id).toBe("player-1");
    // Bots cannot be bound
    expect(session.bindProfile("player-2", "prof-b")).toBe(false);

    session.switchSeat("player-1", "player-3");
    expect(session.getSeatByProfile("prof-a")!.id).toBe("player-3");
    expect(session.getSeats()["player-1"]!.profileId).toBeUndefined();
  });

  it("drops the binding when a seat is kicked, turned into a bot or resigned", () => {
    const session = new GameSession(config, { humanPlayerCount: 3, startInLobby: true });
    session.bindProfile("player-2", "kicked");
    session.bindProfile("player-3", "botted");
    session.kickPlayer("player-2");
    session.setSeatType("player-3", true);
    expect(session.getSeatByProfile("kicked")).toBeUndefined();
    expect(session.getSeatByProfile("botted")).toBeUndefined();

    const running = new GameSession(config, { humanPlayerCount: 2 });
    running.bindProfile("player-2", "resigned");
    running.quitGame("player-2", { permanent: true });
    expect(running.getSeatByProfile("resigned")).toBeUndefined();
  });

  it("keeps planet counts valid when seats are added or removed at the 100-planet limit", () => {
    const session = new GameSession({ ...config, playerCount: 2, planetCount: 100 }, { humanPlayerCount: 1, startInLobby: true });
    expect(session.addBot().success).toBe(true);
    expect(session.getConfig()).toMatchObject({ playerCount: 3, planetCount: 99 });
    expect(session.addBot().success).toBe(true);
    expect(session.getConfig()).toMatchObject({ playerCount: 4, planetCount: 100 });
    expect(session.removeBot().success).toBe(true);
    expect(session.getConfig().planetCount % 3).toBe(0);
    expect(session.getConfig().planetCount).toBeLessThanOrEqual(100);
  });
});
