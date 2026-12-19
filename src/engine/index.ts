import type { GameConfig } from "../config.js";
import type {
  BuyCardOrder,
  MusterOrder,
  RelocateCapitalOrder,
  Fleet,
  FlyOrder,
  Point,
  SpottedFleet,
  SurveyOrder,
  GameState,
  GenerateOrder,
  PlayCardOrder,
  PlayerCards,
  Order,
  LastSeenEquipment,
  OwnerIntel,
  Planet,
  PlanetIntel,
  Player,
  ScanIntel,
  RetreatOrder,
  ScanOrder,
  SendForcesOrder,
  TurnEvent,
} from "../types.js";
import { createRng } from "../utils/prng.js";
import { resolveBattle, type CombatSide } from "./combat.js";
import { advanceFleets, executeDepartures, groupArrivalsByPlanet } from "./movement.js";
import { isContested, validateOrders } from "./orders.js";
import { withLockedPlays } from "./instant.js";
import { applyProduction, resolveScans } from "./production.js";
import { resolvePlanetBattle } from "./siege.js";
import { autoGenerateOrders } from "./autoGenerate.js";
import { resolveCrossingSkirmishes, resolveOpenSpaceEncounters, type Track } from "./space.js";
import {
  addDiscovered,
  distanceToSegment,
  fleetPosition,
  isLaneFlight,
  planetAtPoint,
  planetsNearSegment,
  planetsWithin,
  RANGE_PER_SCAN_STEP,
  settleSupply,
  startFlight,
} from "./deepSpace.js";
import type { Siege } from "../types.js";
import {
  CARD_COLOUR_NAMES,
  cardCategory,
  cardDef,
  clonePlayerCards,
  endOfRoundRefill,
  modeLabel,
  playEffects,
  removeOne,
  renewOffers,
  restockCards,
} from "./cards.js";
import { passiveProducers } from "./network.js";
import { awardCapitalCaptures, capitalsOf, settleRelocations, startRelocations } from "./capital.js";
import {
  FLEET_REF,
  KEYWORDS,
  SEND_REF,
  cardKeywords,
  keywordBattleHooks,
  keywordHandler,
  parseFleetRef,
  vaultedCredits,
  type RoundContext,
} from "./keywords.js";
import { isTradeRow, resolveTradeRow } from "./tradeRow.js";
import { allyBonuses } from "./ally.js";
import type { BattleHooks } from "./combat.js";
import { sectorPreBattle, sectorProductionOrders, settleSectors, type SectorBattleContext } from "./sectorBonus.js";

export { actionBudget, validateOrders } from "./orders.js";
export { resolveBattle } from "./combat.js";
export { advanceFleets, executeDepartures, groupArrivalsByPlanet } from "./movement.js";
export { applyProduction, resolveScans } from "./production.js";

export interface ResolveTurnResult {
  nextState: GameState;
  events: TurnEvent[];
}

/**
 * Resolves one round of the game deterministically in DDR-001 order:
 * 1. Validate orders & action budgets per player.
 * 2. Retreats from contested planets, under fire from all defenders at round start (DDR-003 §6).
 * 3. Deduct departures & launch fleets into transit.
 * 4. Space skirmishes of crossing enemy fleets (crossingFleets "skirmish", DDR-003 §10), then
 *    advance transiting fleets by 1 speed unit.
 * 5. Resolve arrivals & battles, update planet ownership and sieges.
 * 6. Award production forces to current planet owners (voiding GENERATE/SCAN on captured planets).
 *    With productionTiming "beforeBattles" (DDR-003 §8) production runs instead as step 3b, after
 *    departures and before arrivals: it goes to the round-start owner and its units defend.
 * 7. Gather scan intel for the upcoming round.
 * 8. Check victory / elimination conditions.
 *
 * Pure function: does not mutate `state`.
 */
/** Planets per owner (Tax, DDR-010 §10), by player id. */
function ownedPlanetsByPlayer(planets: Readonly<Record<string, Pick<Planet, "ownerId">>>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of Object.values(planets)) if (p.ownerId) counts[p.ownerId] = (counts[p.ownerId] ?? 0) + 1;
  return counts;
}

