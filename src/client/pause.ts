/** Pause state of the round timer as the server reports it in `roundInfo` (SPEC §3.7). */
export interface PauseInfo {
  status?: string;
  isGameOver: boolean;
  paused?: boolean;
  pausedBy?: string;
}

/** The Pause / Resume button is offered while a game is running. */
export function canTogglePause(info: PauseInfo | null | undefined): boolean {
  return !!info && info.status === "in_progress" && !info.isGameOver;
}

/**
 * Who paused the game, for the paused indicator: "you" for the viewing player, otherwise the
 * player's name (falling back to the seat id). Null while the timer runs.
 */
export function pausedByLabel(
  info: PauseInfo | null | undefined,
  players: Record<string, { name: string }> | undefined,
  mySeatId: string
): string | null {
  if (!info?.paused) return null;
  if (!info.pausedBy) return "a player";
  if (info.pausedBy === mySeatId) return "you";
  return players?.[info.pausedBy]?.name ?? info.pausedBy;
}
