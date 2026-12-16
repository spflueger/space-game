import { describe, expect, it } from "vitest";
import { headerReadyState, readyButtonState, readyRoster } from "./readiness.js";

describe("readyRoster (SPEC §3.9 ready list)", () => {
  const seats = {
    "player-2": { id: "player-2", name: "Bob", isBot: false, ready: false },
    "player-1": { id: "player-1", name: "Ann", isBot: false, ready: true },
    "player-3": { id: "player-3", name: "Bot", isBot: true, ready: false },
    "player-4": { id: "player-4", name: "Cid", isBot: false, ready: false },
    "player-5": { id: "player-5", name: "Dee", isBot: false, ready: false, isAway: true },
  };
  const players = {
    "player-1": { isAlive: true },
    "player-2": { isAlive: true },
    "player-3": { isAlive: true },
    "player-4": { isAlive: false },
    "player-5": { isAlive: true },
  };

  it("lists every player in seat order with their state", () => {
    const r = readyRoster(seats, players, "player-2");
    expect(r.entries.map((e) => [e.name, e.status, e.isYou])).toEqual([
      ["Ann", "ready", false],
      ["Bob", "planning", true],
      ["Bot", "bot", false],
      ["Cid", "out", false],
      ["Dee", "away", false],
    ]);
  });

  it("counts only humans still in the game", () => {
    const r = readyRoster(seats, players, null);
    expect([r.readyCount, r.humanCount]).toEqual([1, 2]);
  });

  it("leaves out seats that are not in the game and is empty without data", () => {
    expect(readyRoster(seats, { "player-1": { isAlive: true } }, null).entries).toHaveLength(1);
    expect(readyRoster(null, players, null)).toEqual({ entries: [], readyCount: 0, humanCount: 0 });
  });
});

describe("readyButtonState", () => {
  it("is green when ready and purple while planning", () => {
    expect(readyButtonState(true, false).className).toContain("btn-ready-on");
    expect(readyButtonState(false, false).className).toContain("btn-ready-off");
    expect(readyButtonState(false, false).disabled).toBe(false);
  });

  it("is disabled once the game is over", () => {
    expect(readyButtonState(true, true)).toMatchObject({ text: "Game Over", disabled: true });
  });
});

describe("headerReadyState (top bar Ready button)", () => {
  it("shows an open lock while planning and a closed lock once ready, both clickable", () => {
    expect(headerReadyState(false, false)).toMatchObject({ label: "Ready", locked: false, disabled: false });
    expect(headerReadyState(true, false)).toMatchObject({ label: "Ready", locked: true, disabled: false });
  });

  it("is disabled once the game is over", () => {
    expect(headerReadyState(true, true)).toMatchObject({ locked: false, disabled: true });
  });
});
