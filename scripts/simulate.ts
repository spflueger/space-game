#!/usr/bin/env node
import { CLASSIC_RULES, DEFAULT_CONFIG, NEW_RULES } from "../dist/config.js";
import { aggregateSimulationStats, runGame } from "../dist/sim/run-game.js";
import type { GameConfig } from "../dist/config.js";
import type { GameSimulationResult } from "../dist/sim/run-game.js";

type Rules = "default" | "classic" | "new";

function parseArgs(): { games: number; players: number; maxRounds: number; rules: Rules } {
  const args = process.argv.slice(2);
  let games = 100;
  let players = 2;
  let maxRounds = DEFAULT_CONFIG.maxRounds;
  // --rules classic|new switches the DDR-003 preset; without it the game defaults apply
  let rules: Rules = "default";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--games" && args[i + 1]) {
      games = parseInt(args[i + 1]!, 10);
      i++;
    } else if (args[i] === "--players" && args[i + 1]) {
      players = parseInt(args[i + 1]!, 10);
      i++;
    } else if (args[i] === "--rules" && (args[i + 1] === "classic" || args[i + 1] === "new")) {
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
  const preset = rules === "classic" ? CLASSIC_RULES : rules === "new" ? NEW_RULES : {};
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
