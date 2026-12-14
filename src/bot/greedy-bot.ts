import type { GameConfig } from "../config.js";
import type { PlayerView } from "../engine/view.js";
import type { Order } from "../types.js";
import type { Rng } from "../utils/prng.js";

/**
 * A greedy bot that decides orders using ONLY the fog-filtered `PlayerView`.
 *
 * Strategy:
 * 1. Calculate budget: actionsPerPlanet * ownedPlanets.
 * 2. Find all owned planets that have available forces.
 * 3. Inspect adjacent targets (neutral or enemy planets) for each owned planet.
 *    - If target forces are known (via scan intel) and attacker has > (target forces + 1),
 *      or if target is neutral and unscanned and attacker has >= (neutralForces + 2),
 *      order a SEND_FORCES attack with enough forces to win (e.g. min(forces - 1, targetEstimate + 2)).
 * 4. With any remaining budget, issue GENERATE orders on owned planets to grow forces.
 * 5. Returns strictly valid orders.
 */
export function botOrders(
  view: PlayerView,
  playerId: string,
  config: GameConfig,
  rng?: Pick<Rng, "next">
): Order[] {
  let budget = view.actionBudget ?? Object.values(view.planets).filter((p) => p.ownerId === playerId).length * config.actionsPerPlanet;

  // Build adjacency list: from -> to[]
  const adj: Record<string, string[]> = {};
  for (const r of view.routes) {
    if (!adj[r.from]) adj[r.from] = [];
    adj[r.from]!.push(r.to);
  }

  // Sieges (DDR-003 §6): retreat a landed force that is outnumbered more than 2:1 to an own neighbour
  const retreats: Order[] = [];
  const retreatCosts = view.retreatCostsAction ?? config.retreatCostsAction ?? false;
  for (const planet of Object.values(view.planets)) {
    const landed = planet.landed?.[playerId] ?? 0;
    if (landed <= 0 || planet.ownerId === playerId) continue;
    if (planet.forces === null || planet.forces <= landed * 2) continue;
    const refuge = (adj[planet.id] ?? []).find((id) => view.planets[id]?.ownerId === playerId);
    if (!refuge) continue;
    if (retreatCosts) {
      if (budget <= 0) continue;
      budget--;
    }
    retreats.push({ type: "RETREAT", playerId, planetId: planet.id, toPlanetId: refuge });
  }

  if (budget <= 0) return retreats;

  const orders: Order[] = [];

  // Owned planets
  const ownedPlanets = Object.values(view.planets).filter((p) => p.ownerId === playerId);
  if (ownedPlanets.length === 0) return retreats;

  // Track remaining forces available to dispatch per planet
  const remainingForces: Record<string, number> = {};
  for (const p of ownedPlanets) {
    remainingForces[p.id] = p.forces ?? 0;
  }

  // Reinforce own contested planets from uncontested neighbours, keeping half at home
  for (const target of ownedPlanets.filter((p) => p.contested)) {
    for (const fromId of adj[target.id] ?? []) {
      if (orders.length >= budget) break;
      const from = view.planets[fromId];
      if (!from || from.ownerId !== playerId || from.contested) continue;
      const spare = Math.floor(((remainingForces[fromId] ?? 0) - 1) / 2);
      if (spare <= 0) continue;
      orders.push({ type: "SEND_FORCES", playerId, planetId: fromId, toPlanetId: target.id, forces: spare });
      remainingForces[fromId] = (remainingForces[fromId] ?? 0) - spare;
    }
  }

  // Find candidate attacks: { from, to, forcesToSend }
  interface AttackCandidate {
    fromId: string;
    toId: string;
    forcesToSend: number;
    priority: number;
  }

  const attackCandidates: AttackCandidate[] = [];

  for (const origin of ownedPlanets) {
    const neighbors = adj[origin.id] || [];
    for (const neighborId of neighbors) {
      const neighbor = view.planets[neighborId];
      if (!neighbor || neighbor.ownerId === playerId) {
        // Skip friendly planets (or keep friendly reinforcement for later)
        continue;
      }

      // Estimate defender forces
      const knownForces = neighbor.forces;
      const estimatedDefenderForces =
        knownForces !== null ? knownForces : config.neutralForces;

      // We want an advantage of at least +2 forces, keeping at least 1 defender at home
      const minNeededToSend = estimatedDefenderForces + 2;
      const maxAvailableToSend = Math.max(0, (remainingForces[origin.id] ?? 0) - 1);

      if (maxAvailableToSend >= minNeededToSend) {
        const forcesToSend = Math.min(maxAvailableToSend, minNeededToSend + 2);
        // Priority: attack enemy > neutral; then lower target forces
        const priority = (neighbor.ownerId !== null ? 100 : 50) - estimatedDefenderForces;
        attackCandidates.push({
          fromId: origin.id,
          toId: neighborId,
          forcesToSend,
          priority,
        });
      }
    }
  }

  // Sort candidate attacks by priority descending
  attackCandidates.sort((a, b) => b.priority - a.priority);

  // Spend budget on attacks
  for (const attack of attackCandidates) {
    if (orders.length >= budget) break;

    const available = remainingForces[attack.fromId] ?? 0;
    if (available > attack.forcesToSend) {
      orders.push({
        type: "SEND_FORCES",
        playerId,
        planetId: attack.fromId,
        toPlanetId: attack.toId,
        forces: attack.forcesToSend,
      });
      remainingForces[attack.fromId] = available - attack.forcesToSend;
    }
  }

  // Spend any remaining budget on GENERATE orders across owned planets that may produce,
  // respecting the per-planet GENERATE cap (DDR-003 §7)
  const maxGenerate = view.maxGeneratePerPlanet ?? config.maxGeneratePerPlanet ?? 0;
  // A contested planet cannot generate while the siege blocks it (DDR-003 §4)
  const siegeBlocks = view.siegeBlocksPlanet ?? config.siegeBlocksPlanet ?? true;
  const generators = ownedPlanets.filter((p) => !p.productionBlocked && !(p.contested && siegeBlocks));
  const generateCount: Record<string, number> = {};
  let planetIdx = 0;
  let idleSteps = 0;
  while (orders.length < budget && generators.length > 0 && idleSteps < generators.length) {
    const planet = generators[planetIdx % generators.length]!;
    planetIdx++;
    const count = generateCount[planet.id] ?? 0;
    if (maxGenerate > 0 && count >= maxGenerate) {
      idleSteps++;
      continue;
    }
    idleSteps = 0;
    generateCount[planet.id] = count + 1;
    orders.push({
      type: "GENERATE",
      playerId,
      planetId: planet.id,
    });
  }

  return [...retreats, ...orders];
}
