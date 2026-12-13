import { describe, it, expect } from "vitest";
import { runGame, aggregateSimulationStats, type GameSimulationResult } from "./run-game.js";
import { CLASSIC_RULES, DEFAULT_CONFIG, type GameConfig } from "../config.js";

describe("runGame and simulation stats", () => {
  it("runs a game deterministically to termination within maxRounds", () => {
    const config: GameConfig = {
      ...DEFAULT_CONFIG,
      seed: 42,
      playerCount: 2,
      planetCount: 6,
      maxRounds: 15,
    };

    const result1 = runGame(config);
    const result2 = runGame(config);

    expect(result1.seed).toBe(42);
    expect(result1.roundsPlayed).toBeLessThanOrEqual(config.maxRounds);
    expect(result1.roundsPlayed).toBe(result2.roundsPlayed);
    expect(result1.winnerId).toBe(result2.winnerId);
    expect(result1.finalState.isGameOver).toBe(true);
  });

  it("aggregates simulation batch stats correctly", () => {
    const mockResults: GameSimulationResult[] = [
      { seed: 1, roundsPlayed: 10, winnerId: "player-1", isDraw: false, finalState: {} as any },
      { seed: 2, roundsPlayed: 12, winnerId: "player-2", isDraw: false, finalState: {} as any },
      { seed: 3, roundsPlayed: 15, winnerId: "player-1", isDraw: false, finalState: {} as any },
      { seed: 4, roundsPlayed: 15, winnerId: null, isDraw: true, finalState: {} as any },
    ];

    const stats = aggregateSimulationStats(mockResults, 2);

    expect(stats.totalGames).toBe(4);
    expect(stats.winsByPlayer["player-1"]).toBe(2);
    expect(stats.winsByPlayer["player-2"]).toBe(1);
    expect(stats.draws).toBe(1);
    expect(stats.winRateByPlayer["player-1"]).toBe(0.5);
    expect(stats.winRateByPlayer["player-2"]).toBe(0.25);
    expect(stats.drawRate).toBe(0.25);
    expect(stats.averageRounds).toBe(13); // (10 + 12 + 15 + 15) / 4 = 13.0
    expect(stats.roundLimitGames).toBe(0);
  });

  it("counts games that end at the round limit with several players alive", () => {
    const alive = { isAlive: true } as any;
    const mockResults: GameSimulationResult[] = [
      { seed: 1, roundsPlayed: 30, winnerId: "player-1", isDraw: false, finalState: { players: { a: alive, b: alive } } as any },
      { seed: 2, roundsPlayed: 9, winnerId: "player-2", isDraw: false, finalState: { players: { a: { isAlive: false }, b: alive } } as any },
    ];
    const stats = aggregateSimulationStats(mockResults, 2);
    expect(stats.roundLimitGames).toBe(1);
    expect(stats.roundLimitRate).toBe(0.5);
  });

  it("runs Classic and New rules games without errors", () => {
    for (const rules of [CLASSIC_RULES, {}]) {
      const result = runGame({ ...DEFAULT_CONFIG, ...rules, seed: 7, playerCount: 3, planetCount: 9, maxRounds: 20 });
      expect(result.finalState.isGameOver).toBe(true);
    }
  });
});
