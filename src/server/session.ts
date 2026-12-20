import { botDrawPlay, botOrders } from "../bot/greedy-bot.js";
import { MAX_PLAYERS, MIN_PLANETS_PER_PLAYER, MIN_PLAYERS, normalizePlanetCount, type GameConfig } from "../config.js";
import { resolveTurn } from "../engine/index.js";
import { applySurrender } from "../engine/surrender.js";
import { rerollMarket } from "../engine/market.js";
import { instantPlay } from "../engine/instant.js";
import { hasMarketPhase, phaseOrders, type RoundPhase } from "../engine/orders.js";
import { getPlayerView, type PlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import type { GameState, Order, PlayCardOrder, RoundRecord, TurnEvent } from "../types.js";

export type { RoundRecord } from "../types.js";
import { createRng, type Rng } from "../utils/prng.js";
import crypto from "node:crypto";

/** A new seed per started game: the clock in nanoseconds mixed with random bits (owner 2026-12-16). */
function freshPlaySeed(): number {
  const ns = Number(process.hrtime.bigint() % 4294967296n);
  return (ns ^ crypto.randomInt(0, 2 ** 31)) >>> 0;
}

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(timeoutId: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (cb, ms) => (globalThis as unknown as { setTimeout: (c: () => void, m: number) => unknown }).setTimeout(cb, ms),
  clearTimeout: (id) => (globalThis as unknown as { clearTimeout: (t: unknown) => void }).clearTimeout(id),
};

export type SessionStatus = "lobby" | "in_progress" | "game_over";

/** A seat counts as using the DEV view this long after its last request for hidden data (ms). */
export const DEV_VIEW_WINDOW_MS = 15_000;
/**
 * Presence (SPEC §6): a human seat counts as online while its client has made an authenticated
 * request within this time. The client polls every 1.5 s, so a closed tab drops out quickly.
 */
export const ONLINE_WINDOW_MS = 10_000;
/** The host role moves to an online human once the host has not been seen for this long. */
export const HOST_HANDOVER_MS = 30_000;

export interface PlayerSeat {
  id: string;
  name: string;
  isBot: boolean;
  ready: boolean;
  isAway?: boolean;
  /**
   * Player id (identity.ts) that holds this human seat. Bot seats have none. Never sent to other
   * players: the player id is the player's only credential.
   */
  ownerId?: string;
  /** The player surrendered (SPEC §3.5): they may watch, never act */
  surrendered?: boolean;
}

/** Default most watchers per room (SPEC §3.5 "Watching"); resigned players do not count. */
export const DEFAULT_MAX_SPECTATORS = 5;

/** A player who watches a room without a seat (SPEC §3.5 "Watching"). */
export interface Spectator {
  /** Public id (`spectator-N`), never the player id */
  id: string;
  name: string;
  /** Resigned from a seat of this room: watches outside the limit */
  resigned: boolean;
}

export interface SurrenderResult {
  success: boolean;
  error?: string;
}

export interface RoundInfo {
  round: number;
  status: SessionStatus;
  isGameOver: boolean;
  winnerId: string | null;
  roundEndsAt: number;
  /** Frozen at the remaining time while the round timer is paused */
  timeRemainingMs: number;
  /** Whether the round timer is paused (SPEC §6) */
  paused: boolean;
  /** Seat id of the player who paused, while paused */
  pausedBy?: string;
  /** Phase of the round (DDR-013 §1): `roundEndsAt` and `timeRemainingMs` belong to it */
  phase: RoundPhase;
}

export interface PauseResult {
  success: boolean;
  error?: string;
}

export class GameSession {
  private state: GameState;
  private config: GameConfig;
  private status: SessionStatus;
  private creatorSeatId: string = "player-1";
  private readonly clock: Clock;
  private rng: Rng;
  /** Cards, dice and bots of the running game (GameConfig.playSeed); never sent to clients */
  private playSeed: number | undefined;
  private nextPlaySeed: () => number;
  private readonly seats: Record<string, PlayerSeat> = {};
  private pendingOrders: Record<string, Order[]> = {};
  private roundEndsAt: number = 0;
  private currentTimeoutId: unknown = null;
  private lastEvents: TurnEvent[] = [];
  private readonly eventHistory: TurnEvent[] = [];
  private readonly roundHistory: RoundRecord[] = [];
  private lastActivityAt: number;
  /** Seat that paused the round timer, or null while it runs */
  private pausedBy: string | null = null;
  /** Remaining round time, kept while paused */
  private pausedRemainingMs = 0;
  /** Phase of the running round (DDR-013 §1); always `command` without the Command Deck */
  private phase: RoundPhase = "command";
  /** When each seat last fetched hidden data (revealAll state or the history), DEV_MODE only */
  private readonly devViewAt = new Map<string, number>();
  /** Last authenticated request per human seat (presence, host handover) */
  private readonly lastSeenAt: Record<string, number> = {};
  /** Surrenders that take effect at the start of the next resolution, in request order (SPEC §3.5) */
  private pendingSurrenders: string[] = [];
  /** Watchers by player id (SPEC §3.5 "Watching") */
  private readonly spectators = new Map<string, Spectator>();
  private nextSpectatorNumber = 1;
  private readonly maxSpectators: number;

  constructor(
    config: GameConfig,
    options?: {
      clock?: Clock;
      humanPlayerCount?: number;
      startInLobby?: boolean;
      creatorSeatId?: string;
      /** Most watchers outside the resigned players (default DEFAULT_MAX_SPECTATORS) */
      maxSpectators?: number;
      /** The seed of a started game's cards, dice and bots; default: a fresh one per start */
      playSeed?: () => number;
    }
  ) {
    this.nextPlaySeed = options?.playSeed ?? freshPlaySeed;
    this.config = config;
    this.clock = options?.clock ?? systemClock;
    this.rng = createRng(config.seed);
    this.state = createInitialState(config);
    this.creatorSeatId = options?.creatorSeatId ?? "player-1";
    this.maxSpectators = options?.maxSpectators ?? DEFAULT_MAX_SPECTATORS;
    this.lastActivityAt = this.clock.now();
    // The creator has just made the request that created the game
    this.lastSeenAt[this.creatorSeatId] = this.lastActivityAt;

    const humanCount = options?.humanPlayerCount ?? 1;

    for (let s = 1; s <= config.playerCount; s++) {
      const seatId = `player-${s}`;
      const isBot = s > humanCount;
      this.seats[seatId] = {
        id: seatId,
        name: isBot ? `Bot ${s}` : `Player ${s}`,
        isBot,
        ready: false,
      };
    }

    this.syncPlayerNames();

    if (options?.startInLobby) {
      this.status = "lobby";
    } else {
      this.status = "in_progress";
      this.playSeed = this.nextPlaySeed();
      this.rng = createRng(this.playSeed);
      this.state = createInitialState(this.playConfig());
      this.syncPlayerNames();
      this.startRound();
    }
  }

  public getStatus(): SessionStatus {
    return this.status;
  }

  public getConfig(): Readonly<GameConfig> {
    return this.config;
  }

  /** The config the engine plays with: the room's settings plus this game's private seed. */
  private playConfig(): GameConfig {
    return this.playSeed === undefined ? this.config : { ...this.config, playSeed: this.playSeed };
  }

  public getState(): Readonly<GameState> {
    return this.state;
  }

  /**
   * Records that a seat just fetched hidden data through the DEV view (T99). Every player sees
   * who does (anti-cheat transparency), see `getDevViewers`.
   */
  public markDevView(seatId: string): void {
    if (this.seats[seatId]) this.devViewAt.set(seatId, this.clock.now());
  }

  /** Seats that fetched hidden data within the last `windowMs` (the client polls every ~2 s). */
  public getDevViewers(windowMs = DEV_VIEW_WINDOW_MS): Set<string> {
    const now = this.clock.now();
    const viewers = new Set<string>();
    for (const [seatId, at] of this.devViewAt) {
      if (now - at <= windowMs && this.seats[seatId]) viewers.add(seatId);
    }
    return viewers;
  }

  public getSeats(): Readonly<Record<string, PlayerSeat>> {
    return this.seats;
  }

  /** The human seat a player holds in this room, if any (one seat per player). */
  public getSeatByOwner(playerId: string | undefined): PlayerSeat | undefined {
    if (!playerId) return undefined;
    return Object.values(this.seats).find((s) => !s.isBot && s.ownerId === playerId);
  }

  /**
   * Gives a human seat to a player. A player holds at most one seat per room: an older one in this
   * room loses its owner.
   */
  public setOwner(seatId: string, playerId: string): boolean {
    const seat = this.seats[seatId];
    if (!seat || seat.isBot || !playerId) return false;
    for (const other of Object.values(this.seats)) {
      if (other !== seat && other.ownerId === playerId) delete other.ownerId;
    }
    seat.ownerId = playerId;
    // Taking a seat ends watching (SPEC §3.5 "Watching")
    this.spectators.delete(playerId);
    return true;
  }

  /**
   * Whether a seat only watches (SPEC §3.5): its player surrendered or was eliminated. Spectators
   * never submit orders, mark ready, pause or resume.
   */
  public isSpectator(seatId: string): boolean {
    const seat = this.seats[seatId];
    if (!seat) return false;
    if (seat.surrendered) return true;
    return this.status !== "lobby" && this.state.players[seatId]?.isAlive === false;
  }

  /** The orders this seat has queued for the current round (shared by all tabs of the player). */
  public getPendingOrders(seatId: string): Order[] {
    return this.pendingOrders[seatId] ?? [];
  }

  public getLastEvents(): readonly TurnEvent[] {
    return this.lastEvents;
  }

  /** Every resolved round with its start state, orders and events, oldest first. Hidden data: DEV only. */
  public getRoundHistory(): readonly RoundRecord[] {
    return this.roundHistory;
  }

  /** Events of every resolved round, oldest first. Unfiltered: callers apply per-player visibility. */
  public getEventHistory(): readonly TurnEvent[] {
    return this.eventHistory;
  }

  public getRoundInfo(): RoundInfo {
    const now = this.clock.now();
    const paused = this.isPaused();
    let timeRemainingMs = 0;
    if (this.status === "in_progress") {
      timeRemainingMs = paused ? this.pausedRemainingMs : Math.max(0, this.roundEndsAt - now);
    }
    return {
      round: this.state.round,
      status: this.status,
      isGameOver: this.state.isGameOver ?? false,
      winnerId: this.state.winnerId ?? null,
      roundEndsAt: this.roundEndsAt,
      timeRemainingMs,
      paused,
      ...(paused ? { pausedBy: this.pausedBy! } : {}),
      phase: this.phase,
    };
  }

  public getPlayerView(playerId: string, options: { revealMap?: boolean } = {}): PlayerView {
    return getPlayerView(this.state, playerId, this.config, options);
  }

  /**
   * Marks the session as in use by a human. Lobby edits call it, and so does the HTTP layer for
   * every request from a seated human. Bot play and round advance do not, so the server can delete
   * games nobody is attending.
   */
  public touchActivity(): void {
    this.lastActivityAt = this.clock.now();
  }

  public getLastActivityAt(): number {
    return this.lastActivityAt;
  }

  // --- Lobby Management Methods ---

  public setPlayerName(seatId: string, name: string): boolean {
    const seat = this.seats[seatId];
    if (!seat) return false;
    seat.name = name.trim() || seat.name;
    this.syncPlayerNames();
    this.touchActivity();
    return true;
  }

  public setSeatType(seatId: string, isBot: boolean): boolean {
    if (this.status !== "lobby") return false;
    const seat = this.seats[seatId];
    if (!seat) return false;
    seat.isBot = isBot;
    seat.ready = false;
    delete seat.ownerId;
    if (isBot && !seat.name.startsWith("Bot")) {
      const idx = seatId.replace("player-", "");
      seat.name = `Bot ${idx}`;
    }
    this.syncPlayerNames();
    this.touchActivity();
    return true;
  }

  public claimSeat(
    seatId: string,
    name?: string
  ): { success: boolean; seat?: PlayerSeat; error?: string } {
    if (this.status !== "lobby") {
      return { success: false, error: "Game already started" };
    }
    const seat = this.seats[seatId];
    if (!seat) {
      return { success: false, error: `Seat '${seatId}' not found` };
    }
    if (!seat.isBot) {
      return { success: false, error: "Seat is already occupied" };
    }
    seat.isBot = false;
    seat.ready = false;
    delete seat.ownerId;
    if (name?.trim()) {
      seat.name = name.trim();
    }
    this.syncPlayerNames();
    this.touchActivity();
    return { success: true, seat };
  }

  public switchSeat(
    fromSeatId: string,
    toSeatId: string
  ): { success: boolean; seat?: PlayerSeat; error?: string } {
    if (this.status !== "lobby") {
      return { success: false, error: "Cannot switch seats while game is in progress" };
    }
    if (fromSeatId === toSeatId) {
      const seat = this.seats[fromSeatId];
      if (!seat) return { success: false, error: `Seat '${fromSeatId}' not found` };
      return { success: true, seat };
    }
    const fromSeat = this.seats[fromSeatId];
    const toSeat = this.seats[toSeatId];
    if (!fromSeat) {
      return { success: false, error: `Current seat '${fromSeatId}' not found` };
    }
    if (!toSeat) {
      return { success: false, error: `Target seat '${toSeatId}' not found` };
    }
    if (!toSeat.isBot) {
      return { success: false, error: "Target seat is already occupied" };
    }

    // Vacate previous seat back to a bot
    const fromIdx = fromSeatId.replace("player-", "");
    const playerName = fromSeat.name;
    const ownerId = fromSeat.ownerId;
    delete fromSeat.ownerId;
    fromSeat.isBot = true;
    fromSeat.name = `Bot ${fromIdx}`;
    fromSeat.ready = false;

    // Claim target seat
    toSeat.isBot = false;
    toSeat.name = playerName;
    toSeat.ready = false;
    if (ownerId) toSeat.ownerId = ownerId;
    else delete toSeat.ownerId;

    // If the room creator moved, keep creator seat in sync
    if (this.creatorSeatId === fromSeatId) {
      this.creatorSeatId = toSeatId;
    }
    if (this.lastSeenAt[fromSeatId] !== undefined) {
      this.lastSeenAt[toSeatId] = this.lastSeenAt[fromSeatId]!;
      delete this.lastSeenAt[fromSeatId];
    }

    this.syncPlayerNames();
    this.touchActivity();
    return { success: true, seat: toSeat };
  }

  public updateConfig(newConfig: Partial<GameConfig>): boolean {
    if (this.status !== "lobby") return false;
    this.config = { ...this.config, ...newConfig };
    // Competitive rooms allow no watchers
    if (!this.watchingAllowed()) this.spectators.clear();
    this.rng = createRng(this.config.seed);
    this.state = createInitialState(this.config);

    // Sync seats count if playerCount changed
    for (let s = 1; s <= this.config.playerCount; s++) {
      const seatId = `player-${s}`;
      if (!this.seats[seatId]) {
        this.seats[seatId] = {
          id: seatId,
          name: `Bot ${s}`,
          isBot: true,
          ready: false,
        };
      }
    }
    // Remove extra seats if playerCount shrunk
    for (const seatId of Object.keys(this.seats)) {
      const s = Number(seatId.replace("player-", ""));
      if (s > this.config.playerCount) {
        delete this.seats[seatId];
        delete this.pendingOrders[seatId];
      }
    }

    this.syncPlayerNames();
    this.touchActivity();
    return true;
  }

  public getCreatorSeatId(): string {
    return this.creatorSeatId;
  }

  /** Records an authenticated request from a human seat (presence). */
  public markSeen(seatId: string): void {
    const seat = this.seats[seatId];
    if (seat && !seat.isBot) this.lastSeenAt[seatId] = this.clock.now();
  }

  /** A human seat whose client made a request within ONLINE_WINDOW_MS. */
  public isOnline(seatId: string): boolean {
    const seat = this.seats[seatId];
    const seen = this.lastSeenAt[seatId];
    return Boolean(seat && !seat.isBot && seen !== undefined && this.clock.now() - seen <= ONLINE_WINDOW_MS);
  }

  public getOnlineSeatIds(): string[] {
    return Object.keys(this.seats).filter((id) => this.isOnline(id));
  }

  /**
   * Host handover (SPEC §6): when the host's seat is a bot now or the host has not been seen for
   * HOST_HANDOVER_MS (tab closed, connection lost), the host role moves to the online human with
   * the lowest seat number. Without an online human nothing changes. Returns the new host, if any.
   */
  public refreshHost(): string | null {
    const host = this.seats[this.creatorSeatId];
    const seen = this.lastSeenAt[this.creatorSeatId];
    const hostGone = !host || host.isBot || seen === undefined || this.clock.now() - seen > HOST_HANDOVER_MS;
    if (!hostGone) return null;
    const next = Object.keys(this.seats)
      .filter((id) => id !== this.creatorSeatId && this.isOnline(id))
      .sort((a, b) => Number(a.replace("player-", "")) - Number(b.replace("player-", "")))[0];
    if (!next) return null;
    this.creatorSeatId = next;
    return next;
  }

  public setCreatorSeatId(seatId: string): void {
    if (this.seats[seatId]) {
      this.creatorSeatId = seatId;
      this.touchActivity();
    }
  }

  public resetToLobby(): boolean {
    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }

    this.status = "lobby";
    this.clearPause();
    this.pendingOrders = {};
    this.pendingSurrenders = [];
    this.lastEvents = [];
    this.eventHistory.length = 0;
    this.roundHistory.length = 0;

    // Reset state & RNG back to base; the next start draws a new game seed
    this.playSeed = undefined;
    this.rng = createRng(this.config.seed);
    this.state = createInitialState(this.config);

    // Reset ready flags and surrenders on all seats
    for (const seat of Object.values(this.seats)) {
      seat.ready = false;
      delete seat.surrendered;
    }

    this.syncPlayerNames();
    this.touchActivity();
    return true;
  }

  public setLobbyReady(seatId: string, ready: boolean): boolean {
    if (this.status !== "lobby") return false;
    const seat = this.seats[seatId];
    if (!seat || seat.isBot) return false;
    seat.ready = ready;
    this.touchActivity();
    return true;
  }

  public canStartGame(): { canStart: boolean; reason?: string } {
    if (this.status !== "lobby") {
      return { canStart: false, reason: "Game is not in lobby status" };
    }
    const humanSeats = Object.values(this.seats).filter((s) => !s.isBot);
    if (humanSeats.length === 0) {
      return { canStart: false, reason: "At least one human commander is required" };
    }
    const unreadyHumans = humanSeats.filter((s) => !s.ready);
    if (unreadyHumans.length > 0) {
      const names = unreadyHumans.map((s) => s.name).join(", ");
      return { canStart: false, reason: `Waiting for players to ready up: ${names}` };
    }
    return { canStart: true };
  }

  public kickPlayer(seatId: string): boolean {
    if (this.status !== "lobby") return false;
    if (seatId === this.creatorSeatId) return false; // cannot kick room owner
    const seat = this.seats[seatId];
    if (!seat) return false;
    const idx = seatId.replace("player-", "");
    seat.isBot = true;
    seat.name = `Bot ${idx}`;
    seat.ready = false;
    // The kicked player can no longer act as this seat
    delete seat.ownerId;
    this.syncPlayerNames();
    this.touchActivity();
    return true;
  }

  public addBot(): { success: boolean; reason?: string } {
    if (this.status !== "lobby") {
      return { success: false, reason: "Can only add bots while in lobby" };
    }
    if (this.config.playerCount >= MAX_PLAYERS) {
      return { success: false, reason: `Maximum player count is ${MAX_PLAYERS}` };
    }
    const newPlayerCount = this.config.playerCount + 1;
    const newPlanetCount = this.planetCountFor(newPlayerCount);
    this.updateConfig({
      playerCount: newPlayerCount,
      planetCount: newPlanetCount,
    });
    return { success: true };
  }

  public removeBot(): { success: boolean; reason?: string } {
    if (this.status !== "lobby") {
      return { success: false, reason: "Can only remove bots while in lobby" };
    }
    if (this.config.playerCount <= MIN_PLAYERS) {
      return { success: false, reason: `Minimum player count is ${MIN_PLAYERS}` };
    }
    // Check if the last seat is a bot
    const lastSeatId = `player-${this.config.playerCount}`;
    const lastSeat = this.seats[lastSeatId];
    if (lastSeat && !lastSeat.isBot) {
      return { success: false, reason: `Cannot remove slot ${lastSeatId} because a human player occupies it` };
    }
    const newPlayerCount = this.config.playerCount - 1;
    const newPlanetCount = this.planetCountFor(newPlayerCount);
    this.updateConfig({
      playerCount: newPlayerCount,
      planetCount: newPlanetCount,
    });
    return { success: true };
  }

  /**
   * Planet count after a seat is added or removed: the same planets per player (the lobby sets
   * them, owner 2026-12-16), then the closest valid count for the new player count (divisible by
   * it, within the map limits).
   */
  private planetCountFor(newPlayerCount: number): number {
    const planetsPerPlayer = Math.max(MIN_PLANETS_PER_PLAYER, Math.round(this.config.planetCount / this.config.playerCount));
    return normalizePlanetCount(planetsPerPlayer * newPlayerCount, newPlayerCount);
  }

  public getHumanCount(): number {
    return Object.values(this.seats).filter((s) => !s.isBot).length;
  }

  public startGame(): boolean {
    if (this.status !== "lobby") return false;
    // Regenerate state with settled config and a new seed for this game's cards, dice and bots
    this.playSeed = this.nextPlaySeed();
    this.rng = createRng(this.playSeed);
    this.state = createInitialState(this.playConfig());
    this.syncPlayerNames();
    this.eventHistory.length = 0;
    this.roundHistory.length = 0;
    this.status = "in_progress";
    // Ready ticks from the lobby must not count as "round done" in round 1
    this.pendingSurrenders = [];
    for (const seat of Object.values(this.seats)) {
      seat.ready = false;
      delete seat.surrendered;
    }
    this.touchActivity();
    this.startRound();
    return true;
  }

  /** Casual rooms may be watched; competitive rooms never (SPEC §3.5 "Watching"). */
  public watchingAllowed(): boolean {
    return (this.config.matchType ?? "casual") !== "competitive";
  }

  /** Watchers who count toward the limit (resigned players do not). */
  private countedSpectators(): number {
    return [...this.spectators.values()].filter((s) => !s.resigned).length;
  }

  /** Whether one more outside watcher fits. */
  public canWatch(): boolean {
    return this.watchingAllowed() && this.countedSpectators() < this.maxSpectators;
  }

  /**
   * Lets a player watch without a seat. A player in a seat cannot watch; watching again is a no-op.
   * `resigned` watchers (left their seat in this room) do not count toward the limit.
   */
  public addSpectator(
    playerId: string,
    name: string,
    options?: { resigned?: boolean }
  ): { success: boolean; spectator?: Spectator; error?: string } {
    if (!playerId) return { success: false, error: "Missing player" };
    if (!this.watchingAllowed()) return { success: false, error: "Competitive games cannot be watched" };
    if (this.getSeatByOwner(playerId)) return { success: false, error: "You have a seat in this game" };
    const existing = this.spectators.get(playerId);
    if (existing) return { success: true, spectator: existing };
    const resigned = options?.resigned === true;
    if (!resigned && this.countedSpectators() >= this.maxSpectators) {
      return { success: false, error: `This game already has ${this.maxSpectators} spectators` };
    }
    const spectator: Spectator = { id: `spectator-${this.nextSpectatorNumber++}`, name: name || "Spectator", resigned };
    this.spectators.set(playerId, spectator);
    return { success: true, spectator };
  }

  /** Stops a player watching. Returns whether they were watching. */
  public removeSpectator(playerId: string): boolean {
    return this.spectators.delete(playerId);
  }

  /** Removes a watcher by public id (the host's remove button). */
  public kickSpectator(spectatorId: string): boolean {
    for (const [playerId, s] of this.spectators) {
      if (s.id === spectatorId) return this.spectators.delete(playerId);
    }
    return false;
  }

  /** The watcher entry of a player, if they watch this room. */
  public getSpectator(playerId: string | undefined): Spectator | undefined {
    return playerId ? this.spectators.get(playerId) : undefined;
  }

  /** Every watcher in joining order, without player ids. */
  public getSpectators(): Spectator[] {
    return [...this.spectators.values()].map((s) => ({ ...s }));
  }

  public quitGame(seatId: string, options?: { permanent?: boolean }): boolean {
    const seat = this.seats[seatId];
    if (!seat) return false;
    this.touchActivity();

    const permanent = options?.permanent !== false;
    if (permanent) {
      // Permanently convert seat to bot
      seat.isBot = true;
      seat.ready = false;
      seat.isAway = false;
      const idx = seatId.replace("player-", "");
      seat.name = `Bot ${idx} (Resigned)`;
      delete seat.ownerId;
      this.syncPlayerNames();
    } else {
      // Temporarily away: bot plays on their behalf, but the player can rejoin
      seat.isAway = true;
      seat.ready = false;
    }

    if (this.status === "in_progress") {
      // Nobody left who could resume: let the bots play on instead of freezing the game
      if (this.isPaused() && !this.hasActiveHuman()) {
        this.resumeTimer();
      }
      // Check if all remaining active human players are ready
      this.checkAllReady();
    }
    return true;
  }

  public rejoinGame(seatId: string): PlayerSeat | undefined {
    const seat = this.seats[seatId];
    if (!seat) return undefined;
    seat.isAway = false;
    return seat;
  }

  public submitOrders(playerId: string, orders: Order[]): boolean {
    if (this.status !== "in_progress" || this.state.isGameOver) {
      return false;
    }

    const seat = this.seats[playerId];
    if (!seat || seat.isBot || this.isSpectator(playerId)) {
      return false;
    }

    // Modifying or submitting orders automatically resets ready status
    seat.ready = false;

    // Replace previous pending submission for this player; with a market phase only the
    // phase's own orders count (DDR-013 §1: no buys in command, command orders locked in market)
    this.pendingOrders[playerId] = hasMarketPhase(this.config)
      ? phaseOrders(this.phase, this.pendingOrders[playerId] ?? [], orders)
      : orders;
    return true;
  }

  public markReady(playerId: string): boolean {
    if (this.state.isGameOver) {
      return false;
    }

    const seat = this.seats[playerId];
    if (!seat || seat.isBot || this.isSpectator(playerId)) {
      return false;
    }

    seat.ready = true;
    this.checkAllReady();
    return true;
  }

  public unmarkReady(playerId: string): boolean {
    if (this.state.isGameOver) {
      return false;
    }

    const seat = this.seats[playerId];
    if (!seat || seat.isBot) {
      return false;
    }

    seat.ready = false;
    return true;
  }

  public setReady(playerId: string, ready: boolean): boolean {
    return ready ? this.markReady(playerId) : this.unmarkReady(playerId);
  }

  public isPaused(): boolean {
    return this.pausedBy !== null;
  }

  /** Who may pause or resume: a seated human who is present (not a bot, not away). */
  private canControlTimer(seatId: string): PauseResult {
    const seat = this.seats[seatId];
    if (!seat) return { success: false, error: `Seat '${seatId}' not found` };
    if (seat.isBot || seat.isAway) {
      return { success: false, error: "Only a present human player can pause or resume the game" };
    }
    if (this.isSpectator(seatId)) {
      return { success: false, error: "Spectators cannot pause or resume the game" };
    }
    if (this.status !== "in_progress" || this.state.isGameOver) {
      return { success: false, error: "Game is not in progress" };
    }
    return { success: true };
  }

  /** Stops the round timer and keeps the remaining time (SPEC §6). */
  public pause(seatId: string): PauseResult {
    const allowed = this.canControlTimer(seatId);
    if (!allowed.success) return allowed;
    if (this.isPaused()) return { success: false, error: "Game is already paused" };

    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }
    this.pausedRemainingMs = Math.max(0, this.roundEndsAt - this.clock.now());
    this.pausedBy = seatId;
    this.touchActivity();
    return { success: true };
  }

  /** Restarts the round timer with the time that was left; resolves at once if everyone is ready. */
  public resume(seatId: string): PauseResult {
    const allowed = this.canControlTimer(seatId);
    if (!allowed.success) return allowed;
    if (!this.isPaused()) return { success: false, error: "Game is not paused" };

    this.resumeTimer();
    this.touchActivity();
    this.checkAllReady();
    return { success: true };
  }

  private resumeTimer(): void {
    const remainingMs = this.pausedRemainingMs;
    this.clearPause();
    this.roundEndsAt = this.clock.now() + remainingMs;
    this.currentTimeoutId = this.clock.setTimeout(() => {
      this.endPhase();
    }, remainingMs);
  }

  private clearPause(): void {
    this.pausedBy = null;
    this.pausedRemainingMs = 0;
  }

  private hasActiveHuman(): boolean {
    return Object.values(this.seats).some((s) => !s.isBot && !s.isAway && !this.isSpectator(s.id));
  }

  /**
   * Surrender (SPEC §3.5). The player becomes a spectator at once: their queued orders are dropped
   * and they no longer hold up the round. Their planets turn neutral, keeping their units, at the
   * start of the next resolution (`applySurrender`), so the round stays simultaneous and
   * replayable. When at most one player is left in the game, the round resolves right away.
   */
  public surrender(seatId: string): SurrenderResult {
    const seat = this.seats[seatId];
    if (!seat) return { success: false, error: `Seat '${seatId}' not found` };
    if (seat.isBot) return { success: false, error: "Bots cannot surrender" };
    if (this.status !== "in_progress" || this.state.isGameOver) {
      return { success: false, error: "Game is not in progress" };
    }
    if (this.isSpectator(seatId)) return { success: false, error: "You are already out of the game" };

    seat.surrendered = true;
    seat.ready = false;
    seat.isAway = false;
    delete this.pendingOrders[seatId];
    this.pendingSurrenders.push(seatId);
    this.touchActivity();

    if (this.isPaused() && !this.hasActiveHuman()) this.resumeTimer();
    const stillIn = Object.keys(this.state.players).filter((id) => !this.isSpectator(id));
    if (stillIn.length <= 1 && !this.isPaused()) {
      this.advanceRound();
    } else {
      this.checkAllReady();
    }
    return { success: true };
  }

  /**
   * Market reroll (DDR-009 §10): new offers at once, while the round is planned. The engine
   * function is pure and seeded; its result is part of the state, so the round record's
   * `stateBefore` holds it. Queued buys of the player are dropped (their offers may be gone) and
   * the player is no longer ready.
   */
  public reroll(seatId: string): { success: boolean; error?: string; cost?: number } {
    const seat = this.seats[seatId];
    if (!seat) return { success: false, error: `Seat '${seatId}' not found` };
    if (seat.isBot) return { success: false, error: "Bots do not reroll" };
    if (this.status !== "in_progress" || this.state.isGameOver) return { success: false, error: "Game is not in progress" };
    if (this.isSpectator(seatId)) return { success: false, error: "You are out of the game" };
    if (hasMarketPhase(this.config) && this.phase !== "market") {
      return { success: false, error: "Rerolls are only possible in the market phase" };
    }
    const result = rerollMarket(this.state, seatId, this.config);
    if (!result.ok) return { success: false, error: result.error };
    this.state = result.nextState;
    const pending = this.pendingOrders[seatId];
    if (pending) this.pendingOrders[seatId] = pending.filter((o) => o.type !== "BUY_CARD");
    seat.ready = false;
    this.touchActivity();
    return { success: true, cost: result.cost };
  }

  /**
   * Instant draw (DDR-010 §3): a Draw play resolves at once while the round is planned and locks.
   * Like a reroll it changes the state the round starts from, so the round record's `stateBefore`
   * holds it; the player is no longer ready.
   */
  public instantPlay(seatId: string, order: PlayCardOrder): { success: boolean; error?: string; drawn?: string[] } {
    const seat = this.seats[seatId];
    if (!seat) return { success: false, error: `Seat '${seatId}' not found` };
    if (seat.isBot) return { success: false, error: "Bots play their draws themselves" };
    if (this.status !== "in_progress" || this.state.isGameOver) return { success: false, error: "Game is not in progress" };
    if (this.isSpectator(seatId)) return { success: false, error: "You are out of the game" };
    if (this.isPaused()) return { success: false, error: "The game is paused" };
    if (this.phase !== "command") return { success: false, error: "Cards are only played in the command phase" };
    const result = instantPlay(this.state, seatId, order, this.config);
    if (!result.ok) return { success: false, error: result.error };
    this.state = result.nextState;
    seat.ready = false;
    this.touchActivity();
    return { success: true, drawn: result.drawn };
  }

  public advanceRound(): void {
    if (this.state.isGameOver || this.isPaused()) {
      return;
    }

    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }

    // Surrenders take effect first, before any order of the round (SPEC §3.5)
    const surrendered = [...this.pendingSurrenders];
    this.pendingSurrenders = [];
    const surrenderEvents: TurnEvent[] = [];
    for (const seatId of surrendered) {
      const applied = applySurrender(this.state, seatId);
      this.state = applied.nextState;
      surrenderEvents.push(...applied.events);
      delete this.pendingOrders[seatId];
    }

    // Auto-fill bot orders (also for players temporarily away); spectators have nothing to order
    for (const seat of Object.values(this.seats)) {
      if (this.isSpectator(seat.id)) {
        delete this.pendingOrders[seat.id];
        continue;
      }
      if (seat.isBot || seat.isAway) {
        // Draw cards first, at once (DDR-010 §3), then the round's orders with the new hand
        for (let i = 0; i < 20; i++) {
          const pick = botDrawPlay(getPlayerView(this.state, seat.id, this.config), seat.id);
          if (!pick) break;
          const r = instantPlay(this.state, seat.id, pick, this.config);
          if (!r.ok) break;
          this.state = r.nextState;
        }
        const view = getPlayerView(this.state, seat.id, this.config);
        this.pendingOrders[seat.id] = botOrders(view, seat.id, this.config, this.rng);
      }
    }

    // Event texts are written at resolve time, so names must match the seats first
    this.syncPlayerNames();

    // Snapshot for the history before the engine runs (the engine is pure, but be safe)
    const stateBefore = structuredClone(this.state);
    const submittedOrders = structuredClone(this.pendingOrders);

    // Resolve turn
    const { nextState, events } = resolveTurn(
      this.state,
      this.pendingOrders,
      this.playConfig()
    );

    const roundEvents = [...surrenderEvents, ...events];
    this.roundHistory.push({
      round: stateBefore.round,
      stateBefore,
      orders: submittedOrders,
      events: structuredClone(roundEvents),
      ...(surrendered.length > 0 ? { surrendered } : {}),
    });
    this.state = nextState;
    this.lastEvents = roundEvents;
    this.eventHistory.push(...roundEvents);
    this.pendingOrders = {};

    // Reset ready status
    for (const seat of Object.values(this.seats)) {
      seat.ready = false;
    }

    if (!this.state.isGameOver) {
      this.startRound();
    } else {
      this.status = "game_over";
    }
  }

  /**
   * Copies the seat names into the game state's player records. The engine writes event texts
   * and the client shows names from `state.players`, which the map generator fills with
   * placeholder names ("Player N"). Replaces the players record instead of mutating it.
   */
  private syncPlayerNames(): void {
    let changed = false;
    const players = { ...this.state.players };
    for (const [id, player] of Object.entries(players)) {
      const seatName = this.seats[id]?.name;
      if (seatName && seatName !== player.name) {
        players[id] = { ...player, name: seatName };
        changed = true;
      }
    }
    if (changed) {
      this.state = { ...this.state, players };
    }
  }

  private startRound(): void {
    this.phase = "command";
    this.startPhaseTimer(this.config.roundDurationSeconds);
  }

  private startPhaseTimer(seconds: number): void {
    if (this.currentTimeoutId !== null) this.clock.clearTimeout(this.currentTimeoutId);
    const durationMs = seconds * 1000;
    this.roundEndsAt = this.clock.now() + durationMs;
    this.currentTimeoutId = this.clock.setTimeout(() => {
      this.endPhase();
    }, durationMs);
  }

  /**
   * The running phase is over (all ready or its timer ran out). The command phase hands over to
   * the market phase (DDR-013 §1), unless there is none: no Command Deck, or no present human to
   * buy (bots buy at resolution). The market phase, or a round without one, resolves.
   */
  private endPhase(): void {
    if (this.state.isGameOver || this.isPaused()) return;
    if (this.phase === "command" && hasMarketPhase(this.config) && this.hasActiveHuman()) {
      this.phase = "market";
      for (const seat of Object.values(this.seats)) seat.ready = false;
      this.startPhaseTimer(this.config.marketDurationSeconds ?? 30);
      return;
    }
    this.advanceRound();
  }

  private checkAllReady(): void {
    // A paused round never resolves; resume() checks again
    if (this.isPaused()) return;
    // Eliminated players have nothing left to order, so they never hold up the round
    const activeHumanSeats = Object.values(this.seats).filter(
      (s) => !s.isBot && !s.isAway && !this.isSpectator(s.id)
    );
    const allHumansReady = activeHumanSeats.length > 0 && activeHumanSeats.every((s) => s.ready);

    if (allHumansReady) {
      this.endPhase();
    }
  }

  public destroy(): void {
    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }
  }
}
