/**
 * Seat memory (SPEC §6): the login of a tab lives in sessionStorage, so it is gone when the tab is
 * closed. This keeps the seats this browser held, per game, in localStorage, so a new tab can offer
 * "continue as …" instead of locking the player out of their own seat (or host role). A new tab is
 * only offered the seat, never logged in silently, so testing with several tabs keeps working.
 */

export interface RememberedSeat {
  token: string;
  seatId: string;
  name: string;
  savedAt: number;
}

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

export const SEAT_MEMORY_KEY = "space_game_my_seats";
/** Older games are dropped beyond this many */
const MAX_GAMES = 10;

function readAll(store: KeyValueStore): Record<string, RememberedSeat> {
  try {
    const raw = store.getItem(SEAT_MEMORY_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(store: KeyValueStore, all: Record<string, RememberedSeat>): void {
  try {
    const kept = Object.entries(all)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, MAX_GAMES);
    store.setItem(SEAT_MEMORY_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // storage full or not available
  }
}

export function rememberSeat(
  store: KeyValueStore,
  gameId: string,
  seat: { token: string; seatId: string; name: string },
  now: number = Date.now()
): void {
  if (!gameId || !seat.token || !seat.seatId) return;
  const all = readAll(store);
  all[gameId] = { token: seat.token, seatId: seat.seatId, name: seat.name, savedAt: now };
  writeAll(store, all);
}

export function recallSeat(store: KeyValueStore, gameId: string | null): RememberedSeat | null {
  if (!gameId) return null;
  const s = readAll(store)[gameId];
  return s && typeof s.token === "string" && typeof s.seatId === "string" ? s : null;
}

export function forgetSeat(store: KeyValueStore, gameId: string): void {
  const all = readAll(store);
  if (!(gameId in all)) return;
  delete all[gameId];
  writeAll(store, all);
}

/**
 * The seat to offer a tab without its own login: remembered for this game and still a human seat
 * with the same id (a bot seat means it was kicked or resigned; then nothing is offered).
 */
export function seatToOffer(
  remembered: RememberedSeat | null,
  tabToken: string,
  seats: Readonly<Record<string, { isBot: boolean }>> | undefined
): RememberedSeat | null {
  if (!remembered || tabToken || !seats) return null;
  const seat = seats[remembered.seatId];
  return seat && !seat.isBot ? remembered : null;
}
