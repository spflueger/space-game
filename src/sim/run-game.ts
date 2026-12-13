import type { GameConfig } from "../config.js";
import { botOrders } from "../bot/greedy-bot.js";
import { resolveTurn } from "../engine/index.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import type { GameState, Order } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface GameSimulationResult {
  seed: number;
  roundsPlayed: number;
  winnerId: string | null;
  isDraw: boolean;
  finalState: GameState;
}

export interface BatchSimulationStats {
  totalGames: number;
  winsByPlayer: Record<string, number>;
  draws: number;
  winRateByPlayer: Record<string, number>;
  drawRate: number;
  averageRounds: number;
  /** Games that ended at maxRounds with more than one player alive */
  roundLimitGames: number;
  roundLimitRate: number;
}

/**
 * Runs a single bot-vs-bot game to completion deterministically.
 */
export function runGame(config: GameConfig): GameSimulationResult {
  let state = createInitialState(config);
  const rng = createRng(config.seed);

  while (!state.isGameOver && state.round <= config.maxRounds) {
    const ordersByPlayer: Record<string, Order[]> = {};

    for (const player of Object.values(state.players)) {
      if (!player.isAlive) continue;

      const view = getPlayerView(state, player.id, config);
      ordersByPlayer[player.id] = botOrders(view, player.id, config, rng);
    }

    const { nextState } = resolveTurn(state, ordersByPlayer, config);
    state = nextState;
  }

  const roundsPlayed = Math.min(state.round - 1, config.maxRounds);
  const winnerId = state.winnerId ?? null;
  const isDraw = winnerId === null;

  return {
    seed: config.seed,
    roundsPlayed,
    winnerId,
    isDraw,
    finalState: state,
  };
}

/**
 * Aggregates results from multiple game simulations.
 */
export function aggregateSimulationStats(
  results: GameSimulationResult[],
  playerCount: number
): BatchSimulationStats {
  const totalGames = results.length;
  const winsByPlayer: Record<string, number> = {};
  for (let s = 1; s <= playerCount; s++) {
    winsByPlayer[`player-${s}`] = 0;
  }

  let draws = 0;
  let totalRounds = 0;
  let roundLimitGames = 0;

  for (const res of results) {
    totalRounds += res.roundsPlayed;
    const alive = Object.values(res.finalState?.players ?? {}).filter((p) => p.isAlive).length;
    if (alive > 1) roundLimitGames++;
    if (res.isDraw || !res.winnerId) {
      draws++;
    } else {
      winsByPlayer[res.winnerId] = (winsByPlayer[res.winnerId] || 0) + 1;
    }
  }

  const winRateByPlayer: Record<string, number> = {};
  for (const [pId, wins] of Object.entries(winsByPlayer)) {
    winRateByPlayer[pId] = totalGames > 0 ? Number((wins / totalGames).toFixed(4)) : 0;
  }

  const drawRate = totalGames > 0 ? Number((draws / totalGames).toFixed(4)) : 0;
  const averageRounds = totalGames > 0 ? Number((totalRounds / totalGames).toFixed(2)) : 0;

  return {
    totalGames,
    winsByPlayer,
    draws,
    winRateByPlayer,
    drawRate,
    averageRounds,
    roundLimitGames,
    roundLimitRate: totalGames > 0 ? Number((roundLimitGames / totalGames).toFixed(4)) : 0,
  };
}
