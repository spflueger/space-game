import { botOrders } from "../bot/greedy-bot.js";
import type { GameConfig } from "../config.js";
import { resolveTurn } from "../engine/index.js";
import { getPlayerView, type PlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import type { GameState, Order, TurnEvent } from "../types.js";
import { createRng, type Rng } from "../utils/prng.js";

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

export interface PlayerSeat {
  id: string;
  name: string;
  isBot: boolean;
  token: string;
  ready: boolean;
}

export interface RoundInfo {
  round: number;
  isGameOver: boolean;
  winnerId: string | null;
  roundEndsAt: number;
  timeRemainingMs: number;
}

export class GameSession {
  private state: GameState;
  private readonly config: GameConfig;
  private readonly clock: Clock;
  private readonly rng: Rng;
  private readonly seats: Record<string, PlayerSeat> = {};
  private pendingOrders: Record<string, Order[]> = {};
  private roundEndsAt: number = 0;
  private currentTimeoutId: unknown = null;
  private lastEvents: TurnEvent[] = [];
  private readonly eventHistory: TurnEvent[] = [];

  constructor(
    config: GameConfig,
    options?: {
      clock?: Clock;
      humanPlayerCount?: number;
      sessionTokenGenerator?: (seatId: string) => string;
    }
  ) {
    this.config = config;
    this.clock = options?.clock ?? systemClock;
    this.rng = createRng(config.seed);
    this.state = createInitialState(config);

    const tokenGen = options?.sessionTokenGenerator ?? ((seatId) => `token-${seatId}`);
    const humanCount = options?.humanPlayerCount ?? 1;

    for (let s = 1; s <= config.playerCount; s++) {
      const seatId = `player-${s}`;
      const isBot = s > humanCount;
      this.seats[seatId] = {
        id: seatId,
        name: isBot ? `Bot ${s}` : `Player ${s}`,
        isBot,
        token: tokenGen(seatId),
        ready: false,
      };
    }

    this.startRound();
  }

  public getConfig(): Readonly<GameConfig> {
    return this.config;
  }

  public getState(): Readonly<GameState> {
    return this.state;
  }

  public getSeats(): Readonly<Record<string, PlayerSeat>> {
    return this.seats;
  }

  public getSeatByToken(token: string): PlayerSeat | undefined {
    return Object.values(this.seats).find((s) => s.token === token);
  }

  public getLastEvents(): readonly TurnEvent[] {
    return this.lastEvents;
  }

  /** Events of every resolved round, oldest first. Unfiltered: callers apply per-player visibility. */
  public getEventHistory(): readonly TurnEvent[] {
    return this.eventHistory;
  }

  public getRoundInfo(): RoundInfo {
    const now = this.clock.now();
    return {
      round: this.state.round,
      isGameOver: this.state.isGameOver ?? false,
      winnerId: this.state.winnerId ?? null,
      roundEndsAt: this.roundEndsAt,
      timeRemainingMs: Math.max(0, this.roundEndsAt - now),
    };
  }

  public getPlayerView(playerId: string): PlayerView {
    return getPlayerView(this.state, playerId, this.config);
  }

  public submitOrders(playerId: string, orders: Order[]): boolean {
    if (this.state.isGameOver) {
      return false;
    }

    const seat = this.seats[playerId];
    if (!seat || seat.isBot) {
      return false;
    }

    // Modifying or submitting orders automatically resets ready status
    seat.ready = false;

    // Replace previous pending submission for this player
    this.pendingOrders[playerId] = orders;
    return true;
  }

  public markReady(playerId: string): boolean {
    if (this.state.isGameOver) {
      return false;
    }

    const seat = this.seats[playerId];
    if (!seat || seat.isBot) {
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

  public advanceRound(): void {
    if (this.state.isGameOver) {
      return;
    }

    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }

    // Auto-fill bot orders
    for (const seat of Object.values(this.seats)) {
      if (seat.isBot) {
        const view = getPlayerView(this.state, seat.id, this.config);
        this.pendingOrders[seat.id] = botOrders(view, seat.id, this.config, this.rng);
      }
    }

    // Resolve turn
    const { nextState, events } = resolveTurn(
      this.state,
      this.pendingOrders,
      this.config
    );

    this.state = nextState;
    this.lastEvents = events;
    this.eventHistory.push(...events);
    this.pendingOrders = {};

    // Reset ready status
    for (const seat of Object.values(this.seats)) {
      seat.ready = false;
    }

    if (!this.state.isGameOver) {
      this.startRound();
    }
  }

  private startRound(): void {
    const durationMs = this.config.roundDurationSeconds * 1000;
    this.roundEndsAt = this.clock.now() + durationMs;

    this.currentTimeoutId = this.clock.setTimeout(() => {
      this.advanceRound();
    }, durationMs);
  }

  private checkAllReady(): void {
    const humanSeats = Object.values(this.seats).filter((s) => !s.isBot);
    const allHumansReady = humanSeats.every((s) => s.ready);

    if (allHumansReady) {
      this.advanceRound();
    }
  }

  public destroy(): void {
    if (this.currentTimeoutId !== null) {
      this.clock.clearTimeout(this.currentTimeoutId);
      this.currentTimeoutId = null;
    }
  }
}
