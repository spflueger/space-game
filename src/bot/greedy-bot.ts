import type { GameConfig } from "../config.js";
import type { PlayerView } from "../engine/view.js";
import type { Order, PlayCardOrder } from "../types.js";
import { cardDef } from "../engine/cards.js";
import { comboBonuses } from "../engine/combos.js";
import { BLOCKADE_MIN_UNITS, SEND_REF, cardKeywords, targetKindOf } from "../engine/keywords.js";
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
  // Deep Space (DDR-010 §6): every known planet a fleet reaches within its supplies counts as a
  // neighbour; the bot never flies blind
  const deep = view.deepSpace;
  if (deep) {
    // At most 2 rounds, within the supplies and the room's flight limit (owner Q30, 0 = none)
    const rounds = Math.min(deep.supplyRounds + 1, 2, deep.maxFlightRounds > 0 ? deep.maxFlightRounds : Infinity);
    // Slightly less than the engine's limit, so rounding never makes a target one round too far
    const reach = rounds * deep.unit + deep.hitRadius - 1e-6;
    for (const a of Object.values(view.planets)) {
      if (a.ownerId !== playerId || !a.position) continue;
      for (const b of Object.values(view.planets)) {
        if (b.id === a.id || !b.position) continue;
        if (Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) > reach) continue;
        const list = (adj[a.id] ??= []);
        if (!list.includes(b.id)) list.push(b.id);
      }
    }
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

  const cardMode = view.cardMode === "commandDeck" && view.cards !== undefined;
  if (budget <= 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, [])] : retreats;

  const orders: Order[] = [];

  // Owned planets
  const ownedPlanets = Object.values(view.planets).filter((p) => p.ownerId === playerId);
  if (ownedPlanets.length === 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, [])] : retreats;

  // King of the Hill (DDR-005 §2): go for the Hill, and keep the units on it once it is ours
  const hillId = view.hill?.planetId;

  // Track remaining forces available to dispatch per planet
  const remainingForces: Record<string, number> = {};
  for (const p of ownedPlanets) {
    remainingForces[p.id] = p.id === hillId ? 0 : (p.forces ?? 0);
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
  const sectorBonus = sectorBonusPriority(view, playerId);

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
        knownForces !== null
          ? knownForces
          : neighborId === hillId
          ? (config.hillStartForces ?? 10)
          : config.neutralForces;

      // We want an advantage of at least +2 forces, keeping at least 1 defender at home
      const minNeededToSend = estimatedDefenderForces + 2;
      const maxAvailableToSend = Math.max(0, (remainingForces[origin.id] ?? 0) - 1);

      if (maxAvailableToSend >= minNeededToSend) {
        const forcesToSend = Math.min(maxAvailableToSend, minNeededToSend + 2);
        // Priority: attack enemy > neutral; then lower target forces
        const priority =
          (neighbor.ownerId !== null ? 100 : 50) -
          estimatedDefenderForces +
          (neighborId === hillId ? 150 : 0) +
          (sectorBonus[neighborId] ?? 0);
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

  // Deep Space (DDR-010 §6): Survey when no target is in reach, Scan a known target of unknown size
  if (deep && orders.length < budget) {
    const targets = ownedPlanets.flatMap((p) => (adj[p.id] ?? []).filter((id) => view.planets[id]?.ownerId !== playerId));
    const surveyFrom = [...ownedPlanets].sort((a, b) => (b.forces ?? 0) - (a.forces ?? 0) || a.id.localeCompare(b.id))[0];
    if (targets.length < 2 && surveyFrom) {
      orders.push({ type: "SURVEY", playerId, planetId: surveyFrom.id });
    } else if (orders.length < budget - 1) {
      const unknown = ownedPlanets.find((p) => (adj[p.id] ?? []).some((id) => view.planets[id]?.ownerId !== playerId && view.planets[id]?.forces === null));
      if (unknown) orders.push({ type: "SCAN", playerId, planetId: unknown.id });
    }
  }

  // Deep Space (DDR-010 §7): every send gets a tag, so an Assault card can go on its fleet
  if (deep) {
    let n = 0;
    for (const o of orders) if (o.type === "SEND_FORCES") o.tag = `b${++n}`;
  }

  // Command Deck (DDR-004 §8): no GENERATE, play and buy cards instead
  if (cardMode) {
    const attackTargets = orders
      .filter((o): o is Extract<Order, { type: "SEND_FORCES" }> => o.type === "SEND_FORCES")
      .filter((o) => view.planets[o.toPlanetId]?.ownerId !== playerId)
      .map((o) => ({ id: o.toPlanetId, forces: o.forces, ...(o.tag ? { tag: o.tag } : {}) }));
    return [...retreats, ...orders, ...botCardOrders(view, playerId, config, attackTargets)];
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

/**
 * Extra attack priority per planet for sector bonuses (DDR-006 §7): planets of a sub-sector with a
 * bonus that the bot does not hold yet, the more the closer it is to holding it (the last missing
 * planet most).
 */
export function sectorBonusPriority(view: PlayerView, playerId: string): Record<string, number> {
  const result: Record<string, number> = {};
  const bonus = view.sectorBonus;
  if (!bonus) return result;
  for (const ss of view.subSectors ?? []) {
    if (!bonus.current[ss.id] || bonus.holders[ss.id] === playerId) continue;
    const missing = ss.planetIds.filter((id) => view.planets[id]?.ownerId !== playerId);
    if (missing.length === 0) continue;
    const share = (ss.planetIds.length - missing.length) / ss.planetIds.length;
    const boost = missing.length === 1 ? 80 : Math.round(40 * share);
    for (const id of missing) result[id] = boost;
  }
  return result;
}

/**
 * Card plays and buys of the greedy bot (DDR-004 §8), from its own view only:
 * - Produce on the own planet nearest to a planet that is not ours (fewest route hops),
 *   respecting the per-planet production cap and blocked planets.
 * - Assault on the planet the bot attacks with the most units this round, else on a planet where
 *   it has landed units. Deep Space (DDR-010 §7): on the fleet of that biggest attack (its send's
 *   tag), never on a planet.
 * - Credits and Draw cards are always played; Scrap removes the cheapest other card in the hand.
 * - Equip cards (DDR-007 §6) go on the most threatened own border planet without equipment: the
 *   most visible enemy units next door (unknown counts as 1) and landed attackers, fewest own units.
 * - Colour combos (DDR-007 §4) happen as they come; the bot does not plan for them.
 * - Buys the most expensive affordable offers, Produce cards first while it owns few planets.
 * Cards that cannot be used now stay in the hand.
 */
export function botCardOrders(
  view: PlayerView,
  playerId: string,
  config: GameConfig,
  attackTargets: ReadonlyArray<{ id: string; forces: number; tag?: string }>
): Order[] {
  const cards = view.cards;
  if (!cards) return [];
  const result: Order[] = [];

  const adj: Record<string, string[]> = {};
  for (const r of view.routes) (adj[r.from] ??= []).push(r.to);
  // Hops from every planet to the nearest planet that is not ours
  const hops: Record<string, number> = {};
  const queue: string[] = [];
  for (const p of Object.values(view.planets)) {
    if (p.ownerId !== playerId) {
      hops[p.id] = 0;
      queue.push(p.id);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    for (const n of adj[id] ?? []) {
      if (hops[n] === undefined) {
        hops[n] = hops[id]! + 1;
        queue.push(n);
      }
    }
  }
  const maxGenerate = view.maxGeneratePerPlanet ?? config.maxGeneratePerPlanet ?? 0;
  const siegeBlocks = view.siegeBlocksPlanet ?? config.siegeBlocksPlanet ?? true;
  const producers = Object.values(view.planets)
    .filter((p) => p.ownerId === playerId && !p.productionBlocked && !(p.contested && siegeBlocks))
    .sort((a, b) => (hops[a.id] ?? 99) - (hops[b.id] ?? 99) || a.id.localeCompare(b.id));
  const produced: Record<string, number> = {};
  const nextProducer = (): string | null => {
    for (const p of producers) {
      if (maxGenerate === 0 || (produced[p.id] ?? 0) < maxGenerate) return p.id;
    }
    return null;
  };

  // Equip target (DDR-007 §6): the own border planet under the most threat, without equipment
  const equipped = new Set<string>();
  const threat = (id: string): number => {
    const p = view.planets[id]!;
    let t = Object.entries(p.landed ?? {}).reduce((n, [c, k]) => n + (c === playerId ? 0 : k), 0);
    for (const n of adj[id] ?? []) {
      const q = view.planets[n];
      if (q && q.ownerId !== null && q.ownerId !== playerId) t += q.forces ?? 1;
    }
    return t;
  };
  const equipTarget = (): string | null =>
    Object.values(view.planets)
      .filter((p) => p.ownerId === playerId && !p.equipment && !equipped.has(p.id) && (hops[p.id] ?? 99) <= 1)
      .map((p) => ({ id: p.id, threat: threat(p.id), forces: p.forces ?? 0 }))
      .sort((a, b) => b.threat - a.threat || a.forces - b.forces || a.id.localeCompare(b.id))[0]?.id ?? null;

  const sieges = Object.values(view.planets).filter((p) => p.ownerId !== playerId && (p.landed?.[playerId] ?? 0) > 0);
  const assaultTarget =
    [...attackTargets].sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0]?.id ?? sieges[0]?.id ?? null;
  const biggestTagged = [...attackTargets].filter((a) => a.tag).sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0];
  const fleetTarget = biggestTagged ? `${SEND_REF}${biggestTagged.tag}` : null;
  const deep = !!view.deepSpace;

  // Blockade (DDR-009 §3): only worth it on an attack of enough units; the biggest one
  const blockadeTarget =
    [...attackTargets].filter((t) => t.forces >= BLOCKADE_MIN_UNITS).sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0]?.id ?? null;

  const left = [...cards.hand].sort((a, b) => (cardDef(b)?.cost ?? 0) - (cardDef(a)?.cost ?? 0) || a.localeCompare(b));
  let credits = cards.bank;
  const scrapOrder = ["strike", "trade", "supply"];
  while (left.length > 0) {
    const id = left.shift()!;
    const e = cardDef(id)?.effects;
    if (!e) continue;
    // Pick a target per keyword by its kind (keywords.ts); a card without a usable target stays
    const targets: Record<string, string> = {};
    let usable = true;
    let scrapped: string | null = null;
    for (const { handler } of cardKeywords(e)) {
      if (!handler.target) continue;
      let target: string | null = null;
      if (targetKindOf(handler, deep) === "fleet") target = fleetTarget;
      else if (handler.id === "equip") target = equipTarget();
      else if (handler.target === "ownPlanet") target = nextProducer();
      else if (handler.id === "blockade") target = blockadeTarget;
      else if (handler.target === "attackPlanet") target = assaultTarget;
      else if (handler.target === "handCard") {
        target =
          [...left].sort(
            (a, b) =>
              (cardDef(a)?.cost ?? 0) - (cardDef(b)?.cost ?? 0) ||
              (scrapOrder.indexOf(a) + 1 || 99) - (scrapOrder.indexOf(b) + 1 || 99)
          )[0] ?? null;
        scrapped = target;
      }
      if (!target) {
        usable = false;
        break;
      }
      targets[handler.id] = target;
    }
    if (!usable) continue;
    if (scrapped) left.splice(left.indexOf(scrapped), 1);
    if (targets.produce) produced[targets.produce] = (produced[targets.produce] ?? 0) + 1;
    if (targets.equip) equipped.add(targets.equip);
    const firstPlanet = Object.values(targets).find((t) => view.planets[t]) ?? "";
    const order: PlayCardOrder = { type: "PLAY_CARD", playerId, planetId: firstPlanet, cardId: id, targets };
    credits += e.credits ?? 0;
    result.push(order);
  }

  // Combo Credits pay for buys too (DDR-007 §4)
  for (const b of comboBonuses(result as PlayCardOrder[])) if (b.handler.id === "credits") credits += b.amount;

  const fewPlanets = producers.length < 5;
  const offers = [...cards.offers].sort((a, b) => {
    const da = cardDef(a);
    const db = cardDef(b);
    if (fewPlanets) {
      const pa = (da?.effects.produce ?? 0) > 0 ? 1 : 0;
      const pb = (db?.effects.produce ?? 0) > 0 ? 1 : 0;
      if (pa !== pb) return pb - pa;
    }
    return (db?.cost ?? 0) - (da?.cost ?? 0) || a.localeCompare(b);
  });
  for (const id of offers) {
    const cost = cardDef(id)?.cost ?? Infinity;
    if (cost <= credits) {
      credits -= cost;
      result.push({ type: "BUY_CARD", playerId, planetId: "", cardId: id });
    }
  }
  return result;
}
