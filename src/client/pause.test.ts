import { describe, it, expect } from "vitest";
import { canTogglePause, pausedByLabel } from "./pause.js";

describe("pause helpers", () => {
  const players = { "player-1": { name: "Ada" }, "player-2": { name: "Bob" } };

  it("offers pause only while a game is in progress", () => {
    expect(canTogglePause({ status: "in_progress", isGameOver: false })).toBe(true);
    expect(canTogglePause({ status: "in_progress", isGameOver: true })).toBe(false);
    expect(canTogglePause({ status: "lobby", isGameOver: false })).toBe(false);
    expect(canTogglePause(null)).toBe(false);
  });

  it("names who paused: you, a player's name, or the seat id", () => {
    const paused = { status: "in_progress", isGameOver: false, paused: true };
    expect(pausedByLabel({ ...paused, pausedBy: "player-1" }, players, "player-1")).toBe("you");
    expect(pausedByLabel({ ...paused, pausedBy: "player-2" }, players, "player-1")).toBe("Bob");
    expect(pausedByLabel({ ...paused, pausedBy: "player-3" }, players, "player-1")).toBe("player-3");
    expect(pausedByLabel(paused, players, "player-1")).toBe("a player");
  });

  it("is null while the timer runs", () => {
    expect(pausedByLabel({ isGameOver: false, paused: false }, players, "player-1")).toBeNull();
    expect(pausedByLabel(null, players, "player-1")).toBeNull();
  });
});
