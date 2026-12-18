import { useCallback, useEffect, useState } from "preact/hooks";
import { roomRow, sortRooms, type RoomSummary } from "../rooms.js";
import { apiFetch } from "../playerId.js";

interface RoomListProps {
  /** Opens a room this player is in, or joins a waiting room */
  onEnter: (gameId: string, action: "open" | "join") => Promise<void> | void;
  /** Watches a casual room without a seat (SPEC §3.5 "Watching") */
  onWatch?: (gameId: string) => Promise<void> | void;
  /** Closes a waiting room this player hosts */
  onClose: (gameId: string) => Promise<void>;
  /** Room currently open in this tab, highlighted */
  currentGameId?: string | null;
  /** Poll interval in ms */
  pollMs?: number;
}

/**
 * Every room on the server with its status (SPEC §7.1): waiting rooms can be joined while they
 * have an open seat, the host can close a waiting room, and a player's own rooms come first.
 */
export function RoomList({ onEnter, onWatch, onClose, currentGameId = null, pollMs = 3000 }: RoomListProps) {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/games");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRooms(Array.isArray(data.games) ? sortRooms(data.games) : []);
      setError(null);
    } catch {
      setError("Could not load the rooms. Retrying…");
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, pollMs);
    return () => clearInterval(t);
  }, [load, pollMs]);

  const run = async (id: string, fn: () => Promise<void> | void) => {
    setBusy(id);
    try {
      await fn();
    } finally {
      setBusy(null);
      load();
    }
  };

  return (
    <section class="room-list" aria-labelledby="room-list-title">
      <div class="room-list-head">
        <h2 id="room-list-title">Game rooms</h2>
        <button type="button" class="btn btn-secondary btn-sm" onClick={load} aria-label="Refresh room list">
          ↻
        </button>
      </div>
      {error && <div class="lobby-alert-error" role="alert">{error}</div>}
      {rooms === null ? (
        <p class="room-list-empty">Loading rooms…</p>
      ) : rooms.length === 0 ? (
        <p class="room-list-empty">No rooms yet. Create the first one below.</p>
      ) : (
        <ul class="room-list-items">
          {rooms.map((room) => {
            const row = roomRow(room);
            return (
              <li key={row.id} class={`room-item${row.id === currentGameId ? " room-current" : ""}`} data-room-id={row.id}>
                <div class="room-main">
                  <div class="room-title">
                    {row.title}
                    {row.mine && <span class="room-mine">You're in</span>}
                    {row.watching && <span class="room-mine">👁 Watching</span>}
                  </div>
                  <div class="room-details">{row.details}</div>
                </div>
                <span class={`room-status ${row.statusClass}`}>{row.statusLabel}</span>
                <div class="room-actions">
                  {row.action && (
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      disabled={busy === row.id}
                      onClick={() => run(row.id, () => onEnter(row.id, row.action!))}
                    >
                      {row.action === "open" ? "Open" : "Join"}
                    </button>
                  )}
                  {row.canWatch && onWatch && (
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      disabled={busy === row.id}
                      title="Watch this game without a seat"
                      onClick={() => run(row.id, () => onWatch(row.id))}
                    >
                      👁 Watch
                    </button>
                  )}
                  {row.canClose && (
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      disabled={busy === row.id}
                      onClick={() => {
                        if (confirm(`Close room ${row.id}? Everyone in it goes back to the room list.`)) {
                          run(row.id, () => onClose(row.id));
                        }
                      }}
                    >
                      Close
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
