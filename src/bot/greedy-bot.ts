import type { GameConfig } from "../config.js";
import type { DeepSpaceView, PlayerView } from "../engine/view.js";
import type { CardPlayMode, Order, PlayCardOrder, Point } from "../types.js";
import { cardActionCost, cardDef, hasSecondary, playCredits, playEffects, playNetActions } from "../engine/cards.js";
import { allyBonuses } from "../engine/ally.js";
import { BLOCKADE_MIN_UNITS, FLEET_REF, SEND_REF, cardKeywords, targetKindOf } from "../engine/keywords.js";
import { capitalOf } from "../engine/capital.js";
import { LANE_MAX_FLIGHT_ROUNDS } from "../engine/deepSpace.js";
import type { Rng } from "../utils/prng.js";

/** The net actions of the round's locked plays (cost minus +Actions, DDR-010 §2–§3). */
function lockedNetActions(view: PlayerView): number {
  return (view.cards?.locked ?? []).reduce((n, o) => n + playNetActions(o.cardId, o.mode), 0);
}

/**
 * The next Draw card a bot plays at once (DDR-010 §3, §9), or null. Plays that give at least as
 * many actions as they use come first; others only while 2 actions are left after them (one for a
 * move or a card). Draw cards with a planet or move target are left alone; a hand-card target is
 * the cheapest other hand card.
 */
