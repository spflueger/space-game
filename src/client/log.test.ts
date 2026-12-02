import { describe, it, expect } from "vitest";
import {
  buildEventLog,
  renderEventLogHtml,
  getEventIcon,
  getLogColor,
  escapeHtml,
} from "./log.js";
import { PLAYER_COLORS } from "./render.js";
import type { TurnEvent } from "../types.js";

const players = {
  "player-1": { name: "Player 1" },
  "player-2": { name: "Player 2" },
};

const ev = (round: number, type: string, playerId: string | undefined, description: string): TurnEvent => ({
  type,
  round,
  playerId,
  description,
});

const events: TurnEvent[] = [
  ev(1, "FLEET_DEPARTED", "player-1", "P1 dispatched 5 forces"),
  ev(1, "FLEET_DEPARTED", "player-2", "P2 dispatched 6 forces"),
  ev(1, "BATTLE_RESOLVED", "player-1", "P1 attacked X"),
  ev(1, "PRODUCTION_AWARDED", "player-2", "Home 2 produced 3 forces"),
  ev(2, "SCAN_PERFORMED", "player-2", "P2 scanned"),
  ev(2, "GAME_OVER", undefined, "Game over"),
];

describe("buildEventLog", () => {
  it("groups by round, newest first", () => {
    const rounds = buildEventLog(events, { players, dev: true });
    expect(rounds.map((r) => r.round)).toEqual([2, 1]);
    expect(rounds.map((r) => r.entryCount)).toEqual([2, 4]);
  });

  it("dev mode: one group per acting player in id order, game events last, order kept", () => {
    const [r2, r1] = buildEventLog(events, { players, dev: true });

    expect(r1!.grouped).toBe(true);
    expect(r1!.groups.map((g) => g.label)).toEqual(["Player 1", "Player 2"]);
    expect(r1!.groups[0]!.entries.map((e) => e.type)).toEqual(["FLEET_DEPARTED", "BATTLE_RESOLVED"]);
    expect(r1!.groups[1]!.entries.map((e) => e.type)).toEqual(["FLEET_DEPARTED", "PRODUCTION_AWARDED"]);

    expect(r2!.groups.map((g) => g.label)).toEqual(["Player 2", "Game"]);
    expect(r2!.groups[1]!.entries[0]!.text).toBe("Game over");
  });

  it("dev mode: colours every group and entry by player", () => {
    const [, r1] = buildEventLog(events, { players, dev: true });
    expect(r1!.groups[0]!.color).toBe(PLAYER_COLORS["player-1"]);
    expect(r1!.groups[1]!.color).toBe(PLAYER_COLORS["player-2"]);
    expect(r1!.groups[0]!.entries.every((e) => e.color === PLAYER_COLORS["player-1"])).toBe(true);
    expect(r1!.groups[1]!.entries.every((e) => e.color === PLAYER_COLORS["player-2"])).toBe(true);
    expect(PLAYER_COLORS["player-1"]).not.toBe(PLAYER_COLORS["player-2"]);
  });

  it("player mode: a flat list per round in chronological order", () => {
    const own = events.filter((e) => e.playerId !== "player-2");
    const [r2, r1] = buildEventLog(own, { players, dev: false });

    expect(r1!.grouped).toBe(false);
    expect(r1!.groups).toHaveLength(1);
    expect(r1!.groups[0]!.entries.map((e) => e.text)).toEqual(["P1 dispatched 5 forces", "P1 attacked X"]);
    expect(r2!.groups[0]!.entries.map((e) => e.text)).toEqual(["Game over"]);
  });

  it("falls back to the id for unknown players and a default colour", () => {
    const [round] = buildEventLog([ev(1, "FLEET_DEPARTED", "player-9", "x")], { players, dev: true });
    expect(round!.groups[0]!.label).toBe("player-9");
    expect(round!.groups[0]!.color).toBe(getLogColor("player-9"));
    expect(getLogColor(undefined)).toBe(PLAYER_COLORS.neutral);
  });

  it("returns no rounds for an empty log", () => {
    expect(buildEventLog([], { players, dev: true })).toEqual([]);
  });

  it("has an icon for every engine event type and a fallback", () => {
    for (const type of [
      "FLEET_DEPARTED",
      "REINFORCEMENTS_ARRIVED",
      "BATTLE_RESOLVED",
      "PLANET_CONQUERED",
      "PRODUCTION_AWARDED",
      "GENERATE_APPLIED",
      "GENERATE_VOID",
      "SCAN_PERFORMED",
      "SCAN_VOID",
      "ORDER_REJECTED",
      "PLAYER_ELIMINATED",
      "GAME_OVER",
    ]) {
      expect(getEventIcon(type), type).not.toBe("•");
    }
    expect(getEventIcon("SOMETHING_NEW")).toBe("•");
  });
});

describe("renderEventLogHtml", () => {
  const devRounds = buildEventLog(events, { players, dev: true });
  const playerRounds = buildEventLog(
    events.filter((e) => e.playerId !== "player-2"),
    { players, dev: false }
  );

  it("shows a hint when there are no events", () => {
    expect(renderEventLogHtml([])).toContain("No actions yet");
  });

  it("opens only the newest round by default and all groups inside it", () => {
    const html = renderEventLogHtml(devRounds);
    expect(html).toMatch(/<details class="log-round" data-log-key="r2" open>/);
    expect(html).toMatch(/<details class="log-round" data-log-key="r1">/);
    expect(html).toMatch(/<details class="log-group" data-log-key="r2:player-2" open>/);
  });

  it("keeps the state the user toggled", () => {
    const html = renderEventLogHtml(
      devRounds,
      new Map([
        ["r2", false],
        ["r1", true],
        ["r1:player-1", false],
      ])
    );
    expect(html).toMatch(/data-log-key="r2">/);
    expect(html).toMatch(/data-log-key="r1" open>/);
    expect(html).toMatch(/data-log-key="r1:player-1">/);
    expect(html).toMatch(/data-log-key="r1:player-2" open>/);
  });

  it("dev mode nests a collapsible group per player with its colour", () => {
    const html = renderEventLogHtml(devRounds);
    expect(html.match(/class="log-group"/g)).toHaveLength(4);
    expect(html).toContain(`color: ${PLAYER_COLORS["player-1"]}`);
    expect(html).toContain(`color: ${PLAYER_COLORS["player-2"]}`);
    expect(html).toContain("Round 1 <span");
  });

  it("player mode has no player groups, only round sections with colour-coded entries", () => {
    const html = renderEventLogHtml(playerRounds);
    expect(html).not.toContain("log-group");
    expect(html).toContain(`border-left-color: ${PLAYER_COLORS["player-1"]}`);
    expect(html).not.toContain("P2 ");
  });

  it("escapes event text and labels", () => {
    const rounds = buildEventLog(
      [ev(1, "FLEET_DEPARTED", "player-1", `<img src=x onerror="alert(1)"> & 'q'`)],
      { players: { "player-1": { name: "<b>Evil</b>" } }, dev: true }
    );
    const html = renderEventLogHtml(rounds);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;q&#39;");
    expect(escapeHtml("<&>")).toBe("&lt;&amp;&gt;");
  });
});
