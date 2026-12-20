/**
 * The Ready button (SPEC §6). The label names what a press does, never the current state, and
 * the colour follows the action: green = "mark me ready", amber = "take my ready back". The
 * current state is said separately in `status`. One pure function so the top bar button and
 * the lobby always agree.
 */
export type ReadyTone = "mark-ready" | "unready" | "inactive";

export interface ReadyButtonState {
  /** What pressing the button does */
  label: string;
  /** The same action in a word, for the compact top bar on phones and tablets */
  shortLabel: string;
  /** "mark-ready" = green, "unready" = amber, "inactive" = game over or spectating */
  tone: ReadyTone;
  disabled: boolean;
  /** The player's current state, shown next to the button */
  status: string;
  hint: string;
}

export function readyButtonState(opts: {
  isReady: boolean;
  isGameOver: boolean;
  spectator: boolean;
  /** Ready is on its way to the server with the orders (ADR-002 §5) */
  readyPending?: boolean;
  /** Order changes are on their way to the server */
  syncing?: boolean;
  /** Command Deck phase (DDR-013 §1): the labels say what comes next */
  phase?: "command" | "market";
}): ReadyButtonState {
  if (opts.spectator) {
    return { label: "Spectating", shortLabel: "Spectating", tone: "inactive", disabled: true, status: "Out of the game", hint: "You are out of this game and can only watch." };
  }
  if (opts.isGameOver) {
    return { label: "Game over", shortLabel: "Game over", tone: "inactive", disabled: true, status: "Game over", hint: "The game has ended." };
  }
  if (opts.readyPending && !opts.isReady) {
    // Not confirmed yet: say so, and let the press take the Ready back
    return {
      label: "⏳ Sending… ✕ Cancel",
      shortLabel: "⏳ ✕ Cancel",
      tone: "unready",
      disabled: false,
      status: "Sending your orders",
      hint: "Your orders and Ready are on their way to the server; you are ready once it has them. Press to cancel the Ready.",
    };
  }
  if (opts.phase === "market") {
    return opts.isReady
      ? {
          label: "✎ Change buys",
          shortLabel: "✎ Change",
          tone: "unready",
          disabled: false,
          status: "✓ Done buying",
          hint: "Your buys are locked in, waiting for the others. The round resolves when everyone is done.",
        }
      : {
          label: "✓ Done buying",
          shortLabel: "✓ Done",
          tone: "mark-ready",
          disabled: false,
          status: "Market",
          hint: "Buy cards, then press Done buying. The round resolves when everyone is done or the timer runs out.",
        };
  }
  if (opts.isReady) {
    return {
      label: "✎ Change orders",
      shortLabel: "✎ Change",
      tone: "unready",
      disabled: false,
      status: "✓ You are ready",
      hint: "Your orders are locked in, waiting for the others. Press Change orders to unlock them.",
    };
  }
  return {
    label: "✓ Mark ready",
    shortLabel: "✓ Ready",
    tone: "mark-ready",
    disabled: false,
    status: opts.syncing ? "Planning · saving…" : "Planning",
    hint:
      opts.phase === "command"
        ? "Press Mark ready when your orders are done; the market phase follows. It also starts when the timer runs out."
        : "Press Mark ready when your orders are done. The round also ends when the timer runs out.",
  };
}

/** The lobby's Ready button: same rule (label = action, green = mark ready, amber = take it back). */
export function lobbyReadyButtonState(isReady: boolean): Pick<ReadyButtonState, "label" | "tone" | "status"> {
  return isReady
    ? { label: "✕ Cancel ready", tone: "unready", status: "✓ You are ready to play." }
    : { label: "✓ Mark ready to play", tone: "mark-ready", status: "You are not ready yet." };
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

/**
 * The top bar's ready count (`1/3`) and the line that names who is ready, for its tooltip and the
 * menu. Null when nobody else has to be waited for: a lone human among bots needs no count.
 */
export function readyRosterSummary(roster: readonly ReadyRosterEntry[]): { count: string; names: string } | null {
  if (roster.length < 2) return null;
  const ready = roster.filter((r) => r.ready).length;
  const names = roster.map((r) => `${r.ready ? "✓" : "…"} ${r.isMe ? "You" : r.name}`).join(" · ");
  return { count: `${ready}/${roster.length}`, names };
}
