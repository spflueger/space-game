#!/usr/bin/env node
import { CLASSIC_RULES, DEFAULT_CONFIG, MODE_PRESETS, NEW_RULES } from "../dist/config.js";
import { aggregateSimulationStats, runGame } from "../dist/sim/run-game.js";
import type { GameConfig } from "../dist/config.js";
import type { GameSimulationResult } from "../dist/sim/run-game.js";

/** --rules values: the DDR-003 presets and the game-mode presets of DDR-005 §4 */
const RULES = {
  classic: CLASSIC_RULES,
  new: NEW_RULES,
  deck: MODE_PRESETS["Command Deck"],
  hill: MODE_PRESETS["King of the Hill"],
  limited: MODE_PRESETS["Limited Moves"],
  deckhill: MODE_PRESETS["Deck + Hill"],
} as const;
type Rules = "default" | keyof typeof RULES;

function parseArgs(): { games: number; players: number; maxRounds: number; rules: Rules } {
  const args = process.argv.slice(2);
  let games = 100;
  let players = 2;
  let maxRounds = DEFAULT_CONFIG.maxRounds;
  // --rules classic|new|deck|hill|limited|deckhill switches the preset; without it the game defaults apply
  let rules: Rules = "default";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--games" && args[i + 1]) {
      games = parseInt(args[i + 1]!, 10);
      i++;
    } else if (args[i] === "--players" && args[i + 1]) {
      players = parseInt(args[i + 1]!, 10);
      i++;
    } else if (args[i] === "--rules" && args[i + 1] && args[i + 1]! in RULES) {
      rules = args[i + 1] as Rules;
      i++;
    } else if (args[i] === "--maxRounds" && args[i + 1]) {
      maxRounds = parseInt(args[i + 1]!, 10);
      i++;
    }
  }

  return { games, players, maxRounds, rules };
}

async function main() {
  const { games, players, maxRounds, rules } = parseArgs();
  const preset = rules === "default" ? {} : RULES[rules];
  console.log(
    `Starting headless simulation: ${games} games, ${players} players, max ${maxRounds} rounds, rules: ${rules}...`
  );

  const results: GameSimulationResult[] = [];
  const basePlanetCount = players * 6;

  for (let seed = 1; seed <= games; seed++) {
    const config: GameConfig = {
      ...DEFAULT_CONFIG,
      ...preset,
      seed,
      playerCount: players,
      planetCount: basePlanetCount,
      maxRounds,
    };
    results.push(runGame(config));
  }

  const stats = aggregateSimulationStats(results, players);

  console.log("\n--- Simulation Results ---");
  console.log(`Total games:      ${stats.totalGames}`);
  console.log(`Average length:   ${stats.averageRounds} rounds`);
  console.log(`Draw rate:        ${(stats.drawRate * 100).toFixed(1)}% (${stats.draws} games)`);
  console.log(`Round limit hit:  ${(stats.roundLimitRate * 100).toFixed(1)}% (${stats.roundLimitGames} games)`);
  const hillWins = results.filter(
    (r) => r.winnerId && (r.finalState.hill?.points[r.winnerId] ?? 0) >= (DEFAULT_CONFIG.hillPointsToWin ?? 10)
  ).length;
  if (results.some((r) => r.finalState.hill)) {
    console.log(`Won on the Hill:  ${((hillWins / Math.max(1, stats.totalGames)) * 100).toFixed(1)}% (${hillWins} games)`);
  }
  console.log("\nSeat Win Rates:");
  for (const [pId, rate] of Object.entries(stats.winRateByPlayer)) {
    const wins = stats.winsByPlayer[pId] ?? 0;
    console.log(`  ${pId}: ${(rate * 100).toFixed(1)}% (${wins} wins)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