export function resolveTurn(
  state: GameState,
  ordersByPlayer: Record<string, Order[]>,
  config: GameConfig,
  turnSeed?: number
): ResolveTurnResult {
  const round = state.round;
  const events: TurnEvent[] = [];
  const seed = turnSeed ?? (config.playSeed ?? config.seed) + round * 10007;
  const rng = createRng(seed);

  // Human-readable names for event descriptions (never raw ids, never hidden counts)
  const playerName = (id: string | null | undefined): string =>
    id ? (state.players[id]?.name ?? id) : "Neutral";
  const planetName = (id: string): string => state.planets[id]?.name ?? id;

  // 1. Order validation per player
  const acceptedOrders: Order[] = [];
  const validSendOrders: SendForcesOrder[] = [];
  const validGenerateOrders: GenerateOrder[] = [];
  const validScanOrders: ScanOrder[] = [];
  const validRetreatOrders: RetreatOrder[] = [];
  const validPlayOrders: PlayCardOrder[] = [];
  const validBuyOrders: BuyCardOrder[] = [];
  const validMusterOrders: MusterOrder[] = [];
  const validRelocateOrders: RelocateCapitalOrder[] = [];
  const validSurveyOrders: SurveyOrder[] = [];
  const validFlyOrders: FlyOrder[] = [];
  /** Deep Space (DDR-012): the map's distances, only while the mode is on */
  const space = config.deepSpace === true ? state.space : undefined;
  const cardMode = (config.cardMode ?? "off") === "commandDeck" && state.cards !== undefined;

  // Sort players for deterministic iteration order
  const playerIds = Object.keys(state.players).sort();
  // Own seeded stream for auto GENERATE (DDR-003 §9), so it never shifts the battle dice
  // Not in the Command Deck mode, where GENERATE does not exist (DDR-004 §1)
  const autoRng =
    (config.autoGenerate ?? "off") === "off" || cardMode ? null : createRng(seed + 0x9e3779b9);

  for (const pId of playerIds) {
    // The round's locked plays come from the state (DDR-010 §3); a client cannot send one
    const rawOrders = withLockedPlays(cardMode ? state : {}, pId, ordersByPlayer[pId] || []);
    const validation = validateOrders(state, pId, rawOrders, config);

    for (const rej of validation.rejectedOrders) {
      events.push({
        type: "ORDER_REJECTED",
        round,
        playerId: pId,
        planetId: rej.order.planetId,
        description: `Order ${rej.order.type} rejected: ${rej.reason}`,
      });
    }

    for (const order of validation.acceptedOrders) {
      acceptedOrders.push(order);
      if (order.type === "SEND_FORCES") {
        validSendOrders.push(order as SendForcesOrder);
      } else if (order.type === "GENERATE") {
        validGenerateOrders.push(order as GenerateOrder);
      } else if (order.type === "SCAN") {
        validScanOrders.push(order as ScanOrder);
      } else if (order.type === "RETREAT") {
        validRetreatOrders.push(order as RetreatOrder);
      } else if (order.type === "PLAY_CARD") {
        validPlayOrders.push(order);
      } else if (order.type === "BUY_CARD") {
        validBuyOrders.push(order);
      } else if (order.type === "MUSTER") {
        validMusterOrders.push(order);
      } else if (order.type === "RELOCATE_CAPITAL") {
        validRelocateOrders.push(order);
      } else if (order.type === "SURVEY") {
        validSurveyOrders.push(order);
      } else if (order.type === "FLY") {
        validFlyOrders.push(order);
      }
    }

    // Unused actions become GENERATE orders on eligible planets (DDR-003 §9)
    if (autoRng) {
      validGenerateOrders.push(...autoGenerateOrders(state, pId, validation.acceptedOrders, config, autoRng));
    }
  }

  // Command Deck (DDR-004 §4, §6): played cards leave the hand now and go to the discard pile.
  // Their keywords act through the handlers' timing hooks (keywords.ts): onPlay now, production
  // before the production step, preBattle before each battle, endOfRound after the buys.
  const cardsNext: Record<string, PlayerCards> = {};
  for (const [pId, c] of Object.entries(state.cards ?? {})) cardsNext[pId] = clonePlayerCards(c);
  // Equip cards on planets (DDR-007): the record is copied, the pieces are replaced, never changed
  const cardCtx: RoundContext = {
    round,
    config,
    cards: cardsNext,
    events,
    playerName,
    planetName,
    scratch: {},
    seed,
    equipment: { ...(state.equipment ?? {}) },
    beacons: { ...(state.beacons ?? {}) },
    capitals: capitalsOf(state.players),
    ownedPlanets: ownedPlanetsByPlayer(state.planets),
  };
  // A locked play that is not valid any more (it should not happen) still frees its card
  for (const [pId, pc] of Object.entries(cardsNext)) {
    const accepted = validPlayOrders.filter((v) => v.locked && v.playerId === pId).map((v) => v.cardId);
    for (const o of pc.locked ?? []) if (!removeOne(accepted, o.cardId)) pc.discard.push(o.cardId);
    delete pc.locked;
  }
  /** Each player's resolved plays in order, for the Ally bonuses */
  const playsByPlayer: Record<string, PlayCardOrder[]> = {};
  /** A card target for the log: a planet, a card, or a fleet with its destination (DDR-012 §7) */
  const targetText = (playerId: string, t: string): string => {
    const ref = parseFleetRef(t);
    if (!ref) return state.planets[t] ? planetName(t) : (cardDef(t)?.name ?? t);
    const send = ref.kind === "send" ? validSendOrders.find((o) => o.playerId === playerId && o.tag === ref.id) : undefined;
    const fleet = ref.kind === "fleet" ? state.fleets.find((f) => f.id === ref.id) : undefined;
    const fly = fleet ? validFlyOrders.find((o) => o.fleetId === fleet.id) : undefined;
    const to = send?.toPlanetId ?? fly?.toPlanetId ?? fleet?.to ?? "";
    return `fleet → ${to && state.planets[to] ? planetName(to) : "deep space"}`;
  };
  for (const order of validPlayOrders) {
    const def = cardDef(order.cardId);
    const pc = cardsNext[order.playerId];
    // A locked play's card left the hand when it was played (DDR-010 §3)
    if (!def || !pc || (!order.locked && !removeOne(pc.hand, order.cardId))) continue;
    (playsByPlayer[order.playerId] ??= []).push(order);
    // One effect per play (DDR-009 §1): the primary one or the alternative
    const keywords = cardKeywords(playEffects(def.id, order.mode));
    // Where the card goes (DDR-009 §9): equipment stays on the map (keepsCard), a consumable
    // leaves the game, every other card goes to the discard pile
    const removed = cardCategory(def.id) === "consumable";
    if (!keywords.some((k) => k.handler.keepsCard) && !removed) pc.discard.push(order.cardId);
    const targets = order.targets ?? {};
    const modeName = def.secondary ? ` (${modeLabel(def.id, order.mode ?? "primary")})` : "";
    events.push({
      type: "CARD_PLAYED",
      round,
      playerId: order.playerId,
      ...(order.planetId ? { planetId: order.planetId } : {}),
      description:
        `${playerName(order.playerId)} played ${def.name}${modeName}` +
        Object.entries(targets)
          .map(([k, t]) => `, ${keywordHandler(k)?.label ?? k} ${targetText(order.playerId, t)}`)
          .join("") +
        (removed ? " (the card leaves the game)" : ""),
      data: { cardId: def.id, targets: { ...targets }, mode: order.mode ?? "primary", ...(removed ? { removed: true } : {}) },
    });
    for (const { handler, amount } of keywords) {
      handler.onPlay?.(cardCtx, amount, order, targets[handler.id]);
    }
  }
  // Ally bonuses (DDR-010 §5): a card with `ally` and another card of its colour, through the same hooks
  for (const pId of Object.keys(playsByPlayer).sort()) {
    const plays = playsByPlayer[pId]!;
    const bonuses = allyBonuses(plays);
    for (const b of bonuses) b.handler.onPlay?.(cardCtx, b.amount, plays[b.index]!, b.target);
    for (const colour of [...new Set(bonuses.map((b) => b.colour))]) {
      const mine = bonuses.filter((b) => b.colour === colour);
      const cardIds = [...new Set(mine.map((b) => b.index))].map((i) => plays[i]!.cardId);
      const total: Record<string, number> = {};
      for (const b of mine) total[b.handler.id] = (total[b.handler.id] ?? 0) + b.amount;
      events.push({
        type: "CARD_ALLY",
        round,
        playerId: pId,
        description:
          `${playerName(pId)}'s ${CARD_COLOUR_NAMES[colour]} Ally: ` +
          Object.entries(total)
            .map(([k, n]) => `+${n} ${keywordHandler(k)?.label ?? k}`)
            .join(", ") +
          ` (${cardIds.map((id) => cardDef(id)?.name ?? id).join(", ")})`,
        data: { colour, cardIds, effects: total },
      });
    }
  }
  for (const handler of KEYWORDS) validGenerateOrders.push(...(handler.production?.(cardCtx) ?? []));
  // Muster (DDR-009 §6): its own once-per-planet limit, outside the card-production limit
  for (const order of validMusterOrders) {
    validGenerateOrders.push({
      type: "GENERATE",
      playerId: order.playerId,
      planetId: order.planetId,
      amount: config.musterUnits ?? 1,
      muster: true,
    });
  }
  // Sector bonuses (DDR-006 §7): the sub-sectors held since the end of last round
  validGenerateOrders.push(...sectorProductionOrders(state.sectorBonus, state.subSectors));
  const sectorCtx: SectorBattleContext = { round, events, playerName, scratch: {} };
  /**
   * Before the first exchange of a planet battle: the keywords' preBattle hooks (e.g. Assault), then
   * the sector bonus of the planet's sub-sector (Defence), which may remove `attackers` units
   */
  const applyPreBattle = (planet: Planet, colours: readonly string[], attackers: Record<string, number>): BattleHooks => {
    const attackersBefore = { ...attackers };
    for (const handler of KEYWORDS) handler.preBattle?.(cardCtx, planet, colours, attackersBefore);
    sectorPreBattle(sectorCtx, state.sectorBonus, state.subSectors, planet, attackers);
    // The battle's hooks (DDR-007 §2–§3: equipment takes hits first, defender's edge)
    return keywordBattleHooks(cardCtx, planet, colours);
  };

  /** Planets still under siege after this round's battles (DDR-003 §4) */
  const sieges: Record<string, Siege> = {};
  for (const [pId, siege] of Object.entries(state.sieges ?? {})) {
    sieges[pId] = { landed: { ...siege.landed }, rotation: [...siege.rotation], nextStart: siege.nextStart };
  }

  /** Whether a contested planet's owner loses production, Generate and Scan there (DDR-003 §4) */
  const siegeBlocks = config.siegeBlocksPlanet ?? true;

  // Counter for unique fleet ids: based on round and existing fleets
  const fleetIdCounter = round * 1000 + state.fleets.length + 1;

  /**
   * Passive production and GENERATE (DDR-001 production step), with the DDR-003 blocks: no
   * production while a planet is contested or within its delay after a conquest. Emits the
   * PRODUCTION_BLOCKED and GENERATE events; PRODUCTION_AWARDED comes from emitProductionAwarded.
   */
  const runProduction = (
    planets: Record<string, Planet>,
    lostPlanetIds: Set<string>,
    contestedIds: ReadonlySet<string>
  ): { planets: Record<string, Planet>; gained: Record<string, number> } => {
    const blockedPlanetIds = new Set<string>();
    for (const pId of contestedIds) {
      if (planets[pId]?.ownerId) blockedPlanetIds.add(pId);
    }
    for (const planet of Object.values(planets)) {
      if (planet.productionBlockedUntilRound !== undefined && round <= planet.productionBlockedUntilRound) {
        blockedPlanetIds.add(planet.id);
      }
    }

    // Command Deck (DDR-009 §5): passive production only inside the capital's production network
    const passiveEligible = cardMode
      ? passiveProducers({ planets, routes: state.routes, players: state.players }, cardCtx.beacons, config)
      : null;
    const { updatedPlanets, productionGainedByPlanet } = applyProduction(
      planets,
      validGenerateOrders,
      lostPlanetIds,
      config,
      blockedPlanetIds,
      passiveEligible
    );

    for (const pId of [...blockedPlanetIds].sort()) {
      const p = updatedPlanets[pId]!;
      if (p.ownerId === null) continue;
      const until = p.productionBlockedUntilRound;
      events.push({
        type: "PRODUCTION_BLOCKED",
        round,
        playerId: p.ownerId,
        planetId: pId,
        description:
          until !== undefined && round <= until
            ? `${p.name} produced nothing: recently conquered (production resumes in round ${until + 1})`
            : `${p.name} produced nothing: the planet is contested`,
        data: { until: until ?? null },
      });
    }

    // GENERATE actions: one event per planet with the stacked count, auto GENERATE (DDR-003 §9) as a
    // separate event with data.auto. Void if the planet changed hands.
    // A card's Produce (DDR-004) is its own event per card, with the card's amount.
    const generateCountByPlanet = new Map<
      string,
      {
        playerId: string;
        planetId: string;
        count: number;
        forces: number;
        auto: boolean;
        cardId?: string;
        sector?: string;
        muster?: boolean;
      }
    >();
    for (const order of validGenerateOrders) {
      const auto = order.auto === true;
      const key = `${order.planetId}|${auto ? 1 : 0}|${order.cardId ?? ""}|${order.sectorBonus ?? ""}|${order.muster ? 1 : 0}`;
      const amount = order.amount ?? config.generateBonus;
      const entry = generateCountByPlanet.get(key);
      if (entry) {
        entry.count++;
        entry.forces += amount;
      } else {
        generateCountByPlanet.set(key, {
          playerId: order.playerId,
          planetId: order.planetId,
          count: 1,
          forces: amount,
          auto,
          ...(order.cardId ? { cardId: order.cardId } : {}),
          ...(order.sectorBonus ? { sector: order.sectorBonus } : {}),
          ...(order.muster ? { muster: true } : {}),
        });
      }
    }
    for (const key of [...generateCountByPlanet.keys()].sort()) {
      const { playerId, planetId: pId, count, forces, auto, cardId, sector, muster } = generateCountByPlanet.get(key)!;
      const cardName = cardId ? (cardDef(cardId)?.name ?? cardId) : sector ? `${sector} sector bonus` : muster ? "Muster" : null;
      const name = planetName(pId);
      const isLost = lostPlanetIds.has(pId) || updatedPlanets[pId]?.ownerId !== playerId;
      const isVoid = isLost || blockedPlanetIds.has(pId);
      if (isVoid) {
        events.push({
          type: "GENERATE_VOID",
          round,
          playerId,
          planetId: pId,
          description: `${playerName(playerId)}'s ${cardName ? `${cardName} production` : `${auto ? "auto " : ""}generate`} at ${name} was void: ${isLost ? "the planet was lost" : "the planet is contested"}`,
          data: { count, ...(auto ? { auto } : {}), ...(cardId ? { card: cardId } : {}), ...(sector ? { sector } : {}), ...(muster ? { muster } : {}) },
        });
      } else {
        events.push({
          type: "GENERATE_APPLIED",
          round,
          playerId,
          planetId: pId,
          description: cardName
            ? `${playerName(playerId)}'s ${cardName} produced +${forces} forces at ${name}${count > 1 ? ` (x${count})` : ""}`
            : `${playerName(playerId)} ${auto ? "auto-generated" : "generated"} +${forces} forces at ${name}${count > 1 ? ` (x${count})` : ""}${auto ? " (auto, unused actions)" : ""}`,
          data: {
            count,
            forces,
            ...(auto ? { auto } : {}),
            ...(cardId ? { card: cardId } : {}),
            ...(sector ? { sector } : {}),
            ...(muster ? { muster } : {}),
          },
        });
      }
    }
    return { planets: updatedPlanets, gained: productionGainedByPlanet };
  };

  const emitProductionAwarded = (planets: Record<string, Planet>, gained: Record<string, number>) => {
    for (const [pId, forces] of Object.entries(gained)) {
      if (forces > 0) {
        const p = planets[pId]!;
        events.push({
          type: "PRODUCTION_AWARDED",
          round,
          playerId: p.ownerId!,
          planetId: pId,
          description: `${p.name} produced ${forces} forces`,
          data: { forces },
        });
      }
    }
  };

  // 2. Retreats (DDR-003 §6): first, before departures, so the retreat fire uses every defender on the
  // planet at the start of the round (units sent away this round still shoot). Survivors travel as a fleet.
  const retreatFleets: Fleet[] = [];
  for (const order of validRetreatOrders) {
    const siege = sieges[order.planetId];
    const fleeing = siege?.landed[order.playerId] ?? 0;
    if (!siege || fleeing <= 0) continue;
    const planet = state.planets[order.planetId]!;
    const shots = Math.min(Math.max(0, planet.forces), fleeing);
    let lost = 0;
    for (let i = 0; i < shots; i++) {
      if (rng.next() < (config.retreatHitChance ?? 0.25)) lost++;
    }
    const survivors = fleeing - lost;
    delete siege.landed[order.playerId];
    siege.rotation = siege.rotation.filter((c) => c !== order.playerId);
    if (siege.nextStart >= siege.rotation.length) siege.nextStart = 0;
    if (Object.values(siege.landed).every((n) => n <= 0)) delete sieges[order.planetId];
    const distance = state.routes.find((r) => r.from === order.planetId && r.to === order.toPlanetId)?.distance ?? 1;
    if (survivors > 0) {
      retreatFleets.push({
        id: `fleet-${fleetIdCounter}-r${retreatFleets.length}`,
        ownerId: order.playerId,
        from: order.planetId,
        to: order.toPlanetId,
        forces: survivors,
        remainingDistance: distance,
      });
    }
    const involved = [...new Set([order.playerId, ...(planet.ownerId ? [planet.ownerId] : [])])];
    events.push({
      type: "RETREAT",
      round,
      playerId: order.playerId,
      planetId: order.planetId,
      description:
        `${playerName(order.playerId)} retreated ${fleeing} forces from ${planet.name} to ${planetName(order.toPlanetId)}` +
        (shots > 0 ? `: ${lost} of them lost to retreat fire` : ""),
      data: { forces: fleeing, lost, survivors, to: order.toPlanetId, defenderId: planet.ownerId, visibleTo: involved },
    });
  }

  // 3. Deduct departures and launch fleets
  const { updatedPlanets: planetsAfterDepartures, launchedFleets } = executeDepartures(
    state.planets,
    state.routes,
    validSendOrders,
    fleetIdCounter
  );

  // Deep Space (DDR-012 §4): flights by distance to a planet or a point, with supplies
  if (space) {
    launchedFleets.forEach((fleet, i) => {
      const order = validSendOrders[i]!;
      const fromPos = state.planets[order.planetId]?.position ?? { x: 0.5, y: 0.5 };
      const toPlanet = order.toPlanetId ? state.planets[order.toPlanetId] : undefined;
      const target = toPlanet?.position
        ? { planetId: toPlanet.id, pos: toPlanet.position }
        : { planetId: "", pos: order.toPoint ?? fromPos };
      const lane = isLaneFlight(state, order.playerId, order.planetId, target.planetId);
      launchedFleets[i] = startFlight(fleet, fromPos, target, space, config.supplyRounds ?? 2, lane);
    });
  }
  /**
   * Deep Space replay (owner feedback 2026-12-16): a point as the client drafts it ("@x,y"), where a
   * flight gets to this round, and where an arriving fleet came from on its last leg. A battle
   * must not show the planet a multi-round flight started from: nobody saw that.
   */
  const pointId = (p: Point): string => `@${p.x.toFixed(4)},${p.y.toFixed(4)}`;
  const reachThisRound = (f: Fleet): string | null => {
    if (!space || !f.fromPos || !f.toPos) return null;
    if (f.stranded) return pointId(f.toPos);
    const total = Math.max(1, f.remainingDistance);
    // Ends this round: a point inside a planet's hit radius lands there, so the flight goes to that
    // planet (one animation, the same key as its battle's origin; owner feedback 2026-12-16)
    if (total <= 1) return f.to || planetAtPoint(state.planets, f.toPos, space) || pointId(f.toPos);
    const at = fleetPosition({ ...f, stranded: false, remainingDistance: total - 1 });
    return at ? pointId(at) : null;
  };
  /**
   * Where a fleet starts this round's leg, for the replay (DDR-012 §4.7): its planet or Fly point
   * when it leaves this round, else its position now (never the planet a longer flight started from).
   */
  const legStart = (f: Fleet): string | null => {
    if (!space || !f.fromPos || !f.toPos) return null;
    if (f.stranded) return pointId(f.toPos);
    if (f.remainingDistance >= (f.totalRounds ?? 1)) return f.from || pointId(f.fromPos);
    const at = fleetPosition(f);
    return at ? pointId(at) : null;
  };
  const originKey = (f: Fleet): string => {
    if (!space || !f.fromPos || !f.toPos) return f.from;
    if (f.from && (f.totalRounds ?? 1) <= 1) return f.from;
    const at = fleetPosition({ ...f, stranded: false, remainingDistance: 1 });
    return at ? pointId(at) : f.from;
  };
  for (const fleet of launchedFleets) {
    const toName = fleet.to ? planetName(fleet.to) : "a point in deep space";
    const reach = reachThisRound(fleet);
    events.push({
      type: "FLEET_DEPARTED",
      round,
      playerId: fleet.ownerId,
      planetId: fleet.from,
      description: `${playerName(fleet.ownerId)} dispatched ${fleet.forces} forces from ${planetName(fleet.from)} to ${toName}`,
      data: {
        fleetId: fleet.id,
        forces: fleet.forces,
        to: fleet.to,
        ...(fleet.toPos ? { toPos: fleet.toPos } : {}),
        ...(reach ? { reach } : {}),
      },
    });
  }
  // Keyword hooks on this round's launches (Stealth, DDR-009 §2), before any skirmish
  for (const handler of KEYWORDS) handler.onLaunch?.(cardCtx, launchedFleets);
  // Retreat fleets travel like any fleet, after this round's departures in the fleet list
  launchedFleets.push(...retreatFleets);

  // 3b. Production before the battles (productionTiming beforeBattles, DDR-003 §8): after departures
  // and retreats, before arrivals. It goes to the round-start owner, and the new units defend now.
  const productionBeforeBattles = (config.productionTiming ?? "afterBattles") === "beforeBattles";
  let planetsBeforeBattles = planetsAfterDepartures;
  if (productionBeforeBattles) {
    const stillContested = siegeBlocks ? new Set(Object.keys(sieges)) : new Set<string>();
    const produced = runProduction(planetsAfterDepartures, new Set(), stillContested);
    planetsBeforeBattles = produced.planets;
    emitProductionAwarded(produced.planets, produced.gained);
  }

  // 4. Advance transiting fleets by 1 speed unit
  // Fleets include previously in-transit fleets PLUS newly launched fleets. Deep Space: a stranded
  // fleet with a Fly order starts a new flight from its point; the others wait (DDR-012 §4).
  const strandedFleets: Fleet[] = [];
  let earlierFleets = state.fleets;
  if (space) {
    const flyByFleet = new Map(validFlyOrders.map((o) => [o.fleetId, o]));
    earlierFleets = [];
    for (const f of state.fleets) {
      const fly = flyByFleet.get(f.id);
      if (!f.stranded) earlierFleets.push(f);
      else if (!fly) strandedFleets.push(f);
      else {
        const toPlanet = fly.toPlanetId ? state.planets[fly.toPlanetId] : undefined;
        const target = toPlanet?.position ? { planetId: toPlanet.id, pos: toPlanet.position } : { planetId: "", pos: fly.toPoint! };
        const here = f.toPos ?? { x: 0.5, y: 0.5 };
        const { stranded: _was, onLane: _lane, ...rest } = f;
        const flight = startFlight({ ...rest, from: "" }, here, target, space, config.supplyRounds ?? 2, false, f.supply ?? 0);
        earlierFleets.push(flight);
        const reach = reachThisRound(flight);
        events.push({
          type: "FLEET_DEPARTED",
          round,
          playerId: f.ownerId,
          description: `${playerName(f.ownerId)}'s stranded fleet of ${f.forces} flies on to ${target.planetId ? planetName(target.planetId) : "a point in deep space"}`,
          data: { fleetId: f.id, forces: f.forces, to: target.planetId, toPos: target.pos, fromPoint: pointId(here), ...(reach ? { reach } : {}) },
        });
      }
    }
  }
  let allActiveFleets = [...earlierFleets, ...launchedFleets];
  // Deep Space (DDR-012 §7): cards played on a fleet or on this round's send go with the fleet
  if (space && KEYWORDS.some((h) => h.fleetCarry)) {
    const refsOf = new Map<string, string[]>();
    launchedFleets.forEach((f, i) => {
      const tag = i < validSendOrders.length ? validSendOrders[i]!.tag : undefined;
      refsOf.set(f.id, tag ? [`${SEND_REF}${tag}`] : []);
    });
    const carry = (f: Fleet): Fleet =>
      KEYWORDS.reduce((x, h) => h.fleetCarry?.(cardCtx, x, refsOf.get(f.id) ?? [`${FLEET_REF}${f.id}`]) ?? x, f);
    allActiveFleets = allActiveFleets.map(carry);
    strandedFleets.splice(0, strandedFleets.length, ...strandedFleets.map(carry));
  }

  // 4a. Enemy fleets crossing on one route fight in space first (DDR-003 §10); survivors fly on
  if ((config.crossingFleets ?? "pass") === "skirmish") {
    // Deep Space: only fleets on lanes meet; free flights pass each other (DDR-012 §4)
    const onRoutes = space ? allActiveFleets.filter((f) => f.onLane) : allActiveFleets;
    const offRoutes = space ? allActiveFleets.filter((f) => !f.onLane) : [];
    const spaceResult = resolveCrossingSkirmishes(
      onRoutes,
      state.routes,
      {
        combatModel: config.combatModel ?? "risk",
        dieSides: config.dieSides ?? 6,
        exchangesPerRound: config.exchangesPerRound ?? 0,
        duelMaxRatio: config.duelMaxRatio,
      },
      rng
    );
    allActiveFleets = [...spaceResult.fleets, ...offRoutes];
    for (const sk of spaceResult.skirmishes) {
      const side = (s: typeof sk.a) =>
        `${playerName(s.playerId)} (${s.forces}, ${planetName(s.from)} → ${planetName(s.to)}) lost ${s.losses}`;
      const destroyed = [sk.a, sk.b].filter((s) => s.losses >= s.forces).map((s) => playerName(s.playerId));
      events.push({
        type: "SPACE_SKIRMISH",
        round,
        playerId: sk.a.playerId,
        description:
          `Fleets met in space between ${planetName(sk.a.from)} and ${planetName(sk.a.to)}: ${side(sk.a)}, ${side(sk.b)}` +
          (destroyed.length > 0 ? `. ${destroyed.join(" and ")} destroyed` : ". Both fly on"),
        data: {
          a: { ...sk.a },
          b: { ...sk.b },
          exchanges: sk.exchanges,
          visibleTo: [sk.a.playerId, sk.b.playerId],
        },
      });
    }
    // Deep Space (DDR-012 §4.6): enemy fleets whose tracks come within the contact radius fight in
    // open space too, flying or waiting (two fleets on lanes are left to the lane rule above)
    if (space) {
      const moving = allActiveFleets.map((f) => ({ ...f }));
      const waiting = strandedFleets.map((f) => ({ ...f }));
      const tracks: Track[] = [];
      for (const f of [...moving, ...waiting]) {
        const from = fleetPosition(f);
        if (!from || !f.toPos) continue;
        const to = f.stranded || f.remainingDistance <= 1 ? { ...f.toPos } : fleetPosition({ ...f, remainingDistance: f.remainingDistance - 1 })!;
        tracks.push({ fleet: f, from, to });
      }
      const legs = new Map(tracks.map((tr) => [tr.fleet.id, { from: legStart(tr.fleet) ?? "", to: reachThisRound(tr.fleet) ?? "" }]));
      const encounters = resolveOpenSpaceEncounters(
        tracks,
        (config.contactRadius ?? 0.2) * space.unit,
        {
          combatModel: config.combatModel ?? "risk",
          dieSides: config.dieSides ?? 6,
          exchangesPerRound: config.exchangesPerRound ?? 0,
          duelMaxRatio: config.duelMaxRatio,
        },
        rng
      );
      if (encounters.length > 0) {
        allActiveFleets = moving.filter((f) => f.forces > 0);
        strandedFleets.splice(0, strandedFleets.length, ...waiting.filter((f) => f.forces > 0));
      }
      for (const enc of encounters) {
        const side = (f: Fleet, forces: number, losses: number) => ({ playerId: f.ownerId, ...legs.get(f.id)!, forces, losses, fleetId: f.id });
        const a = side(enc.a, enc.aForces, enc.aLosses);
        const b = side(enc.b, enc.bForces, enc.bLosses);
        const text = (s: typeof a) => `${playerName(s.playerId)} (${s.forces}) lost ${s.losses}`;
        const destroyed = [a, b].filter((s) => s.losses >= s.forces).map((s) => playerName(s.playerId));
        events.push({
          type: "SPACE_SKIRMISH",
          round,
          playerId: a.playerId,
          description:
            `Fleets met in deep space: ${text(a)}, ${text(b)}` + (destroyed.length > 0 ? `. ${destroyed.join(" and ")} destroyed` : ". Both fly on"),
          data: { a, b, exchanges: enc.exchanges, at: pointId(enc.at), visibleTo: [a.playerId, b.playerId] },
        });
      }
    }
  }
  // Deep Space: where each flying fleet starts this round (launch point, or its position at the round start)
  const flightStart = new Map<string, Point>();
  if (space) {
    for (const f of allActiveFleets) {
      const at = fleetPosition(f);
      if (at) flightStart.set(f.id, at);
    }
  }
  const advanced = advanceFleets(allActiveFleets);
  const inTransitFleets = advanced.inTransitFleets;
  let arrivingFleets = advanced.arrivingFleets;
  // Deep Space (DDR-012 §4): a fleet at a point lands on the planet there, or is stranded
  if (space) {
    const landed: Fleet[] = [];
    for (const f of arrivingFleets) {
      if (f.to) {
        landed.push(f);
        continue;
      }
      const hit = f.toPos ? planetAtPoint(state.planets, f.toPos, space) : null;
      if (hit) {
        landed.push({ ...f, to: hit });
        continue;
      }
      strandedFleets.push({ ...f, remainingDistance: 0, stranded: true });
      events.push({
        type: "FLEET_STRANDED",
        round,
        playerId: f.ownerId,
        description: `${playerName(f.ownerId)}'s fleet of ${f.forces} found no planet and waits in deep space`,
        data: { fleetId: f.id, forces: f.forces, toPos: f.toPos },
      });
    }
    arrivingFleets = landed;
  }
  /**
   * Deep Space fleet vision (DDR-012 §3): the segment each fleet flew this round, from its start to
   * its position at the end of the movement (a waiting stranded fleet: just its point).
   */
  const visionPaths: { ownerId: string; from: Point; to: Point }[] = [];
  if (space) {
    for (const f of [...inTransitFleets, ...arrivingFleets, ...strandedFleets]) {
      const to = fleetPosition(f);
      if (to) visionPaths.push({ ownerId: f.ownerId, from: flightStart.get(f.id) ?? to, to });
    }
  }

  // 5. Resolve arrivals & battles on contested planets
  const planetsWorking = { ...planetsBeforeBattles };
  // Deep Space (DDR-012 §7): what a landing fleet carries (Assault) joins the battle there
  if (space) {
    for (const f of arrivingFleets) {
      const planet = planetsWorking[f.to];
      if (!planet) continue;
      for (const h of KEYWORDS) h.fleetLands?.(cardCtx, f, planet, planet.ownerId !== f.ownerId);
    }
  }
  const arrivalsByPlanet = groupArrivalsByPlanet(planetsWorking, arrivingFleets);
  const conqueredPlanetIds = new Set<string>();
  const combatAttackersByPlanet: Record<string, Set<string>> = {};
  /** Planet owners at the start of this round's battles, for planets that changed hands */
  const lostPlanetOwnerById: Record<string, string> = {};

  const contestedPlanetIds = new Set<string>();
  /** Experimental Risk rules (DDR-008 §2); missing fields = the current rules */
  const riskOptions = {
    attackerDice: config.riskAttackerDice,
    defenderDice: config.riskDefenderDice,
    dieSides: config.riskDieSides,
    tieRule: config.riskTieRule,
  };
  const useClassicCombat = (config.combatModel ?? "risk") === "risk" && (config.exchangesPerRound ?? 0) === 0;

  if (useClassicCombat) {
    // Process arrivals deterministically by sorted planetId
    const arrivingPlanetIds = Object.keys(arrivalsByPlanet).sort();

    for (const pId of arrivingPlanetIds) {
      const arrival = arrivalsByPlanet[pId]!;
      const planet = planetsWorking[pId]!;

      // Friendly reinforcements arrive first
      if (arrival.totalFriendlyForces > 0) {
        planet.forces += arrival.totalFriendlyForces;
        events.push({
          type: "REINFORCEMENTS_ARRIVED",
          round,
          playerId: planet.ownerId!,
          planetId: pId,
          description: `${playerName(planet.ownerId)} reinforced ${planet.name} with ${arrival.totalFriendlyForces} forces`,
          data: { forces: arrival.totalFriendlyForces },
        });
      }

      // Hostile attackers by player
      const hostilePlayerIds = Object.keys(arrival.totalHostileForcesByPlayer).sort();
      if (hostilePlayerIds.length === 0) {
        continue;
      }

      if (!combatAttackersByPlanet[pId]) {
        combatAttackersByPlanet[pId] = new Set<string>();
      }
      for (const attackerId of hostilePlayerIds) {
        combatAttackersByPlanet[pId].add(attackerId);
      }

      const ownerBeforeBattles = planet.ownerId;

      // Resolve battles player by player
      // If multiple hostile players arrive simultaneously, they battle the defender in sequence,
      // and if the defender is eliminated, subsequent attackers fight the newly established occupier.
      for (const attackerId of hostilePlayerIds) {
        let attackingForces = arrival.totalHostileForcesByPlayer[attackerId]!;
        if (attackingForces <= 0) continue;
        // Forces per origin planet, so clients can draw where the attack came from
        const origins: Record<string, number> = {};
        for (const fleet of arrival.hostileFleetsByPlayer[attackerId] ?? []) {
          origins[originKey(fleet)] = (origins[originKey(fleet)] ?? 0) + fleet.forces;
        }

        const previousOwnerId = planet.ownerId;
        const attackerUnits = { [attackerId]: attackingForces };
        const hooks = applyPreBattle(planet, [attackerId], attackerUnits);
        attackingForces = attackerUnits[attackerId]!;
        if (attackingForces <= 0) continue;
        const defenderSide: CombatSide = {
          playerId: previousOwnerId,
          forces: planet.forces,
        };
        const attackerSide: CombatSide = {
          playerId: attackerId,
          forces: attackingForces,
        };

        // If planet has 0 defenders (e.g. evacuated or empty), attacker immediately captures it
        if (defenderSide.forces === 0) {
          planet.ownerId = attackerId;
          planet.forces = attackingForces;
          conqueredPlanetIds.add(pId);
          events.push({
            type: "PLANET_CONQUERED",
            round,
            playerId: attackerId,
            planetId: pId,
            description: `${playerName(attackerId)} occupied undefended ${planet.name} (${playerName(previousOwnerId)}) with ${attackingForces} forces`,
            data: { previousOwnerId, forces: attackingForces, origins },
          });
          continue;
        }

        const battle = resolveBattle(attackerSide, defenderSide, rng, hooks, riskOptions);

        // The actor is the attacker. The text omits survivors, which would reveal
        // the defender's remaining forces when the defense holds.
        events.push({
          type: "BATTLE_RESOLVED",
          round,
          playerId: attackerId,
          planetId: pId,
          description:
            `${playerName(attackerId)} attacked ${planet.name} (${playerName(previousOwnerId)}) with ${attackingForces} forces: ` +
            `lost ${battle.attackerLosses}, destroyed ${battle.defenderLosses}. ` +
            (battle.winnerSide === "attacker" ? "Attacker won" : "Defense held"),
          data: {
            attackerId,
            defenderId: defenderSide.playerId,
            attackingForces,
            attackerLosses: battle.attackerLosses,
            defenderLosses: battle.defenderLosses,
            winnerSide: battle.winnerSide,
            origins,
            roundsCount: battle.rounds.length,
          },
        });

        if (battle.winnerSide === "attacker") {
          planet.ownerId = attackerId;
          planet.forces = battle.survivingForces;
          conqueredPlanetIds.add(pId);
          events.push({
            type: "PLANET_CONQUERED",
            round,
            playerId: attackerId,
            planetId: pId,
            description: `${playerName(attackerId)} conquered ${planet.name} from ${playerName(previousOwnerId)}`,
            data: { previousOwnerId, attackerId },
          });
        } else {
          planet.forces = battle.survivingForces;
        }
      }

      if (ownerBeforeBattles !== null && planet.ownerId !== ownerBeforeBattles) {
        lostPlanetOwnerById[pId] = ownerBeforeBattles;
      }
    }
  } else {
    // DDR-003: Duel model and/or sieges, several attackers interleaved
    const battlePlanetIds = [...new Set([...Object.keys(arrivalsByPlanet), ...Object.keys(sieges)])].sort();
    for (const pId of battlePlanetIds) {
      const planet = planetsWorking[pId];
      if (!planet) continue;
      const arrival = arrivalsByPlanet[pId];

      if (arrival && arrival.totalFriendlyForces > 0) {
        planet.forces += arrival.totalFriendlyForces;
        events.push({
          type: "REINFORCEMENTS_ARRIVED",
          round,
          playerId: planet.ownerId!,
          planetId: pId,
          description: `${playerName(planet.ownerId)} reinforced ${planet.name} with ${arrival.totalFriendlyForces} forces`,
          data: { forces: arrival.totalFriendlyForces },
        });
      }

      const siege: Siege = sieges[pId] ?? { landed: {}, rotation: [], nextStart: 0 };
      const originsByColour: Record<string, Record<string, number>> = {};
      for (const [attackerId, fleets] of Object.entries(arrival?.hostileFleetsByPlayer ?? {})) {
        for (const fleet of fleets) {
          siege.landed[attackerId] = (siege.landed[attackerId] ?? 0) + fleet.forces;
          const origins = (originsByColour[attackerId] ??= {});
          origins[originKey(fleet)] = (origins[originKey(fleet)] ?? 0) + fleet.forces;
        }
      }
      const colours = Object.keys(siege.landed).filter((c) => (siege.landed[c] ?? 0) > 0).sort();
      if (colours.length === 0) {
        delete sieges[pId];
        continue;
      }
      const attackers = (combatAttackersByPlanet[pId] ??= new Set<string>());
      for (const c of colours) attackers.add(c);

      const ownerBefore = planet.ownerId;
      const hooks = applyPreBattle(planet, colours, siege.landed);
      if (colours.every((c) => (siege.landed[c] ?? 0) <= 0)) {
        // Every attacker was destroyed before the battle (sector Defence): no siege left
        delete sieges[pId];
        continue;
      }
      const result = resolvePlanetBattle(
        { ownerId: ownerBefore, defenders: planet.forces, siege },
        {
          combatModel: config.combatModel ?? "risk",
          dieSides: config.dieSides ?? 6,
          exchangesPerRound: config.exchangesPerRound ?? 0,
          hooks,
          duel: { maxRatio: config.duelMaxRatio, tieRule: config.duelTieRule },
          risk: riskOptions,
        },
        rng
      );
      planet.ownerId = result.ownerId;
      planet.forces = result.defenders;
      if (result.contested) {
        sieges[pId] = siege;
        contestedPlanetIds.add(pId);
      } else {
        delete sieges[pId];
      }
      if (result.conquerorId !== null || result.neutralized) conqueredPlanetIds.add(pId);
      if (ownerBefore !== null && planet.ownerId !== ownerBefore) {
        lostPlanetOwnerById[pId] = ownerBefore;
      }

      const involved = [...new Set([...(ownerBefore ? [ownerBefore] : []), ...colours])];
      if (result.occupiedUndefended && result.conquerorId) {
        const c = result.conquerorId;
        events.push({
          type: "PLANET_CONQUERED",
          round,
          playerId: c,
          planetId: pId,
          description: `${playerName(c)} occupied undefended ${planet.name} (${playerName(ownerBefore)}) with ${planet.forces} forces`,
          data: { previousOwnerId: ownerBefore, forces: planet.forces, origins: originsByColour[c] ?? {} },
        });
        continue;
      }

      for (const c of colours) {
        const r = result.byColour[c];
        if (!r || !r.fought) continue;
        const outcome =
          result.conquerorId === c
            ? "attacker"
            : result.contested && (siege.landed[c] ?? 0) > 0
            ? "contested"
            : "defender";
        const outcomeText =
          outcome === "attacker" ? "Attacker won" : outcome === "contested" ? "The battle continues" : "Defense held";
        events.push({
          type: "BATTLE_RESOLVED",
          round,
          playerId: c,
          planetId: pId,
          description:
            `${playerName(c)} attacked ${planet.name} (${playerName(ownerBefore)}) with ${r.startForces} forces: ` +
            `lost ${r.losses}, destroyed ${r.defenderKills}. ${outcomeText}` +
            (result.mutualWipe ? " (both sides wiped out, the defender keeps the planet)" : ""),
          data: {
            attackerId: c,
            defenderId: ownerBefore,
            attackingForces: r.startForces,
            attackerLosses: r.losses,
            defenderLosses: r.defenderKills,
            winnerSide: outcome,
            origins: originsByColour[c] ?? {},
            roundsCount: result.exchanges,
            contested: result.contested,
            mutualWipe: result.mutualWipe,
          },
        });
      }

      if (result.neutralized) {
        events.push({
          type: "PLANET_NEUTRALIZED",
          round,
          planetId: pId,
          description: `${planet.name} (${playerName(ownerBefore)}) lost all defenders to several attackers and now belongs to nobody`,
          data: { previousOwnerId: ownerBefore, attackerIds: colours, visibleTo: involved },
        });
      }
      if (result.conquerorId !== null) {
        events.push({
          type: "PLANET_CONQUERED",
          round,
          playerId: result.conquerorId,
          planetId: pId,
          description: `${playerName(result.conquerorId)} conquered ${planet.name} from ${playerName(ownerBefore)}`,
          data: { previousOwnerId: ownerBefore, attackerId: result.conquerorId },
        });
      }
      if (result.contested) {
        const landedText = Object.entries(siege.landed)
          .map(([c, n]) => `${playerName(c)} ${n}`)
          .join(", ");
        events.push({
          type: "SIEGE_CONTINUES",
          round,
          playerId: planet.ownerId ?? undefined,
          planetId: pId,
          description: `The battle for ${planet.name} continues: ${planet.forces} defenders (${playerName(planet.ownerId)}) against landed ${landedText}`,
          data: {
            ownerId: planet.ownerId,
            defenders: planet.forces,
            landed: { ...siege.landed },
            visibleTo: [...new Set([...(planet.ownerId ? [planet.ownerId] : []), ...Object.keys(siege.landed)])],
          },
        });
      }
    }
  }

  // Credits granted from here to the sector bonuses (5a, 6g) are for next round: they survive
  // `creditsExpire` (DDR-010 §10)
  const bankBeforeGrants: Record<string, number> = {};
  for (const [pId, pc] of Object.entries(cardsNext)) bankBeforeGrants[pId] = pc.bank;

  // 5a. Capital capture reward (SPEC §3.11): once per capital owner, Credits exist only with cards
  const capitalRewardsClaimed = cardMode
    ? awardCapitalCaptures(cardCtx.capitals, state.players, lostPlanetOwnerById, planetsWorking, cardsNext, round, events, playerName)
    : new Set<string>();

  // 5b. Production delay after a conquest (DDR-003 §7): no production in rounds r .. r+N
  const productionDelay = config.conquestProductionDelayRounds ?? 0;
  if (productionDelay > 0) {
    for (const pId of conqueredPlanetIds) {
      const planet = planetsWorking[pId];
      if (planet && planet.ownerId !== null) {
        planet.productionBlockedUntilRound = round + productionDelay;
      }
    }
  }

  // 6. Award production forces to current planet owners (post-combat). With beforeBattles it
  // already happened before the battles (step 3b).
  let planetsAfterProduction: Record<string, Planet>;
  let awardedProduction: Record<string, number> = {};
  if (productionBeforeBattles) {
    planetsAfterProduction = planetsWorking;
  } else {
    const produced = runProduction(planetsWorking, conqueredPlanetIds, siegeBlocks ? contestedPlanetIds : new Set());
    planetsAfterProduction = produced.planets;
    awardedProduction = produced.gained;
  }

  // A block that has run out is dropped, so the state stays small
  for (const p of Object.values(planetsAfterProduction)) {
    if (p.productionBlockedUntilRound !== undefined && p.productionBlockedUntilRound <= round) {
      delete p.productionBlockedUntilRound;
    }
  }

  /** Scan route steps from a planet: the setting plus keyword extras (DDR-007 §3, Long-range Scanner) */
  const scanRadiusOf = (planetId: string, playerId: string): number =>
    config.scanRadius + KEYWORDS.reduce((n, h) => n + (h.scanRadius?.(cardCtx, planetId, playerId) ?? 0), 0);
  // SCAN actions: one event per order. Void if the scanning planet was lost this round, or was
  // already under siege at the start of the round (DDR-003 §4). A siege that starts in this round's
  // battles does not void it (owner decision 2026-12-16, Q94): the player could not see it coming.
  const scanBlockedIds = new Set<string>([
    ...conqueredPlanetIds,
    ...(siegeBlocks ? Object.keys(state.sieges ?? {}).filter((id) => isContested(state, id)) : []),
  ]);
  // Deep Space (DDR-012 §3): Scans that need no action (Long-range Scanner), unless already ordered
  const freeScanKeys = new Set<string>();
  if (space) {
    for (const handler of KEYWORDS) {
      for (const order of handler.freeScans?.(cardCtx) ?? []) {
        const key = `${order.playerId}|${order.planetId}`;
        if (freeScanKeys.has(key) || validScanOrders.some((o) => o.playerId === order.playerId && o.planetId === order.planetId)) continue;
        freeScanKeys.add(key);
        validScanOrders.push(order);
      }
    }
  }
  for (const order of validScanOrders) {
    const isFree = freeScanKeys.has(`${order.playerId}|${order.planetId}`);
    const isVoid =
      scanBlockedIds.has(order.planetId) ||
      planetsAfterProduction[order.planetId]?.ownerId !== order.playerId;
    events.push({
      type: isVoid ? "SCAN_VOID" : "SCAN_PERFORMED",
      round,
      playerId: order.playerId,
      planetId: order.planetId,
      description: isVoid
        ? `${playerName(order.playerId)}'s ${isFree ? "Long-range Scanner on" : "scan from"} ${planetName(order.planetId)} was void: the planet was lost or was already under siege`
        : isFree
          ? `${playerName(order.playerId)}'s Long-range Scanner scanned from ${planetName(order.planetId)}`
          : `${playerName(order.playerId)} scanned from ${planetName(order.planetId)} (radius ${scanRadiusOf(order.planetId, order.playerId)})`,
      data: { radius: isVoid ? config.scanRadius : scanRadiusOf(order.planetId, order.playerId), ...(isFree ? { free: true } : {}) },
    });
  }

  emitProductionAwarded(planetsAfterProduction, awardedProduction);

  // 6g. Sector bonuses (DDR-006 §7–§10): holders at the end of this round, next round's assignment
  // and the grants the holders have while planning next round (Credit, card, free scan)
  let sectorBonusNext = state.sectorBonus;
  const sectorScans: Record<string, string[]> = {};
  if (state.sectorBonus && state.subSectors) {
    const settled = settleSectors({
      round,
      bonus: state.sectorBonus,
      subSectors: state.subSectors,
      planets: planetsAfterProduction,
      sieges,
      routes: state.routes,
      config,
      cards: cardsNext,
      events,
      playerName,
    });
    sectorBonusNext = settled.bonus;
    Object.assign(sectorScans, settled.scans);
  }
  const grantedForNextRound: Record<string, number> = {};
  for (const [pId, pc] of Object.entries(cardsNext)) grantedForNextRound[pId] = Math.max(0, pc.bank - (bankBeforeGrants[pId] ?? 0));

  // 7. Gather scan and combat intel for the upcoming round
  const scanDuration = config.scanDuration ?? 2;
  const nextRound = round + 1;
  /** Deep Space: whether a scan (`player|planet`) showed owners, for spotted fleets */
  const scanSeesOwner = new Map<string, boolean>();
  const newScans = space
    ? deepSpaceScans()
    : resolveScans(
        planetsAfterProduction,
        state.routes,
        validScanOrders,
        scanBlockedIds,
        round,
        config,
        (order) => scanRadiusOf(order.planetId, order.playerId)
      );

  /**
   * Deep Space Scans (DDR-012 §3): every planet within `scanRange` units (+RANGE_PER_SCAN_STEP per extra step of
   * equipment), with units; owners only with the Decoder or `scanShowsOwner`.
   */
  function deepSpaceScans(): Record<string, ScanIntel> {
    const out: Record<string, ScanIntel> = {};
    for (const order of validScanOrders) {
      const origin = planetsAfterProduction[order.planetId];
      if (scanBlockedIds.has(order.planetId) || !origin?.position || !space) continue;
      const extra = scanRadiusOf(order.planetId, order.playerId) - config.scanRadius;
      const range = ((config.scanRange ?? 1.5) + RANGE_PER_SCAN_STEP * extra) * space.unit;
      const decoded = KEYWORDS.some((h) => h.scanShowsOwner?.(cardCtx, order.planetId, order.playerId) === true);
      const ownerSeen = config.scanShowsOwner === true || decoded;
      scanSeesOwner.set(`${order.playerId}|${order.planetId}`, ownerSeen);
      const intel = (out[order.playerId] ??= { round, planetForces: {}, planets: {} });
      for (const id of planetsWithin(planetsAfterProduction, origin.position, range)) {
        const p = planetsAfterProduction[id]!;
        const before = intel.planets![id];
        const seen = ownerSeen || (before !== undefined && before.ownerSeen !== false);
        intel.planetForces[id] = p.forces;
        intel.planets![id] = { round, forces: p.forces, ownerId: p.ownerId, source: "scan", ...(seen ? {} : { ownerSeen: false }) };
      }
    }
    return out;
  }

  const updatedScanIntel: Record<string, ScanIntel> = {};
  // Recon and Scout cards (DDR-009 §1) reveal single planets, live like a Scan
  for (const handler of KEYWORDS) {
    for (const [pId, planetIds] of Object.entries(handler.revealed?.(cardCtx) ?? {})) {
      const list = (sectorScans[pId] ??= []);
      for (const id of planetIds) if (!list.includes(id)) list.push(id);
    }
  }
  // Free scans of the sector bonus join this round's scans (live while active, like a Scan order)
  for (const [pId, planetIds] of Object.entries(sectorScans)) {
    const intel = (newScans[pId] ??= { round, planetForces: {}, planets: {} });
    const planetsIntel = (intel.planets ??= {});
    for (const planetId of planetIds) {
      const p = planetsAfterProduction[planetId];
      if (!p) continue;
      intel.planetForces[planetId] = p.forces;
      planetsIntel[planetId] = { round, forces: p.forces, ownerId: p.ownerId, source: "scan" };
    }
  }

  // Deep Space fleet vision (DDR-012 §3): planets near a fleet's path this round are seen like a
  // Scan with owners (units and owner, live like a Scan); it only ever adds to a Scan's intel
  if (space) {
    const range = (config.fleetVision ?? 0.2) * space.unit + space.hitRadius;
    for (const path of visionPaths) {
      const intel = (newScans[path.ownerId] ??= { round, planetForces: {}, planets: {} });
      const planetsIntel = (intel.planets ??= {});
      for (const id of planetsNearSegment(planetsAfterProduction, path.from, path.to, range)) {
        const p = planetsAfterProduction[id]!;
        intel.planetForces[id] = p.forces;
        planetsIntel[id] = { round, forces: p.forces, ownerId: p.ownerId, source: "scan" };
      }
    }
  }

  const allPlayerIds = new Set<string>([
    ...Object.keys(state.players),
    ...Object.keys(state.scanIntel || {}),
    ...Object.keys(newScans),
  ]);

  for (const pId of allPlayerIds) {
    const carriedPlanets: Record<string, PlanetIntel> = {};
    const carriedForces: Record<string, number> = {};
    const lastKnownOwners: Record<string, OwnerIntel> = {};
    const lastKnownEquipment: Record<string, LastSeenEquipment> = { ...(state.scanIntel?.[pId]?.lastKnownEquipment ?? {}) };
    /** Newer intel on a planet replaces its last known owner; a live scan also its last-seen equipment */
    const recordIntel = (planetId: string, intel: PlanetIntel): void => {
      carriedPlanets[planetId] = intel;
      carriedForces[planetId] = intel.forces;
      delete lastKnownOwners[planetId];
      if (intel.source === "scan") delete lastKnownEquipment[planetId];
    };

    // 6a. Last known owners never expire (replaced below by newer knowledge)
    const oldIntel = state.scanIntel?.[pId];
    for (const [planetId, owner] of Object.entries(oldIntel?.lastKnownOwners ?? {})) {
      lastKnownOwners[planetId] = { ...owner };
    }

    // 6b. Carry forward previous intel if not yet expired; expired intel leaves its owner behind
    if (oldIntel) {
      if (oldIntel.planets) {
        for (const [planetId, intel] of Object.entries(oldIntel.planets)) {
          // Intel gathered in round r stays visible while planning rounds r+1 .. r+scanDuration
          if (nextRound - intel.round <= scanDuration) {
            carriedPlanets[planetId] = { ...intel };
            carriedForces[planetId] = intel.forces;
          } else if (intel.source === "scan") {
            // A live scan showed the round-start state while planning this round: that owner was seen last
            // (Deep Space: only if the scan showed owners, DDR-012 §3)
            if (intel.ownerSeen !== false) {
              lastKnownOwners[planetId] = { round, ownerId: state.planets[planetId]?.ownerId ?? null };
            }
            // ...and the equipment it showed is remembered as last seen (DDR-010 §4)
            const seenEq = state.equipment?.[planetId];
            if (seenEq) lastKnownEquipment[planetId] = { ...seenEq, round };
            else delete lastKnownEquipment[planetId];
          } else {
            lastKnownOwners[planetId] = { round: intel.round, ownerId: intel.ownerId };
          }
        }
      } else if (oldIntel.planetForces) {
        const fallbackRound = oldIntel.round ?? round;
        if (nextRound - fallbackRound <= scanDuration) {
          for (const [planetId, f] of Object.entries(oldIntel.planetForces)) {
            carriedForces[planetId] = f;
            carriedPlanets[planetId] = {
              round: fallbackRound,
              forces: f,
              ownerId: planetsAfterProduction[planetId]?.ownerId ?? null,
            };
          }
        }
      }
    }

    // 6c. A planet that is the player's (again) needs no last known owner or equipment
    for (const planetId of Object.keys(lastKnownOwners)) {
      if (planetsAfterProduction[planetId]?.ownerId === pId) {
        delete lastKnownOwners[planetId];
      }
    }
    for (const planetId of Object.keys(lastKnownEquipment)) {
      if (planetsAfterProduction[planetId]?.ownerId === pId) delete lastKnownEquipment[planetId];
    }

    // 6d. A player who lost a planet in combat remembers its new owner, but not its forces
    for (const [planetId, previousOwnerId] of Object.entries(lostPlanetOwnerById)) {
      if (previousOwnerId === pId) {
        delete carriedPlanets[planetId];
        delete carriedForces[planetId];
        delete lastKnownEquipment[planetId];
        lastKnownOwners[planetId] = {
          round,
          ownerId: planetsAfterProduction[planetId]?.ownerId ?? null,
        };
      }
    }

    // 6e. Merge combat intel from this round (attackers observe defended planets, as a snapshot)
    for (const [planetId, attackers] of Object.entries(combatAttackersByPlanet)) {
      if (attackers.has(pId)) {
        const p = planetsAfterProduction[planetId];
        if (p) {
          recordIntel(planetId, { round, forces: p.forces, ownerId: p.ownerId, source: "combat" });
        }
      }
    }

    // 6f. Merge fresh scan intel from this round (live while active, see getPlayerView)
    const freshScan = newScans[pId];
    if (freshScan) {
      if (freshScan.planets) {
        for (const [planetId, intel] of Object.entries(freshScan.planets)) {
          recordIntel(planetId, { ...intel });
        }
      } else if (freshScan.planetForces) {
        for (const [planetId, f] of Object.entries(freshScan.planetForces)) {
          recordIntel(planetId, {
            round,
            forces: f,
            ownerId: planetsAfterProduction[planetId]?.ownerId ?? null,
            source: "scan",
          });
        }
      }
    }

    const hasLastKnownOwners = Object.keys(lastKnownOwners).length > 0;
    const hasLastKnownEquipment = Object.keys(lastKnownEquipment).length > 0;
    if (Object.keys(carriedPlanets).length > 0 || hasLastKnownOwners || hasLastKnownEquipment) {
      updatedScanIntel[pId] = {
        round,
        planetForces: carriedForces,
        planets: carriedPlanets,
        ...(hasLastKnownOwners ? { lastKnownOwners } : {}),
        ...(hasLastKnownEquipment ? { lastKnownEquipment } : {}),
      };
    }
  }

  // 7a. Capital relocations ordered this round are paid before the buys (SPEC §3.11)
  const newRelocations = cardMode
    ? startRelocations(validRelocateOrders, cardsNext, round, events, { player: playerName, planet: planetName })
    : {};

  // 7b. Card buys at the end of the round, after production (DDR-004 §5, §6); keyword endOfRound hooks.
  // The trade row (DDR-010 §7) settles its blind bids instead of the personal market.
  const tradeRowMode = cardMode && isTradeRow(config) && !!state.tradeRow;
  const tradeRowNext = tradeRowMode
    ? resolveTradeRow(
        {
          round,
          players: Object.keys(state.players).sort(),
          cards: cardsNext,
          events,
          playerName,
          planetCount: (pId) => Object.values(planetsAfterProduction).filter((p) => p.ownerId === pId).length,
        },
        state.tradeRow!,
        validBuyOrders,
        config.marketDeck,
        config.tradeRowSize ?? 5
      )
    : state.tradeRow;
  for (const order of tradeRowMode ? [] : validBuyOrders) {
    const def = cardDef(order.cardId);
    const pc = cardsNext[order.playerId];
    if (!def || !pc || pc.bank < def.cost || !removeOne(pc.offers, order.cardId)) continue;
    pc.bank -= def.cost;
    pc.discard.push(def.id);
    // A consumable can be bought again and again (DDR-009 §10): its market copy goes back
    if (cardCategory(def.id) === "consumable") pc.market.push(def.id);
    events.push({
      type: "CARD_BOUGHT",
      round,
      playerId: order.playerId,
      description: `${playerName(order.playerId)} bought ${def.name} for ${def.cost}`,
      data: { cardId: def.id, cost: def.cost },
    });
  }
  const bankBeforeEndOfRound: Record<string, number> = {};
  for (const [pId, pc] of Object.entries(cardsNext)) bankBeforeEndOfRound[pId] = pc.bank;
  for (const handler of KEYWORDS) handler.endOfRound?.(cardCtx, planetsAfterProduction);
  // 7b'. Credits expire (DDR-010 §10): only the Credits granted for next round (capital reward,
  // sector bonus, equipment income) are kept, plus what this round's Vaults protect
  if (cardMode && config.creditsExpire === true) {
    for (const [pId, pc] of Object.entries(cardsNext)) {
      const granted = (grantedForNextRound[pId] ?? 0) + Math.max(0, pc.bank - (bankBeforeEndOfRound[pId] ?? 0));
      pc.bank = Math.min(pc.bank, granted + vaultedCredits(cardCtx, pId));
    }
  }

  // 7c. King of the Hill (DDR-005 §2): the owner of an uncontested Hill scores 1 point
  let hillNext = state.hill ? { planetId: state.hill.planetId, points: { ...state.hill.points } } : undefined;
  if (hillNext) {
    const hillPlanet = planetsAfterProduction[hillNext.planetId];
    const owner = hillPlanet?.ownerId ?? null;
    if (hillPlanet && owner && !sieges[hillNext.planetId]) {
      hillNext.points[owner] = (hillNext.points[owner] ?? 0) + 1;
      events.push({
        type: "HILL_POINT",
        round,
        playerId: owner,
        planetId: hillNext.planetId,
        description: `${playerName(owner)} holds ${hillPlanet.name}: ${hillNext.points[owner]} points`,
        data: { ownerId: owner, points: hillNext.points[owner] },
      });
    }
  }
  const hillToWin = config.hillPointsToWin ?? 10;

  // Deep Space (DDR-012 §4): supplies of the fleets in open space (flying or stranded) at the end of
  // the round; events and the next state's fleets follow below, elimination counts the survivors
  const settledFleets = space
    ? [...inTransitFleets, ...strandedFleets].map((f) => ({ before: f, ...settleSupply(f, config) }))
    : [];
  /** Fleets that are still in space after this round (Deep Space: stranded ones too, DDR-012 §4.4) */
  const fleetsInSpace: Fleet[] = space
    ? settledFleets.flatMap((x) => (x.fleet ? [x.fleet] : []))
    : inTransitFleets;

  // 8. Update player elimination and victory conditions
  const updatedPlayers: Record<string, Player> = {};
  for (const [pId, p] of Object.entries(state.players)) {
    // Check if player owns any planets or has fleets in space (flying or stranded)
    const ownedPlanets = Object.values(planetsAfterProduction).filter((pl) => pl.ownerId === pId);
    const ownedFleets = fleetsInSpace.filter((fl) => fl.ownerId === pId);
    const hasLandedForces = Object.values(sieges).some((sg) => (sg.landed[pId] ?? 0) > 0);
    const isAlive = ownedPlanets.length > 0 || ownedFleets.length > 0 || hasLandedForces;

    updatedPlayers[pId] = {
      ...p,
      isAlive,
    };

    if (p.isAlive && !isAlive) {
      events.push({
        type: "PLAYER_ELIMINATED",
        round,
        playerId: pId,
        description: `${p.name} has been eliminated`,
      });
    }
  }

  // 8a. Capitals (SPEC §3.11): spent capture rewards, new relocations, then every pending relocation
  // is checked: cancelled if its destination is lost, done after its two full rounds
  for (const pId of capitalRewardsClaimed) updatedPlayers[pId] = { ...updatedPlayers[pId]!, capitalRewardClaimed: true };
  for (const [pId, relocation] of Object.entries(newRelocations)) {
    if (updatedPlayers[pId]) updatedPlayers[pId] = { ...updatedPlayers[pId]!, capitalRelocation: relocation };
  }
  settleRelocations(updatedPlayers, planetsAfterProduction, cardCtx.beacons, round, events, playerName);

  // Check victory
  const activePlayers = Object.values(updatedPlayers).filter((p) => p.isAlive);
  let isGameOver = false;
  let winnerId: string | null = null;

  // Condition 1: Elimination victory (1 player remaining, or 0 in rare double elimination)
  if (activePlayers.length <= 1) {
    isGameOver = true;
    winnerId = activePlayers.length === 1 ? activePlayers[0]!.id : null;
    events.push({
      type: "GAME_OVER",
      round,
      description: winnerId
        ? `Game over: ${playerName(winnerId)} won by elimination`
        : "Game over: All players eliminated (draw)",
      data: { reason: "elimination", winnerId },
    });
  } else if (
    hillNext &&
    Object.entries(hillNext.points).some(([pId, pts]) => pts >= hillToWin && updatedPlayers[pId]?.isAlive)
  ) {
    // Condition 1b: King of the Hill (DDR-005 §2); only the Hill owner scores, so one player reaches it
    const [hillWinner] = Object.entries(hillNext.points)
      .filter(([pId, pts]) => pts >= hillToWin && updatedPlayers[pId]?.isAlive)
      .sort((a, b) => b[1] - a[1]);
    isGameOver = true;
    winnerId = hillWinner![0];
    events.push({
      type: "GAME_OVER",
      round,
      description: `Game over: ${playerName(winnerId)} won by holding the Hill (${hillWinner![1]} points)`,
      data: { reason: "hill", winnerId },
    });
  } else if (round >= config.maxRounds) {
    // Condition 2: Round limit victory
    isGameOver = true;

    // Rank players by:
    // 1. Planet count (descending)
    // 2. Total forces on planets + fleets (descending)
    interface PlayerScore {
      id: string;
      planetCount: number;
      totalForces: number;
      /** King of the Hill points (DDR-005 §2), ranked first in that mode */
      hillPoints: number;
    }

    const scores: PlayerScore[] = activePlayers.map((p) => {
      const pPlanets = Object.values(planetsAfterProduction).filter((pl) => pl.ownerId === p.id);
      const planetForces = pPlanets.reduce((sum, pl) => sum + pl.forces, 0);
      const fleetForces = fleetsInSpace
        .filter((fl) => fl.ownerId === p.id)
        .reduce((sum, fl) => sum + fl.forces, 0);
      const landedForces = Object.values(sieges).reduce((sum, sg) => sum + (sg.landed[p.id] ?? 0), 0);

      return {
        id: p.id,
        planetCount: pPlanets.length,
        totalForces: planetForces + fleetForces + landedForces,
        hillPoints: hillNext?.points[p.id] ?? 0,
      };
    });

    scores.sort((a, b) => {
      if (b.hillPoints !== a.hillPoints) {
        return b.hillPoints - a.hillPoints;
      }
      if (b.planetCount !== a.planetCount) {
        return b.planetCount - a.planetCount;
      }
      return b.totalForces - a.totalForces;
    });

    const top = scores[0]!;
    const second = scores[1]!;

    if (
      top.hillPoints > second.hillPoints ||
      top.planetCount > second.planetCount ||
      top.totalForces > second.totalForces
    ) {
      winnerId = top.id;
    } else {
      // Tied on both planets and total forces => draw
      winnerId = null;
    }

    events.push({
      type: "GAME_OVER",
      round,
      description: winnerId
        ? `Game over: ${playerName(winnerId)} won by round limit`
        : "Game over: Draw by round limit tiebreak",
      data: { reason: "round_limit", winnerId, scores },
    });
  }

  // 9. Refill hands and new market offers for the next round (DDR-004 §3, §5), own rng stream so the
  // cards never shift the battle dice
  if (cardMode) {
    // Discard the whole hand, then draw a fresh one (DDR-010 §1)
    const cardRng = createRng(seed + 0x7f4a7c15);
    for (const pId of Object.keys(cardsNext).sort()) {
      const pc = cardsNext[pId]!;
      if (!updatedPlayers[pId]?.isAlive) continue;
      endOfRoundRefill(pc, config.baseHandSize ?? 5, cardRng);
      delete pc.rerolls;
      if (!tradeRowMode) renewOffers(pc, cardRng, config.marketOffers, restockCards(config.marketDeck));
    }
  }

  // Deep Space (DDR-012 §3, §4): supplies of the fleets in open space, then what everyone has found
  let fleetsNext: Fleet[] = inTransitFleets;
  let discoveredNext = state.discovered;
  let spottedNext: Record<string, SpottedFleet[]> | undefined;
  if (space) {
    fleetsNext = fleetsInSpace;
    for (const { before: f, fleet, lost } of settledFleets) {
      if (lost > 0) {
        events.push({
          type: fleet ? "FLEET_ATTRITION" : "FLEET_LOST_IN_SPACE",
          round,
          playerId: f.ownerId,
          description: fleet
            ? `${playerName(f.ownerId)}'s fleet ran out of supplies and lost ${lost} of ${f.forces} units in deep space`
            : `${playerName(f.ownerId)}'s fleet of ${f.forces} ran out of supplies and was lost in deep space`,
          data: { fleetId: f.id, lost, left: f.forces - lost },
        });
      }
    }
    const next: Record<string, string[]> = {};
    for (const [pId, ids] of Object.entries(state.discovered ?? {})) next[pId] = [...ids];
    for (const p of Object.values(planetsAfterProduction)) if (p.ownerId) addDiscovered(next, p.ownerId, [p.id]);
    for (const order of validSurveyOrders) {
      const origin = planetsAfterProduction[order.planetId];
      if (scanBlockedIds.has(order.planetId) || !origin?.position) {
        events.push({
          type: "SURVEY_VOID",
          round,
          playerId: order.playerId,
          planetId: order.planetId,
          description: `${playerName(order.playerId)}'s survey from ${planetName(order.planetId)} was void: the planet was lost or besieged`,
        });
        continue;
      }
      const extra = scanRadiusOf(order.planetId, order.playerId) - config.scanRadius;
      const found = planetsWithin(planetsAfterProduction, origin.position, ((config.surveyRange ?? 2) + RANGE_PER_SCAN_STEP * extra) * space.unit);
      const newOnes = found.filter((id) => !(next[order.playerId] ?? []).includes(id));
      addDiscovered(next, order.playerId, found);
      events.push({
        type: "SURVEY",
        round,
        playerId: order.playerId,
        planetId: order.planetId,
        description: `${playerName(order.playerId)} surveyed from ${planetName(order.planetId)}: ${newOnes.length} new planet${newOnes.length === 1 ? "" : "s"} found`,
        data: { found: newOnes.length },
      });
    }
    // Scans, sector scans and fleet vision (all in newScans) find the planets they see
    for (const [pId, intel] of Object.entries(newScans)) addDiscovered(next, pId, Object.keys(intel.planets ?? intel.planetForces));
    for (const f of arrivingFleets) if (f.to) addDiscovered(next, f.ownerId, [f.to]);
    discoveredNext = next;

    // Enemy fleets in open space within a Scan, a Survey or own fleet vision (DDR-012 §3)
    const spotted: Record<string, Map<string, SpottedFleet>> = {};
    /** Spots enemy fleets within `range` of the segment a–b (a point when a equals b) */
    const spot = (viewer: string, a: Point, b: Point, range: number, units: boolean, owner: boolean) => {
      for (const f of fleetsNext) {
        if (f.ownerId === viewer) continue;
        const at = fleetPosition(f);
        if (!at || distanceToSegment(at, a, b) > range + 1e-9) continue;
        const seen = (spotted[viewer] ??= new Map());
        const before = seen.get(f.id);
        seen.set(f.id, {
          id: f.id,
          ownerId: owner || before?.ownerId ? f.ownerId : null,
          at,
          forces: units || (before && before.forces !== null) ? f.forces : null,
          stranded: f.stranded === true,
        });
      }
    };
    for (const order of validScanOrders) {
      const origin = planetsAfterProduction[order.planetId];
      if (scanBlockedIds.has(order.planetId) || !origin?.position) continue;
      const extra = scanRadiusOf(order.planetId, order.playerId) - config.scanRadius;
      const owner = scanSeesOwner.get(`${order.playerId}|${order.planetId}`) === true;
      spot(order.playerId, origin.position, origin.position, ((config.scanRange ?? 1.5) + RANGE_PER_SCAN_STEP * extra) * space.unit, true, owner);
    }
    for (const order of validSurveyOrders) {
      const origin = planetsAfterProduction[order.planetId];
      if (scanBlockedIds.has(order.planetId) || !origin?.position) continue;
      const extra = scanRadiusOf(order.planetId, order.playerId) - config.scanRadius;
      spot(order.playerId, origin.position, origin.position, ((config.surveyRange ?? 2) + RANGE_PER_SCAN_STEP * extra) * space.unit, false, false);
    }
    // Own fleets see enemy fleets near their path this round with units and owner
    for (const path of visionPaths) spot(path.ownerId, path.from, path.to, (config.fleetVision ?? 0.2) * space.unit, true, true);
    spottedNext = {};
    for (const [viewer, seen] of Object.entries(spotted)) {
      spottedNext[viewer] = [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
    }
  }

  const nextState: GameState = {
    round: nextRound,
    turn: nextRound,
    planets: planetsAfterProduction,
    routes: state.routes,
    players: updatedPlayers,
    fleets: fleetsNext,
    scanIntel: updatedScanIntel,
    isGameOver,
    winnerId,
    ...(Object.keys(sieges).length > 0 ? { sieges } : {}),
    ...(state.cards ? { cards: cardsNext } : {}),
    ...(tradeRowNext ? { tradeRow: tradeRowNext } : {}),
    ...(Object.keys(cardCtx.equipment).length > 0 ? { equipment: cardCtx.equipment } : {}),
    ...(Object.keys(cardCtx.beacons).length > 0 ? { beacons: cardCtx.beacons } : {}),
    ...(hillNext ? { hill: hillNext } : {}),
    ...(state.subSectors ? { subSectors: state.subSectors } : {}),
    ...(sectorBonusNext ? { sectorBonus: sectorBonusNext } : {}),
    ...(state.space ? { space: state.space } : {}),
    ...(discoveredNext ? { discovered: discoveredNext } : {}),
    ...(spottedNext ? { spottedFleets: spottedNext } : {}),
  };

  return { nextState, events };
}
