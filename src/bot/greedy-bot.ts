import type { GameConfig } from "../config.js";
import type { PlayerView } from "../engine/view.js";
import type { CardPlayMode, Order, PlayCardOrder } from "../types.js";
import { cardActionCost, cardDef, hasSecondary, playEffects, playNetActions } from "../engine/cards.js";
import { allyBonuses } from "../engine/ally.js";
import { BLOCKADE_MIN_UNITS, cardKeywords } from "../engine/keywords.js";
import { capitalOf } from "../engine/capital.js";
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

  const cardMode = view.cardMode === "commandDeck" && view.cards !== undefined;
  if (budget <= 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, [], [], 0)] : retreats;

  const orders: Order[] = [];

  // Owned planets
  const ownedPlanets = Object.values(view.planets).filter((p) => p.ownerId === playerId);
  if (ownedPlanets.length === 0) return cardMode ? [...retreats, ...botCardOrders(view, playerId, config, [], [], 0)] : retreats;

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

  // Command Deck (DDR-004 §8): no GENERATE, play and buy cards instead
  if (cardMode) {
    const sends = orders.filter((o): o is Extract<Order, { type: "SEND_FORCES" }> => o.type === "SEND_FORCES");
    const attackTargets = sends
      .filter((o) => view.planets[o.toPlanetId]?.ownerId !== playerId)
      .map((o) => ({ id: o.toPlanetId, forces: o.forces }));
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
  attackTargets: ReadonlyArray<{ id: string; forces: number }>,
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
      if (handler.id === "beacon" && (beaconUsed || !capital || view.planets[capital]?.ownerId !== playerId)) return null;
      if (handler.id === "outpost" && beaconUsed) return null;
      if (!handler.target) continue;
      let target: string | null = null;
      if (handler.id === "equip") target = equipTarget();
      else if (handler.id === "outpost") target = outpostTarget();
      else if (handler.id === "hire") target = producers[0]?.id ?? null;
      else if (handler.target === "ownPlanet") target = nextProducer();
      else if (handler.id === "blockade") target = blockadeTarget;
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
    credits += (e.credits ?? 0) - (e.pay ?? 0);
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
