import type { GameConfig } from "../config.js";
import type { GameState, GenerateOrder, Order } from "../types.js";
import type { Rng } from "../utils/prng.js";
import { actionBudget, isContested } from "./orders.js";

/**
 * Automatic GENERATE from unused actions (DDR-003 §9). Pure and deterministic: the order of
 * eligible planets comes from route hops and the given seeded rng only.
 *
 * - Unused actions = budget minus the accepted orders that cost an action.
 * - Eligible planets: owned at round start, not contested (while `siegeBlocksPlanet`), not production-blocked, and below
 *   `maxGeneratePerPlanet` counting the player's own GENERATE orders (0 = unlimited).
 * - The planets are filled in passes, one GENERATE each per pass, so with no cap every planet gets
 *   one before any planet gets a second. Actions left when no planet is eligible are lost.
 */
export function autoGenerateOrders(
  state: Pick<GameState, "planets" | "routes" | "players"> & Partial<Pick<GameState, "round" | "sieges">>,
  playerId: string,
  acceptedOrders: readonly Order[],
  config: Pick<GameConfig, "actionsPerPlanet"> &
    Partial<Pick<GameConfig, "autoGenerate" | "maxGeneratePerPlanet" | "retreatCostsAction" | "siegeBlocksPlanet">>,
  rng: Pick<Rng, "int">
): GenerateOrder[] {
  const mode = config.autoGenerate ?? "off";
  if (mode === "off") return [];

  const retreatCosts = config.retreatCostsAction ?? false;
  const spent = acceptedOrders.filter((o) => o.type !== "RETREAT" || retreatCosts).length;
  let remaining = actionBudget(state, playerId, config) - spent;
  if (remaining <= 0) return [];

  const round = state.round ?? 0;
  const siegeBlocks = config.siegeBlocksPlanet ?? true;
  const eligible = Object.values(state.planets)
    .filter(
      (p) =>
        p.ownerId === playerId &&
        !(siegeBlocks && isContested(state, p.id)) &&
        !(p.productionBlockedUntilRound !== undefined && round <= p.productionBlockedUntilRound)
    )
    .map((p) => p.id)
    .sort();
  if (eligible.length === 0) return [];

  // Seeded shuffle: the order for "random", the tie-break for "farthestFromHome"
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [eligible[i], eligible[j]] = [eligible[j]!, eligible[i]!];
  }
  if (mode === "farthestFromHome") {
    const hops = hopsFrom(state, state.players[playerId]?.homePlanetId ?? legacyHomePlanetId(playerId));
    // Stable sort keeps the shuffled order among planets at the same distance
    eligible.sort((a, b) => (hops[b] ?? -1) - (hops[a] ?? -1));
  }

  const cap = config.maxGeneratePerPlanet ?? 0;
  const count: Record<string, number> = {};
  for (const o of acceptedOrders) {
    if (o.type === "GENERATE") count[o.planetId] = (count[o.planetId] ?? 0) + 1;
  }

  const orders: GenerateOrder[] = [];
  while (remaining > 0) {
    let added = false;
    for (const planetId of eligible) {
      if (remaining <= 0) break;
      if (cap > 0 && (count[planetId] ?? 0) >= cap) continue;
      orders.push({ type: "GENERATE", playerId, planetId, auto: true });
      count[planetId] = (count[planetId] ?? 0) + 1;
      remaining--;
      added = true;
    }
    if (!added) break;
  }
  return orders;
}

/** Games created before `Player.homePlanetId`: the layout's home of `player-N` is `p-(N-1)-0`. */
function legacyHomePlanetId(playerId: string): string | undefined {
  const seat = /^player-(\d+)$/.exec(playerId);
  return seat ? `p-${Number(seat[1]) - 1}-0` : undefined;
}

/** Route hops from a planet to every reachable planet (BFS). Empty without a start planet. */
function hopsFrom(state: Pick<GameState, "planets" | "routes">, start: string | undefined): Record<string, number> {
  const hops: Record<string, number> = {};
  if (!start || !state.planets[start]) return hops;
  const next: Record<string, string[]> = {};
  for (const r of state.routes) (next[r.from] ??= []).push(r.to);
  hops[start] = 0;
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const to of next[id] ?? []) {
      if (hops[to] === undefined) {
        hops[to] = hops[id]! + 1;
        queue.push(to);
      }
    }
  }
  return hops;
}