export function botDrawPlay(view: PlayerView, playerId: string): PlayCardOrder | null {
  const cards = view.cards;
  if (view.cardMode !== "commandDeck" || !cards) return null;
  const left = view.actionBudget - lockedNetActions(view);
  const candidates = cards.hand
    .filter((id) => (playEffects(id, "primary").draw ?? 0) > 0)
    .sort((a, b) => playNetActions(a, "primary") - playNetActions(b, "primary") || a.localeCompare(b));
  for (const id of candidates) {
    const net = playNetActions(id, "primary");
    if (cardActionCost(id) > left + (playEffects(id, "primary").gainActions ?? 0)) continue;
    if (net > 0 && left - net < 2) continue;
    const targets: Record<string, string> = {};
    let ok = true;
    for (const { handler } of cardKeywords(playEffects(id, "primary"))) {
      if (!handler.target) continue;
      if (handler.target !== "handCard") {
        ok = false;
        break;
      }
      const rest = [...cards.hand];
      rest.splice(rest.indexOf(id), 1);
      const cheapest = rest.sort((a, b) => (cardDef(a)?.cost ?? 0) - (cardDef(b)?.cost ?? 0) || a.localeCompare(b))[0];
      if (!cheapest) {
        ok = false;
        break;
      }
      targets[handler.id] = cheapest;
    }
    if (!ok) continue;
    return { type: "PLAY_CARD", playerId, planetId: "", cardId: id, targets };
  }
  return null;
}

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
  // Locked Draw plays of this round already used (or gave) actions (DDR-010 §3)
  budget -= lockedNetActions(view);

  const deep = view.deepSpace;
  /** Deep Space: the room's flight limit per order (owner Q30; 0 = none) */
  const maxRounds = deep && deep.maxFlightRounds > 0 ? deep.maxFlightRounds : Infinity;
  // Build adjacency list: from -> to[]. Deep Space: a lane longer than one order may fly is no
  // neighbour (the engine would reject the send)
  const adj: Record<string, string[]> = {};
  for (const r of view.routes) {
    if (deep && maxRounds !== Infinity) {
      const a = view.planets[r.from]?.position;
      const b = view.planets[r.to]?.position;
      // A shown lane may take up to 2 rounds (DDR-014 §4)
      if (!a || !b || flightRoundsTo(deep, a, b, true) > Math.max(maxRounds, LANE_MAX_FLIGHT_ROUNDS)) continue;
    }
    if (!adj[r.from]) adj[r.from] = [];
    adj[r.from]!.push(r.to);
  }
  // Deep Space (DDR-012 §6): every known planet a fleet reaches within its supplies counts as a
  // neighbour; the bot never flies blind
  if (deep) {
    // At most 2 rounds, within the supplies and the room's flight limit (owner Q30, 0 = none)
    const rounds = Math.min(deep.supplyRounds + 1, 2, maxRounds);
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

  // Deep Space (DDR-012 §4.4): every stranded fleet flies on, to a target it reaches within its
  // supplies, in steps as long as the room allows
  const flyAttacks: Array<{ id: string; forces: number; fleetId: string }> = [];
  if (deep) {
    const flyCosts = deep.strandedOrderCostsAction;
    for (const fleet of view.fleets) {
      if (!fleet.stranded || !fleet.toPos) continue;
      if (flyCosts && budget <= 0) break;
      const fly = strandedFleetOrder(view, playerId, config, deep, maxRounds, fleet.id, fleet.toPos, fleet.forces, fleet.supply ?? 0);
      if (!fly) continue;
      if (flyCosts) budget--;
      retreats.push(fly.order);
      if (fly.attack) flyAttacks.push({ id: fly.order.toPlanetId, forces: fleet.forces, fleetId: fleet.id });
    }
  }

  const cardMode = view.cardMode === "commandDeck" && view.cards !== undefined;
  if (budget <= 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, flyAttacks, [], 0)] : retreats;

  const orders: Order[] = [];

  // Owned planets
  const ownedPlanets = Object.values(view.planets).filter((p) => p.ownerId === playerId);
  if (ownedPlanets.length === 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, flyAttacks, [], 0)] : retreats;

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

  // Deep Space (DDR-012 §4.1, §6): a known target farther than one order may fly gets a fleet in
  // steps: a Send to the point at the room's limit on the way, then Fly orders (above)
  const hops = new Set<Order>();
  if (deep && maxRounds !== Infinity && orders.length < budget) {
    for (const hop of hopCandidates(view, playerId, config, deep, maxRounds, ownedPlanets, adj, remainingForces, hillId, sectorBonus)) {
      if (orders.length >= budget) break;
      const available = remainingForces[hop.fromId] ?? 0;
      if (available <= hop.forces) continue;
      const order: Order = { type: "SEND_FORCES", playerId, planetId: hop.fromId, toPlanetId: "", toPoint: hop.point, forces: hop.forces };
      orders.push(order);
      hops.add(order);
      remainingForces[hop.fromId] = available - hop.forces;
    }
  }

  // Deep Space (DDR-012 §6): Survey when no target is in reach, Scan a known target of unknown size
  if (deep && orders.length < budget) {
    const targets = [...new Set(ownedPlanets.flatMap((p) => (adj[p.id] ?? []).filter((id) => view.planets[id]?.ownerId !== playerId)))];
    // A different planet each round (a Survey from the same planet finds nothing new); with no
    // target at all, up to 2 planets
    const byId = [...ownedPlanets].sort((a, b) => a.id.localeCompare(b.id));
    const surveys = targets.length === 0 ? Math.min(2, byId.length, budget - orders.length) : 1;
    if (targets.length < 2 && byId.length > 0) {
      for (let i = 0; i < surveys; i++) {
        orders.push({ type: "SURVEY", playerId, planetId: byId[(view.round * surveys + i) % byId.length]!.id });
      }
    } else if (orders.length < budget - 1) {
      const unknown = ownedPlanets.find((p) => (adj[p.id] ?? []).some((id) => view.planets[id]?.ownerId !== playerId && view.planets[id]?.forces === null));
      if (unknown) orders.push({ type: "SCAN", playerId, planetId: unknown.id });
    }
  }

  // Deep Space (DDR-012 §7): every send gets a tag, so an Assault card can go on its fleet
  if (deep) {
    let n = 0;
    for (const o of orders) if (o.type === "SEND_FORCES") o.tag = `b${++n}`;
  }

  // Command Deck (DDR-004 §8): no GENERATE, play and buy cards instead
  if (cardMode) {
    const sends = orders.filter((o): o is Extract<Order, { type: "SEND_FORCES" }> => o.type === "SEND_FORCES");
    // A step towards a far target (hop) attacks nothing this round
    const attackTargets: AttackTarget[] = sends
      .filter((o) => !hops.has(o) && view.planets[o.toPlanetId]?.ownerId !== playerId)
      .map((o) => ({ id: o.toPlanetId, forces: o.forces, ...(o.tag ? { tag: o.tag } : {}) }));
    attackTargets.push(...flyAttacks);
    const moves = sends.map((o) => ({ from: o.planetId, to: o.toPlanetId, forces: o.forces }));
    // Retreats that cost an action were already taken off the budget
    const actionsLeft = Math.max(0, budget - orders.length);
    return [...retreats, ...orders, ...botCardOrders(view, playerId, config, attackTargets, moves, actionsLeft)];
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
 * Card plays, buys and actions of the greedy bot (DDR-004 §8, DDR-009), from its own view only.
 * For every hand card (dearest first; the +Actions cards all draw, so botDrawPlay played them
 * already, DDR-010 §9) the bot uses the primary effect when it finds targets for
 * it, else the alternative, else it keeps the card in the hand. Targets by kind:
 * - Produce on the own planet nearest to a planet that is not ours (fewest route hops), within the
 *   per-planet production-card limit; Hire (Mercenary Contract) the same, without the limit.
 * - Assault on the planet the bot attacks with the most units this round, else where it is landed.
 *   Deep Space (DDR-012 §7): on the fleet of that biggest attack (its send's tag), never on a planet.
 * - Equip cards (DDR-007 §6) on the most threatened own border planet without equipment.
 * - Reveal / Scout on a neighbouring planet whose units it does not know.
 * - Stealth on its biggest Move of the round.
 * - Scrap the cheapest other hand card.
 * - Pay only while the Credits last; every play only while its action cost fits (DDR-010 §2).
 * Then: Muster with the actions left (once per planet, nearest the front first), buy the dearest
 * affordable offers (Produce cards first while it owns few planets). Ally bonuses happen as they come.
 */
export function botCardOrders(
  view: PlayerView,
  playerId: string,
  config: GameConfig,
  attackTargets: ReadonlyArray<AttackTarget>,
  moves: ReadonlyArray<{ from: string; to: string; forces: number }> = [],
  actionsLeft = view.actionBudget - lockedNetActions(view)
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
  const cardLimit = view.cardProductionPerPlanet ?? config.cardProductionPerPlanet ?? view.maxGeneratePerPlanet ?? 0;
  const siegeBlocks = view.siegeBlocksPlanet ?? config.siegeBlocksPlanet ?? true;
  const producers = Object.values(view.planets)
    .filter((p) => p.ownerId === playerId && !p.productionBlocked && !(p.contested && siegeBlocks))
    .sort((a, b) => (hops[a.id] ?? 99) - (hops[b.id] ?? 99) || a.id.localeCompare(b.id));
  const produced: Record<string, number> = {};
  const nextProducer = (): string | null => {
    for (const p of producers) {
      if (cardLimit === 0 || (produced[p.id] ?? 0) < cardLimit) return p.id;
    }
    return null;
  };

  // Threat on an own planet: landed attackers and visible enemy units next door (unknown = 1)
  const threat = (id: string): number => {
    const p = view.planets[id]!;
    let t = Object.entries(p.landed ?? {}).reduce((n, [c, k]) => n + (c === playerId ? 0 : k), 0);
    for (const n of adj[id] ?? []) {
      const q = view.planets[n];
      if (q && q.ownerId !== null && q.ownerId !== playerId) t += q.forces ?? 1;
    }
    return t;
  };
  const equipped = new Set<string>();
  const equipTarget = (): string | null =>
    Object.values(view.planets)
      .filter((p) => p.ownerId === playerId && !p.equipment && !equipped.has(p.id) && (hops[p.id] ?? 99) <= 1)
      .map((p) => ({ id: p.id, threat: threat(p.id), forces: p.forces ?? 0 }))
      .sort((a, b) => b.threat - a.threat || a.forces - b.forces || a.id.localeCompare(b.id))[0]?.id ?? null;
  const revealed = new Set<string>();
  const unknownNeighbour = (): string | null => {
    const ids = new Set<string>();
    for (const p of Object.values(view.planets)) {
      if (p.ownerId !== playerId) continue;
      for (const n of adj[p.id] ?? []) {
        const q = view.planets[n];
        if (q && q.ownerId !== playerId && q.forces === null && !revealed.has(n)) ids.add(n);
      }
    }
    return [...ids].sort()[0] ?? null;
  };
  // Sabotage (DDR-010 §10): the strongest enemy equipment it can see, once per planet
  const sabotaged = new Set<string>();
  const sabotageTarget = (): string | null => {
    const t = Object.values(view.planets)
      .filter((p) => p.ownerId !== playerId && p.equipment && p.equipment.ownerId !== playerId && !sabotaged.has(p.id))
      .sort((a, b) => (cardDef(b.equipment!.cardId)?.cost ?? 0) - (cardDef(a.equipment!.cardId)?.cost ?? 0) || a.id.localeCompare(b.id))[0];
    if (t) sabotaged.add(t.id);
    return t?.id ?? null;
  };
  const capital = capitalOf(view.players[playerId]);
  const outpostTarget = (): string | null =>
    producers.find((p) => p.id !== capital && !(view.network?.base ?? []).includes(p.id))?.id ?? null;
  const stealthed = new Set<string>();
  const moveTarget = (): string | null => {
    const m = [...moves].filter((x) => !stealthed.has(`${x.from}>${x.to}`)).sort((a, b) => b.forces - a.forces)[0];
    return m ? `${m.from}>${m.to}` : null;
  };

  const sieges = Object.values(view.planets).filter((p) => p.ownerId !== playerId && (p.landed?.[playerId] ?? 0) > 0);
  const assaultTarget =
    [...attackTargets].sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0]?.id ?? sieges[0]?.id ?? null;
  const biggestTagged = [...attackTargets]
    .filter((a) => a.tag || a.fleetId)
    .sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0];
  const fleetTarget = biggestTagged
    ? biggestTagged.tag
      ? `${SEND_REF}${biggestTagged.tag}`
      : `${FLEET_REF}${biggestTagged.fleetId}`
    : null;
  const deep = !!view.deepSpace;

  // Blockade (DDR-011): only worth it on an attack of enough units, the biggest one
  const blockadeTarget =
    [...attackTargets]
      .filter((t) => t.forces >= BLOCKADE_MIN_UNITS)
      .sort((a, b) => b.forces - a.forces || a.id.localeCompare(b.id))[0]?.id ?? null;

  const left = [...cards.hand].sort((a, b) => (cardDef(b)?.cost ?? 0) - (cardDef(a)?.cost ?? 0) || a.localeCompare(b));
  let credits = cards.bank;
  let actions = actionsLeft;
  let beaconUsed = !!cards.beacon;
  const scrapOrder = ["strike", "trade", "supply"];
  const cheapestOther = (): string | null =>
    [...left].sort(
      (a, b) =>
        (cardDef(a)?.cost ?? 0) - (cardDef(b)?.cost ?? 0) ||
        (scrapOrder.indexOf(a) + 1 || 99) - (scrapOrder.indexOf(b) + 1 || 99)
    )[0] ?? null;

  /** Targets for one effect of a card, or null when it cannot be used now. */
  const plan = (cardId: string, mode: CardPlayMode): { targets: Record<string, string>; handCards: string[] } | null => {
    const e = playEffects(cardId, mode);
    // Draw cards are played at once by the server, not as orders (DDR-010 §3)
    if ((e.draw ?? 0) > 0) return null;
    // Its action cost (DDR-010 §2); +Actions of the same play count
    if (playNetActions(cardId, mode) > actions || cardActionCost(cardId) > actions + (e.gainActions ?? 0)) return null;
    const targets: Record<string, string> = {};
    const handCards: string[] = [];
    for (const { handler, amount } of cardKeywords(e)) {
      if (handler.id === "pay" && credits < amount) return null;
      // Tax (DDR-010 §10) that pays nothing with the planets owned is a wasted action
      if (handler.id === "tax" && Math.floor((cards.ownedPlanets ?? 0) / amount) === 0) return null;
      if (handler.id === "beacon" && (beaconUsed || !capital || view.planets[capital]?.ownerId !== playerId)) return null;
      if (handler.id === "outpost" && beaconUsed) return null;
      if (!handler.target) continue;
      let target: string | null = null;
      if (targetKindOf(handler, deep) === "fleet") target = fleetTarget;
      else if (handler.id === "equip") target = equipTarget();
      else if (handler.id === "outpost") target = outpostTarget();
      else if (handler.id === "hire") target = producers[0]?.id ?? null;
      else if (handler.target === "ownPlanet") target = nextProducer();
      else if (handler.id === "blockade") target = blockadeTarget;
      else if (handler.id === "sabotage") target = sabotageTarget();
      else if (handler.target === "attackPlanet") target = assaultTarget;
      else if (handler.target === "otherPlanet" || handler.target === "adjacentPlanet") target = unknownNeighbour();
      else if (handler.target === "move") target = moveTarget();
      else if (handler.target === "handCard") {
        target = cheapestOther();
        if (target) handCards.push(target);
      }
      if (!target) return null;
      targets[handler.id] = target;
    }
    return { targets, handCards };
  };

  const plays: PlayCardOrder[] = [];
  while (left.length > 0) {
    const id = left.shift()!;
    if (!cardDef(id)) continue;
    let mode: CardPlayMode = "primary";
    let picked = plan(id, "primary");
    if (!picked && hasSecondary(id)) {
      mode = "secondary";
      picked = plan(id, "secondary");
    }
    if (!picked) continue;
    const { targets, handCards } = picked;
    for (const c of handCards) left.splice(left.indexOf(c), 1);
    if (targets.produce) produced[targets.produce] = (produced[targets.produce] ?? 0) + 1;
    if (targets.equip) equipped.add(targets.equip);
    if (targets.reveal) revealed.add(targets.reveal);
    if (targets.scout) revealed.add(targets.scout);
    if (targets.stealth) stealthed.add(targets.stealth);
    const e = playEffects(id, mode);
    if ((e.beacon ?? 0) > 0 || (e.outpost ?? 0) > 0) beaconUsed = true;
    credits += playCredits(e, cards.ownedPlanets ?? 0) - (e.pay ?? 0);
    actions -= playNetActions(id, mode);
    const firstPlanet = Object.values(targets).find((t) => view.planets[t]) ?? "";
    const order: PlayCardOrder = {
      type: "PLAY_CARD",
      playerId,
      planetId: firstPlanet,
      cardId: id,
      targets,
      ...(mode === "secondary" ? { mode } : {}),
    };
    plays.push(order);
    result.push(order);
  }
  // Ally Credits pay for buys too (DDR-010 §5)
  for (const b of allyBonuses(plays)) if (b.handler.id === "credits") credits += b.amount;

  // Muster (DDR-009 §6) with the actions left: once per planet, nearest the front first
  for (const p of producers) {
    if (actions <= 0) break;
    result.push({ type: "MUSTER", playerId, planetId: p.id });
    actions--;
  }

  const fewPlanets = producers.length < 5;
  const produces = (id: string) => {
    const d = cardDef(id);
    return (d?.effects.produce ?? 0) > 0 || (d?.effects.hire ?? 0) > 0 ? 1 : 0;
  };
  const preference = (a: string, b: string): number => {
    if (fewPlanets && produces(a) !== produces(b)) return produces(b) - produces(a);
    return (cardDef(b)?.cost ?? 0) - (cardDef(a)?.cost ?? 0) || a.localeCompare(b);
  };
  if (view.tradeRow) {
    result.push(...tradeRowBuys(view, playerId, credits, preference));
    return result;
  }
  const offers = [...cards.offers].sort(preference);
  for (const id of offers) {
    const cost = cardDef(id)?.cost ?? Infinity;
    if (cost <= credits) {
      credits -= cost;
      result.push({ type: "BUY_CARD", playerId, planetId: "", cardId: id });
    }
  }
  return result;
}

