import type { GameConfig } from "../config.js";
import type { GameState, Player } from "../types.js";
import { generateLayout } from "./layout.js";
import { generateRoutes, isMapFair } from "./routes.js";

export { generateLayout } from "./layout.js";
export { generateRoutes, isMapFair } from "./routes.js";

/**
 * Creates the initial GameState (round 1) for a game session given a valid GameConfig.
 *
 * Composes layout and routes, validates fairness, and populates player records, empty fleets,
 * and empty scan intel.
 *
 * Throws an Error if the generated map does not pass the fairness check.
 */
export function createInitialState(config: GameConfig): GameState {
  const { planets } = generateLayout(config);
  const routes = generateRoutes(planets, config);

  if (!isMapFair({ planets, routes })) {
    throw new Error(`Generated map is unfair for seed ${config.seed}`);
  }

  const players: Record<string, Player> = {};
  for (let s = 0; s < config.playerCount; s++) {
    const id = `player-${s + 1}`;
    players[id] = {
      id,
      name: `Player ${s + 1}`,
      isAlive: true,
      // The layout puts each player's home at index 0 of their sector
      homePlanetId: `p-${s}-0`,
    };
  }

  return {
    round: 1,
    turn: 1,
    planets,
    routes,
    players,
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
  };
}

export const generateMap = createInitialState;
