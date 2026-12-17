/**
 * The Ready button (SPEC §6): green while the player is ready, neutral grey while not. One pure
 * function so the sidebar button and the phone dock always agree.
 */
export interface ReadyButtonState {
  label: string;
  /** "ready" = green, "not-ready" = neutral grey, "inactive" = game over or spectating */
  tone: "ready" | "not-ready" | "inactive";
  disabled: boolean;
  /** For aria-pressed: the button is a toggle */
  pressed: boolean;
  hint: string;
}

export function readyButtonState(opts: { isReady: boolean; isGameOver: boolean; spectator: boolean }): ReadyButtonState {
  if (opts.spectator) {
    return { label: "Spectating", tone: "inactive", disabled: true, pressed: false, hint: "You are out of this game and can only watch." };
  }
  if (opts.isGameOver) {
    return { label: "Game over", tone: "inactive", disabled: true, pressed: false, hint: "The game has ended." };
  }
  if (opts.isReady) {
    return {
      label: "Ready ✓",
      tone: "ready",
      disabled: false,
      pressed: true,
      hint: "Your orders are locked in. Click to change them (Not ready).",
    };
  }
  return {
    label: "Not ready",
    tone: "not-ready",
    disabled: false,
    pressed: false,
    hint: "Click when your orders are done. The round also ends when the timer runs out.",
  };
}

export interface ReadyRosterEntry {
  id: string;
  name: string;
  ready: boolean;
  isMe: boolean;
}

/**
 * Who the round waits for: the present humans still in the game (not bots, not away, not
 * surrendered or eliminated), with their ready ticks as the server reports them.
 */
export function readyRoster(
  seats: Readonly<Record<string, { id: string; name: string; isBot: boolean; ready: boolean; isAway?: boolean; surrendered?: boolean }>> | undefined,
  players: Readonly<Record<string, { isAlive: boolean }>> | undefined,
  mySeatId: string | null
): ReadyRosterEntry[] {
  if (!seats) return [];
  return Object.values(seats)
    .filter((s) => !s.isBot && !s.isAway && !s.surrendered && players?.[s.id]?.isAlive !== false)
    .sort((a, b) => Number(a.id.replace(/\D/g, "")) - Number(b.id.replace(/\D/g, "")))
    .map((s) => ({ id: s.id, name: s.name, ready: s.ready, isMe: s.id === mySeatId }));
}