/** Row cards a bot rates highly (its first picks) and so bids a premium on (DDR-010 §9). */
export const TRADE_ROW_FAVOURITES = 2;

/** A seeded premium of 1–2 Credits for one bot, round and slot: deterministic, no shared RNG draw. */
export function bidPremium(playerId: string, round: number, slot: number): number {
  let h = 2166136261;
  for (const ch of `${playerId}:${round}:${slot}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return 1 + (h % 2);
}

/**
 * Trade-row buys of a bot (DDR-010 §7, §9): row cards and always-available consumables in its
 * preference order, while the Credits last. A row card gets a bid of its cost, plus a premium for
 * the bot's favourites (capped by the Credits left); a consumable is bought once at its price.
 */
export function tradeRowBuys(
  view: PlayerView,
  playerId: string,
  credits: number,
  preference: (a: string, b: string) => number
): Order[] {
  const row = view.tradeRow;
  if (!row) return [];
  const candidates: Array<{ cardId: string; slot?: number }> = [
    ...row.row.map((cardId, slot) => ({ cardId, slot })),
    ...row.consumables.map((cardId) => ({ cardId })),
  ].filter((c) => cardDef(c.cardId));
  candidates.sort((a, b) => preference(a.cardId, b.cardId) || (a.slot ?? 99) - (b.slot ?? 99));
  const result: Order[] = [];
  let favourites = 0;
  for (const c of candidates) {
    const cost = cardDef(c.cardId)!.cost;
    if (cost > credits) continue;
    if (c.slot === undefined) {
      credits -= cost;
      result.push({ type: "BUY_CARD", playerId, planetId: "", cardId: c.cardId });
      continue;
    }
    const premium = favourites < TRADE_ROW_FAVOURITES ? bidPremium(playerId, view.round, c.slot) : 0;
    favourites++;
    const bid = Math.min(cost + premium, credits);
    credits -= bid;
    result.push({ type: "BUY_CARD", playerId, planetId: "", cardId: c.cardId, slot: c.slot, bid });
  }
  return result;
}

/**
 * An attack of the round for the card plays: the target planet, the units, and the fleet that
 * carries it in Deep Space (DDR-012 §7): a send's `tag`, or a stranded fleet's id (`fleetId`).
 */
export interface AttackTarget {
  id: string;
  forces: number;
  tag?: string;
  fleetId?: string;
}

/** Rounds a flight takes (DDR-012 §2.3, as the engine's flightRounds): planets count their hit radius. */
function flightRoundsTo(deep: DeepSpaceView, from: Point, to: Point, toPlanet: boolean): number {
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  const path = toPlanet ? Math.max(0, d - deep.hitRadius) : d;
  return Math.max(1, Math.ceil(path / deep.unit - 1e-9));
}

/**
 * Rounds of a trip to a planet in steps of at most `maxRounds` rounds (DDR-012 §4.1): full steps to
 * points, then the last flight to the planet. `step` is the length of one full step.
 */
function tripRounds(deep: DeepSpaceView, from: Point, to: Point, maxRounds: number): number {
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  const step = hopLength(deep, maxRounds);
  let left = d;
  let rounds = 0;
  while (left > 0 && flightRoundsTo(deep, { x: 0, y: 0 }, { x: left, y: 0 }, true) > maxRounds) {
    left -= step;
    rounds += maxRounds;
  }
  return rounds + flightRoundsTo(deep, { x: 0, y: 0 }, { x: Math.max(0, left), y: 0 }, true);
}

/** One full step: slightly shorter than the limit, so rounding never makes it one round too long. */
function hopLength(deep: DeepSpaceView, maxRounds: number): number {
  return maxRounds * deep.unit * (1 - 1e-6);
}

/**
 * The point of the next step from `from` towards `to`, as far as the room allows, or null. It
 * avoids the hit radius of known planets that are not the bot's (landing there would attack).
 */
function hopPoint(view: PlayerView, playerId: string, deep: DeepSpaceView, from: Point, to: Point, maxRounds: number): Point | null {
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  if (d <= 0) return null;
  const avoid = Object.values(view.planets)
    .filter((p) => p.ownerId !== playerId && p.position)
    .map((p) => p.position!);
  for (const share of [1, 0.85, 0.7, 0.55]) {
    const len = Math.min(hopLength(deep, maxRounds) * share, d);
    const p = { x: from.x + ((to.x - from.x) * len) / d, y: from.y + ((to.y - from.y) * len) / d };
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue;
    if (!avoid.some((a) => Math.hypot(a.x - p.x, a.y - p.y) <= deep.hitRadius * 1.05)) return p;
  }
  return null;
}

/** Units the bot expects on a planet it has not scanned. */
function defenderEstimate(view: PlayerView, config: GameConfig, planetId: string): number {
  const forces = view.planets[planetId]?.forces;
  if (forces !== null && forces !== undefined) return forces;
  return planetId === view.hill?.planetId ? (config.hillStartForces ?? 10) : config.neutralForces;
}

/**
 * Deep Space steps (DDR-012 §4.1): known planets that are not the bot's and lie farther than one
 * order may fly, but whose whole trip still ends within the supplies (no certain attrition), with
 * the best origin for each; best first. The point is the first step towards the planet.
 */
function hopCandidates(
  view: PlayerView,
  playerId: string,
  config: GameConfig,
  deep: DeepSpaceView,
  maxRounds: number,
  ownedPlanets: ReadonlyArray<{ id: string; position?: Point }>,
  adj: Record<string, string[]>,
  remainingForces: Record<string, number>,
  hillId: string | undefined,
  sectorBonus: Record<string, number>
): Array<{ fromId: string; toId: string; forces: number; point: Point; priority: number }> {
  const inReach = new Set(ownedPlanets.flatMap((p) => adj[p.id] ?? []));
  const result: Array<{ fromId: string; toId: string; forces: number; point: Point; priority: number }> = [];
  for (const target of Object.values(view.planets)) {
    if (target.ownerId === playerId || !target.position || inReach.has(target.id)) continue;
    const estimate = defenderEstimate(view, config, target.id);
    let best: { fromId: string; forces: number; point: Point; rounds: number } | null = null;
    for (const origin of ownedPlanets) {
      if (!origin.position) continue;
      const rounds = tripRounds(deep, origin.position, target.position, maxRounds);
      if (rounds > deep.supplyRounds + 1) continue;
      const available = Math.max(0, (remainingForces[origin.id] ?? 0) - 1);
      if (available < estimate + 2) continue;
      const point = hopPoint(view, playerId, deep, origin.position, target.position, maxRounds);
      if (!point) continue;
      if (!best || rounds < best.rounds || (rounds === best.rounds && available > best.forces)) {
        best = { fromId: origin.id, forces: Math.min(available, estimate + 4), point, rounds };
      }
    }
    if (!best) continue;
    const priority =
      (target.ownerId !== null ? 100 : 50) - estimate - 10 * best.rounds + (target.id === hillId ? 150 : 0) + (sectorBonus[target.id] ?? 0);
    result.push({ fromId: best.fromId, toId: target.id, forces: best.forces, point: best.point, priority });
  }
  return result.sort((a, b) => b.priority - a.priority || a.toId.localeCompare(b.toId));
}

/**
 * The Fly order of a stranded fleet (DDR-012 §4.4): the best planet it can still reach within its
 * supplies (`supply` + 1 rounds), an attack it should win before an own planet; straight there when
 * one order may fly that far, else the next step towards it. Without such a planet, the step
 * towards the nearest own planet. `attack`: the fleet lands on a planet that is not the bot's.
 */
function strandedFleetOrder(
  view: PlayerView,
  playerId: string,
  config: GameConfig,
  deep: DeepSpaceView,
  maxRounds: number,
  fleetId: string,
  at: Point,
  forces: number,
  supply: number
): { order: Extract<Order, { type: "FLY" }>; attack: boolean } | null {
  let best: { id: string; score: number; to: Point } | null = null;
  let nearestOwn: { id: string; rounds: number; to: Point } | null = null;
  for (const p of Object.values(view.planets)) {
    if (!p.position) continue;
    const rounds = tripRounds(deep, at, p.position, maxRounds);
    const own = p.ownerId === playerId;
    if (own && (!nearestOwn || rounds < nearestOwn.rounds)) nearestOwn = { id: p.id, rounds, to: p.position };
    if (rounds > supply + 1) continue;
    let score: number;
    if (own) score = -rounds;
    else {
      const estimate = defenderEstimate(view, config, p.id);
      if (forces < estimate + 2) continue;
      score = (p.ownerId !== null ? 100 : 50) - estimate - 10 * rounds;
    }
    if (!best || score > best.score || (score === best.score && p.id < best.id)) best = { id: p.id, score, to: p.position };
  }
  const goal = best ?? nearestOwn;
  if (!goal) return null;
  const attack = view.planets[goal.id]?.ownerId !== playerId;
  if (maxRounds === Infinity || flightRoundsTo(deep, at, goal.to, true) <= maxRounds) {
    return { order: { type: "FLY", playerId, planetId: "", fleetId, toPlanetId: goal.id }, attack };
  }
  const point = hopPoint(view, playerId, deep, at, goal.to, maxRounds);
  if (!point) return null;
  return { order: { type: "FLY", playerId, planetId: "", fleetId, toPlanetId: "", toPoint: point }, attack: false };
}
