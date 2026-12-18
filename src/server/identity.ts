import crypto from "node:crypto";

/**
 * Player identity (SPEC §7.1, "Identity and rooms").
 *
 * A client registers once and gets a server-generated player id (a UUID). It keeps the id and sends
 * it with every request in the `x-player-id` header. A seat belongs to the player id that owns it,
 * so the player id is the only thing a client has to remember. No security for now: the id is the
 * only credential.
 */

export const PLAYER_ID_HEADER = "x-player-id";
/** Players not seen for this long are forgotten (the client then simply registers again). */
export const PLAYER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Longest accepted commander name. */
export const MAX_NAME_LENGTH = 24;

export interface Player {
  /** Server-generated id */
  readonly id: string;
  /** Last commander name of this player */
  name: string;
  lastSeenAt: number;
}

export interface PlayerClock {
  now(): number;
}

/** A commander name as stored: trimmed, control characters removed, at most MAX_NAME_LENGTH. */
export function cleanName(name: unknown): string {
  if (typeof name !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH);
}

export class PlayerStore {
  private readonly byId = new Map<string, Player>();

  constructor(
    private readonly clock: PlayerClock = { now: () => Date.now() },
    private readonly ttlMs: number = PLAYER_TTL_MS
  ) {}

  /** Registers a new player. */
  public register(name: unknown = ""): Player {
    const player: Player = { id: crypto.randomUUID(), name: cleanName(name), lastSeenAt: this.clock.now() };
    this.byId.set(player.id, player);
    return player;
  }

  /** The player with this id, or undefined when it is unknown or expired. Marks it as seen. */
  public get(id: string | null | undefined): Player | undefined {
    if (!id) return undefined;
    const player = this.byId.get(id);
    if (!player) return undefined;
    const now = this.clock.now();
    if (now - player.lastSeenAt > this.ttlMs) {
      this.byId.delete(id);
      return undefined;
    }
    player.lastSeenAt = now;
    return player;
  }

  /** Forgets players that have not been seen within the TTL. */
  public prune(): void {
    const now = this.clock.now();
    for (const [id, player] of this.byId) {
      if (now - player.lastSeenAt > this.ttlMs) this.byId.delete(id);
    }
  }

  public get size(): number {
    return this.byId.size;
  }
}
