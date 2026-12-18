/** A room as `GET /api/games` lists it (SPEC §7.1). */
export interface RoomSummary {
  id: string;
  phase: "waiting" | "active" | "completed";
  playerCount: number;
  planetCount?: number;
  humanCount: number;
  openSeats: number;
  onlineCount?: number;
  round: number;
  creatorSeatId: string;
  hostName: string | null;
  hostOnline?: boolean;
  mySeatId: string | null;
  /** Creation time (server clock), for the newest-first order */
  createdAt?: number;
  /** Watchers in the room (SPEC §3.5 "Watching") */
  spectatorCount?: number;
  /** A casual room with room for one more watcher */
  canWatch?: boolean;
  /** This player watches the room */
  watching?: boolean;
}

export interface RoomRow {
  id: string;
  title: string;
  statusLabel: string;
  statusClass: "room-waiting" | "room-active" | "room-completed";
  details: string;
  mine: boolean;
  /** "open" for a room this player is in or watches, "join" for a waiting room with a free seat */
  action: "open" | "join" | null;
  /** This player watches the room */
  watching: boolean;
  /** Offer 👁 Watch: a casual room with room for a watcher that this player is not in */
  canWatch: boolean;
  /** The host may close a waiting room */
  canClose: boolean;
}

/** How the room list shows a room. */
export function roomRow(room: RoomSummary): RoomRow {
  const mine = room.mySeatId !== null;
  const watching = !mine && room.watching === true;
  const statusLabel =
    room.phase === "waiting" ? "Waiting" : room.phase === "active" ? `Active · round ${room.round}` : "Completed";
  const host = room.hostName ? `${room.hostName}${room.hostOnline === false ? " (away)" : ""}` : "no host";
  const seats =
    room.phase === "waiting"
      ? `${room.humanCount}/${room.playerCount} commanders · ${room.openSeats} open seat${room.openSeats === 1 ? "" : "s"}`
      : `${room.humanCount}/${room.playerCount} commanders`;
  return {
    id: room.id,
    title: `${room.id} · host ${host}`,
    statusLabel,
    statusClass: `room-${room.phase}` as RoomRow["statusClass"],
    details: [seats, room.planetCount ? `${room.planetCount} planets` : "", room.spectatorCount ? `👁 ${room.spectatorCount}` : ""]
      .filter(Boolean)
      .join(" · "),
    mine,
    watching,
    canWatch: !mine && !watching && room.canWatch === true,
    action: mine || watching ? "open" : room.phase === "waiting" && room.openSeats > 0 ? "join" : null,
    canClose: room.phase === "waiting" && room.mySeatId !== null && room.mySeatId === room.creatorSeatId,
  };
}

/** Rooms in display order: own rooms first, then waiting, active, completed; newest first within. */
export function sortRooms(rooms: readonly RoomSummary[]): RoomSummary[] {
  const rank = (r: RoomSummary) => (r.mySeatId || r.watching ? 0 : 1) * 10 + ["waiting", "active", "completed"].indexOf(r.phase);
  return [...rooms].sort((a, b) => rank(a) - rank(b) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
}
