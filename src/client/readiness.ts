/**
 * Ready button and ready list (SPEC §3.9): who has ended the round, shown on the map, and the
 * state of the own Ready button (green = ready, purple = still planning).
 */

export interface ReadySeat {
  id: string;
  name: string;
  isBot: boolean;
  ready: boolean;
  isAway?: boolean;
}

export type ReadyStatus = "ready" | "planning" | "bot" | "away" | "out";

export interface ReadyRosterEntry {
  id: string;
  name: string;
  status: ReadyStatus;
  isYou: boolean;
}

export interface ReadyRoster {
  entries: ReadyRosterEntry[];
  /** Humans still in the game who have pressed Ready */
  readyCount: number;
  /** Humans still in the game (bots, away and eliminated seats never hold up a round) */
  humanCount: number;
}

/**
 * Every player of the game with their ready state, in seat order. The ready flags come from the
 * public seat list (no hidden data); `players` decides who is in the game and who is out.
 */
export function readyRoster(
  seats: Readonly<Record<string, ReadySeat>> | null | undefined,
  players: Readonly<Record<string, { isAlive: boolean }>> | null | undefined,
  ownSeatId: string | null
): ReadyRoster {
  if (!seats || !players) return { entries: [], readyCount: 0, humanCount: 0 };
  const entries = Object.values(seats)
    .filter((s) => players[s.id] !== undefined)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((s): ReadyRosterEntry => {
      const status: ReadyStatus =
        players[s.id]!.isAlive === false ? "out" : s.isBot ? "bot" : s.isAway ? "away" : s.ready ? "ready" : "planning";
      return { id: s.id, name: s.name, status, isYou: s.id === ownSeatId };
    });
  const humans = entries.filter((e) => e.status === "ready" || e.status === "planning");
  return { entries, readyCount: humans.filter((e) => e.status === "ready").length, humanCount: humans.length };
}

export interface ReadyButtonState {
  text: string;
  /** Short text for the compact dock button */
  short: string;
  className: string;
  disabled: boolean;
}

/** The own Ready button: green when ready, purple while still planning. */
export function readyButtonState(isReady: boolean, isGameOver: boolean): ReadyButtonState {
  if (isGameOver) return { text: "Game Over", short: "Game Over", className: "btn btn-ready-off", disabled: true };
  if (isReady) return { text: "✓ Ready · click to undo", short: "✓ Ready", className: "btn btn-ready-on", disabled: false };
  return { text: "Mark Ready (end turn)", short: "Ready?", className: "btn btn-ready-off", disabled: false };
}
