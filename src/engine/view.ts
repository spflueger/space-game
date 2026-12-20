import type { Beacon, Equipment, Fleet, GameState, LastSeenEquipment, PlayCardOrder, Player, PlayerCards, Point, Route, SpottedFleet } from "../types.js";
import type { GameConfig } from "../config.js";
import { actionBudget as computeActionBudget } from "./orders.js";
import { cardDef } from "./cards.js";
import { DEFAULT_MAX_FLIGHT_ROUNDS, fleetPosition, knownPlanets, visibleRoutes } from "./deepSpace.js";
import { rerollInfo, type RerollInfo } from "./market.js";
import { playerNetwork } from "./network.js";
import { capitalOf } from "./capital.js";
import { isTradeRow, tradeRowConsumables } from "./tradeRow.js";

/**
 * The shared trade row as every player sees it (DDR-010 §7): the face-up cards and the deck size,
 * never the deck order. Bids are blind: no view carries another player's bids.
 */
export interface TradeRowView {
  /** Face-up cards, oldest first; a buy names a card's index as its slot */
  row: string[];
  /** Cards left in the shared trade deck */
  deckCount: number;
  /** Consumables always available next to the row at their printed price */
  consumables: string[];
}

/** A player's own cards as the client sees them (DDR-004 §7): never another player's. */
export interface CardsView {
  hand: string[];
  drawCount: number;
  discardCount: number;
  bank: number;
  offers: string[];
  /** Cards left in the own market deck besides the offers (DDR-004 §5) */
  marketCount: number;
  /** Cards the next refill draws (DDR-010 §1) */
  handSize: number;
  /** Extra cards at the next refill (Draw effect) */
  extraDraw: number;
  /** This round's plays resolved at once (Draw plays, DDR-010 §3): locked, cannot be undone */
  locked?: PlayCardOrder[];
  /** The own draw pile sorted by card name, never in draw order (the order stays secret) */
  drawSorted: string[];
  /** The own discard pile sorted by card name */
  discardSorted: string[];
  /** The own market deck besides the offers, sorted by card name (its order stays secret) */
  marketSorted: string[];
  /** The own equip cards lying on planets (DDR-007 §1), by planet id; out of hand, draw and discard */
  equipped?: EquipmentView[];
  /** Planets the player owns at the start of the round, for Tax (DDR-010 §10) */
  ownedPlanets?: number;
  /** The own active Production Beacon (DDR-009 §7) */
  beacon?: Beacon;
  /** Market reroll prices this round (DDR-009 §10) */
  reroll?: RerollInfo;
}

/** Command Deck settings a CardsView carries. */
type CardsViewConfig = Partial<
  Pick<
    GameConfig,
    | "baseHandSize"
    | "freeRerollRounds"
    | "rerollCosts"
    | "creditsExpire"
  >
>;

/** An equip card on a planet as a view shows it (DDR-007 §5). */
export interface EquipmentView {
  planetId: string;
  cardId: string;
  ownerId: string;
  lives: number;
  /** Missing: it stays until it is destroyed (DDR-010 §4) */
  roundsLeft?: number;
  /** Set when the view shows what a scan last saw, not the planet now: the round of that scan */
  lastSeenRound?: number;
}

/** One equip card as a view shows it; `lastSeenRound` marks a remembered sighting. */
function equipmentView(planetId: string, eq: Equipment | LastSeenEquipment, lastSeenRound?: number): EquipmentView {
  return {
    planetId,
    cardId: eq.cardId,
    ownerId: eq.ownerId,
    lives: eq.lives,
    ...(eq.roundsLeft !== undefined ? { roundsLeft: eq.roundsLeft } : {}),
    ...(lastSeenRound !== undefined ? { lastSeenRound } : {}),
  };
}

/** The equipment of the state as views, optionally of one player only, by planet id. */
export function equipmentViews(state: Pick<GameState, "equipment">, ownerId?: string): EquipmentView[] {
  return Object.entries(state.equipment ?? {})
    .filter(([, eq]) => ownerId === undefined || eq.ownerId === ownerId)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([planetId, eq]) => equipmentView(planetId, eq));
}

/** Card ids sorted by card name, then id: hides the order of a pile. */
export function sortedByName(ids: readonly string[]): string[] {
  const name = (id: string) => cardDef(id)?.name ?? id;
  return [...ids].sort((a, b) => name(a).localeCompare(name(b)) || (a < b ? -1 : a > b ? 1 : 0));
}

/** A PlayerCards record as a CardsView (also used by the DEV views). */
export function toCardsView(
  cards: PlayerCards,
  size: number,
  equipped: EquipmentView[] = [],
  extra: Pick<CardsView, "beacon" | "reroll" | "ownedPlanets"> = {}
): CardsView {
  return {
    ...extra,
    equipped,
    drawSorted: sortedByName(cards.draw),
    discardSorted: sortedByName(cards.discard),
    marketSorted: sortedByName(cards.market ?? []),
    hand: [...cards.hand],
    drawCount: cards.draw.length,
    discardCount: cards.discard.length,
    bank: cards.bank,
    offers: [...cards.offers],
    marketCount: cards.market?.length ?? 0,
    handSize: size,
    extraDraw: cards.extraDraw,
    ...(cards.locked && cards.locked.length > 0 ? { locked: cards.locked.map((o) => ({ ...o, targets: { ...(o.targets ?? {}) } })) } : {}),
  };
}

export interface PlanetView {
  id: string;
  name: string;
  ownerId: string | null;
  /** Exact forces count if visible (owned by player or revealed by recent scan), otherwise null */
  forces: number | null;
  productionRate: number;
  sector?: number;
  position?: { x: number; y: number };
  /** Warp planet (public map structure): its Warp routes are usable while the viewer controls it */
  warp?: true;
  /** Own planets only: true while the planet cannot produce or GENERATE (DDR-003 §7) */
  productionBlocked?: boolean;
  /** True while the planet is under siege, shown only to the players involved (DDR-003 §4) */
  contested?: boolean;
  /** Landed attacker units per player on a contested planet, shown only to the players involved */
  landed?: Record<string, number>;
  /**
   * The equip card on the planet (DDR-007 §5) where the viewer sees the forces live: own planet,
   * active scan, own landed units. Else what an expired scan last saw (`lastSeenRound`, DDR-010 §4).
   * Never from a combat-intel snapshot.
   */
  equipment?: EquipmentView;
  /** Deep Space (DDR-012 §3): a found planet whose owner the viewer has not seen (shown as "?") */
  ownerUnknown?: boolean;
  /** Galaxy of a `clusters` map (DDR-014 §1), public map structure */
  galaxy?: number;
}

/** What the client needs to draw and plan Deep Space flights (DDR-012). */
export interface DeepSpaceView {
  /** One distance unit, the hit radius and the map radius, in normalized coordinates */
  unit: number;
  hitRadius: number;
  mapRadius: number;
  supplyRounds: number;
  fleetVision: number;
  surveyRange: number;
  scanRange: number;
  strandedOrderCostsAction: boolean;
  /** Display help (owner Q24): hit circles while dragging, vision band of a clicked fleet */
  rangeHints: boolean;
  /** Display only: the 1-unit ruler at the map's bottom left */
  showRuler: boolean;
  /** Most rounds one Send or Fly order may fly (owner Q30); 0 = no limit */
  maxFlightRounds: number;
}

export interface PlayerView {
  round: number;
  playerId: string;
  planets: Record<string, PlanetView>;
  routes: Route[];
  players: Record<string, Player>;
  /** Only this player's fleets in transit are included */
  fleets: Fleet[];
  isGameOver: boolean;
  winnerId: string | null;
  /** Action budget available to the player this round */
  actionBudget: number;
  /** GENERATE orders allowed per planet per round (0 = unlimited, DDR-003 §7) */
  maxGeneratePerPlanet?: number;
  /** Whether a RETREAT order uses an action (DDR-003 §6) */
  retreatCostsAction?: boolean;
  /** Where unused actions go at resolve time (DDR-003 §9); "off" = they are lost */
  autoGenerate?: GameConfig["autoGenerate"];
  /** Whether a contested planet's owner gets no production, Generate or Scan there (DDR-003 §4) */
  siegeBlocksPlanet?: boolean;
  /** Command Deck mode on (DDR-004); GENERATE does not exist then */
  cardMode?: GameConfig["cardMode"];
  /** The viewer's own cards in the Command Deck mode. Never another player's (DDR-004 §7). */
  cards?: CardsView;
  /** The shared trade row of `marketMode: tradeRow` (DDR-010 §7), public */
  tradeRow?: TradeRowView;
  /** DEV views only (godView, revealAll): every player's cards */
  allCards?: Record<string, CardsView>;
  /** King of the Hill (DDR-005 §2), public */
  hill?: { planetId: string; points: Record<string, number>; pointsToWin: number };
  /** Command Deck: production cards per planet per round (DDR-009 §4, 0 = unlimited) */
  cardProductionPerPlanet?: number;
  /** Command Deck: Credits left after the buys are lost at the round's end (DDR-010 §10); only when on */
  creditsExpire?: boolean;
  /** Command Deck: units of one Muster action (DDR-009 §6) */
  musterUnits?: number;
  /**
   * Command Deck: the viewer's own production network this round (DDR-009 §5): the capital's
   * planets and the Beacon's extra planets. Absent when every own planet produces.
   */
  network?: { base: string[]; beacon: string[] };
  /** Victory condition (DDR-005 §1) */
  victoryCondition?: GameConfig["victoryCondition"];
  /** Named sub-sectors of the map (DDR-006), public */
  subSectors?: Array<{ id: string; name: string; letter?: string; tier?: 1 | 2 | 3; planetIds: string[] }>;
  /** Sector bonuses (DDR-006 §10), public */
  sectorBonus?: SectorBonusView;
  /** Deep Space mode (DDR-012): only found planets and own lanes are in `planets` and `routes` */
  deepSpace?: DeepSpaceView;
  /**
   * Deep Space: enemy fleets seen in open space at the end of the last round (DDR-012 §3). The DEV
   * and spectator views (`revealView`) list every other player's fleet instead, with its target.
   */
  spottedFleets?: SpottedFleetView[];
}

/** A spotted enemy fleet; only the DEV and spectator views carry its target. */
export interface SpottedFleetView extends SpottedFleet {
  /** Where the fleet flies: its end point and, when it flies to a planet, that planet's id */
  target?: { at: Point; planetId: string | null };
}

/** The public part of the sector bonuses (DDR-006 §10). */
export interface SectorBonusView {
  rotation: GameConfig["sectorBonusRotation"];
  /** Rounds between two changes (not with "constant") */
  everyRounds?: number;
  /** Bonus id per sub-sector id this round */
  current: Record<string, string>;
  /** Only with "announce", in the round before the change: the next assignment */
  next?: Record<string, string>;
  /** First round of the next assignment, if it ever changes */
  nextChangeRound?: number;
  /** Player per held sub-sector id */
  holders: Record<string, string>;
}

/**
 * The sector bonuses as every player sees them. The next assignment of the "surprise" rotation is
 * never part of it; with "announce" it is shown in the round before it starts.
 */
export function sectorBonusView(
  state: Pick<GameState, "round" | "sectorBonus">,
  config?: Partial<Pick<GameConfig, "sectorBonusRotation" | "sectorBonusEveryRounds">>
): SectorBonusView | undefined {
  const b = state.sectorBonus;
  if (!b) return undefined;
  const rotation = config?.sectorBonusRotation ?? "announce";
  const view: SectorBonusView = { rotation, current: { ...b.current }, holders: { ...b.holders } };
  if (b.nextChangeRound !== undefined) {
    view.everyRounds = config?.sectorBonusEveryRounds ?? 2;
    view.nextChangeRound = b.nextChangeRound;
    if (rotation === "announce" && b.next && state.round === b.nextChangeRound - 1) view.next = { ...b.next };
  }
  return view;
}

/**
 * Derives a fog-of-war filtered view for a specific player (SPEC §3.4).
 *
 * Rules:
 * - Topology (planets, positions, routes) is fully visible to all players.
 * - Forces on a planet are visible ONLY IF:
 *     1. The planet is owned by playerId, OR
 *     2. playerId has active scan or combat intel on it (from state.scanIntel[playerId]).
 *        An active scan is live (current forces and owner); combat intel is a snapshot.
 * - Ownership is visible for own planets and planets with active intel. Other planets show their
 *   owner only when `fogHidesOwnership` is off; under fog they show the last known owner, if any
 *   (forces stay hidden), otherwise none.
 * - Fleets in transit are visible ONLY to their owner.
 * - Pure function: returns a new object without mutating `state`.
 */
export function getPlayerView(
  state: GameState,
  playerId: string,
  config?: Partial<
    Pick<
      GameConfig,
      | "fogHidesOwnership"
      | "actionsPerPlanet"
      | "maxGeneratePerPlanet"
      | "retreatCostsAction"
      | "autoGenerate"
      | "siegeBlocksPlanet"
      | "cardMode"
      | "baseHandSize"
      | "actionBudgetMode"
      | "fixedActions"
      | "baseActions"
      | "planetsPerAction"
      | "hillPointsToWin"
      | "victoryCondition"
      | "sectorBonusRotation"
      | "sectorBonusEveryRounds"
      | "freeRerollRounds"
      | "rerollCosts"
      | "cardProductionPerPlanet"
      | "musterUnits"
      | "marketMode"
      | "creditsExpire"
      | "marketDeck"
      | "capitalProductionRadius"
      | "beaconCapitalRadius"
      | "beaconOutpostRadius"
      | "beaconMaxExtraPlanets"
      | "deepSpace"
      | "supplyRounds"
      | "fleetVision"
      | "surveyRange"
      | "scanRange"
      | "strandedOrderCostsAction"
      | "rangeHints"
      | "showRuler"
      | "maxFlightRounds"
    >
  >,
  /** `revealMap`: DEV and spectator views see every planet and route of a Deep Space map */
  options: { revealMap?: boolean } = {}
): PlayerView {
  /** Deep Space (DDR-012 §3): unknown planets and other lanes stay hidden, owners until seen */
  const deep = config?.deepSpace === true && state.space !== undefined;
  const hideMap = deep && options.revealMap !== true;
  const known = deep ? knownPlanets(state, playerId) : null;
  const fogHidesOwnership = deep ? true : (config?.fogHidesOwnership ?? false);
  const playerIntel = state.scanIntel[playerId];
  const intelForces = playerIntel?.planetForces || {};
  const intelPlanets = playerIntel?.planets || {};
  const lastKnownOwners = playerIntel?.lastKnownOwners || {};
  const lastKnownEquipment = playerIntel?.lastKnownEquipment || {};

  const planetsView: Record<string, PlanetView> = {};

  for (const [id, planet] of Object.entries(state.planets)) {
    if (hideMap && !known!.has(id)) continue;
    const isOwn = planet.ownerId === playerId;
    const planetIntel = intelPlanets[id];
    const hasIntel = planetIntel !== undefined || intelForces[id] !== undefined;
    // An active scan is live: it shows the planet as it is now. Combat intel is a snapshot.
    const isLiveScan = planetIntel?.source === "scan";

    const knownForces = isOwn || isLiveScan
      ? planet.forces
      : planetIntel !== undefined
      ? planetIntel.forces
      : intelForces[id] !== undefined
      ? intelForces[id]!
      : null;

    // Deep Space: a scan without the Decoder shows units, not the owner (DDR-012 §3)
    const ownerHidden = deep && planetIntel?.ownerSeen === false;
    let visibleOwnerId: string | null;
    if (isOwn) {
      visibleOwnerId = playerId;
    } else if (ownerHidden) {
      visibleOwnerId = lastKnownOwners[id]?.ownerId ?? null;
    } else if (isLiveScan) {
      visibleOwnerId = planet.ownerId;
    } else if (hasIntel) {
      visibleOwnerId = planetIntel?.ownerId !== undefined ? planetIntel.ownerId : planet.ownerId;
    } else if (!fogHidesOwnership) {
      visibleOwnerId = planet.ownerId;
    } else {
      // Under fog: the last known owner (e.g. who took it from us), possibly stale; forces stay hidden
      visibleOwnerId = lastKnownOwners[id]?.ownerId ?? null;
    }

    planetsView[id] = {
      id: planet.id,
      name: planet.name,
      ownerId: visibleOwnerId,
      forces: knownForces,
      productionRate: planet.productionRate,
      sector: planet.sector,
      position: planet.position ? { ...planet.position } : undefined,
      ...(planet.warp ? { warp: true as const } : {}),
      ...(planet.galaxy !== undefined ? { galaxy: planet.galaxy } : {}),
    };
    const ownerSeen = isOwn || (hasIntel && !ownerHidden) || lastKnownOwners[id] !== undefined;
    if (deep && !ownerSeen) planetsView[id]!.ownerUnknown = true;
    if (isOwn && planet.productionBlockedUntilRound !== undefined && state.round <= planet.productionBlockedUntilRound) {
      planetsView[id]!.productionBlocked = true;
    }

    // Siege (DDR-003 §4): the defender sees the landed forces, landed attackers see the defenders
    // and each other. Uninvolved players see nothing of it.
    const siege = state.sieges?.[id];
    const isLanded = (siege?.landed[playerId] ?? 0) > 0;
    if (siege && (isOwn || isLanded)) {
      const pv = planetsView[id]!;
      pv.contested = true;
      pv.landed = { ...siege.landed };
      if (isLanded) {
        pv.forces = planet.forces;
        pv.ownerId = planet.ownerId;
      }
    }

    // Equipment (DDR-007 §5): fog rules as for live forces
    const eq = state.equipment?.[id];
    if (isOwn || isLiveScan || isLanded) {
      if (eq) planetsView[id]!.equipment = equipmentView(id, eq);
    } else if (lastKnownEquipment[id]) {
      planetsView[id]!.equipment = equipmentView(id, lastKnownEquipment[id]!, lastKnownEquipment[id]!.round);
    }
  }

  // Fleets: only own fleets
  const ownFleets = state.fleets.filter((f) => f.ownerId === playerId).map((f) => ({ ...f }));

  // Action budget from the planets owned at round start, as the engine validates it
  const actionBudget = computeActionBudget(state, playerId, {
    actionsPerPlanet: config?.actionsPerPlanet ?? 1,
    actionBudgetMode: config?.actionBudgetMode,
    fixedActions: config?.fixedActions,
    baseActions: config?.baseActions,
    planetsPerAction: config?.planetsPerAction,
  });
  const ownCards = state.cards?.[playerId];
  const ownedCount = Object.values(state.planets).filter((p) => p.ownerId === playerId).length;
  const cardMode = config?.cardMode === "commandDeck";
  const ownNetwork =
    cardMode && (config?.capitalProductionRadius ?? 1) >= 0
      ? playerNetwork(state.planets, state.routes, playerId, capitalOf(state.players[playerId]), state.beacons?.[playerId], config ?? {})
      : null;

  return {
    round: state.round,
    playerId,
    planets: planetsView,
    routes: (hideMap ? visibleRoutes(state, playerId, known!) : state.routes).map((r) => ({ ...r })),
    // Other players' home planet, capital and relocation stay server-side (only the viewer's own are sent)
    players: Object.fromEntries(
      Object.entries(state.players).map(([id, p]) => {
        if (id === playerId) return [id, { ...p }];
        const { homePlanetId: _home, capitalPlanetId: _capital, capitalRelocation: _relocation, ...rest } = p;
        return [id, rest];
      })
    ),
    fleets: ownFleets,
    isGameOver: state.isGameOver ?? false,
    winnerId: state.winnerId ?? null,
    actionBudget,
    maxGeneratePerPlanet: config?.maxGeneratePerPlanet ?? 0,
    retreatCostsAction: config?.retreatCostsAction ?? false,
    // The Command Deck mode ignores autoGenerate (DDR-004 §1)
    autoGenerate: config?.cardMode === "commandDeck" ? "off" : (config?.autoGenerate ?? "off"),
    siegeBlocksPlanet: config?.siegeBlocksPlanet ?? true,
    cardMode: config?.cardMode ?? "off",
    victoryCondition: config?.victoryCondition ?? "elimination",
    ...(ownCards ? { cards: cardsViewOf(state, playerId, ownCards, ownedCount, config) } : {}),
    ...(state.tradeRow && isTradeRow(config ?? {})
      ? {
          tradeRow: {
            row: [...state.tradeRow.row],
            deckCount: state.tradeRow.deck.length,
            consumables: tradeRowConsumables(config?.marketDeck ?? {}),
          },
        }
      : {}),
    ...(cardMode
      ? {
          cardProductionPerPlanet: config?.cardProductionPerPlanet ?? 2,
          musterUnits: config?.musterUnits ?? 1,
          ...(config?.creditsExpire === true ? { creditsExpire: true } : {}),
        }
      : {}),
    ...(ownNetwork ? { network: { base: ownNetwork.base, beacon: ownNetwork.beacon } } : {}),
    ...(state.subSectors
      ? {
          // Deep Space: only the found planets of each sub-sector (DDR-012 §3)
          subSectors: state.subSectors.map((ss) => ({
            id: ss.id,
            name: ss.name,
            ...(ss.letter ? { letter: ss.letter } : {}),
            ...(ss.tier ? { tier: ss.tier } : {}),
            planetIds: hideMap ? ss.planetIds.filter((id) => known!.has(id)) : [...ss.planetIds],
          })),
        }
      : {}),
    ...(state.sectorBonus ? { sectorBonus: sectorBonusView(state, config) } : {}),
    ...(deep
      ? {
          deepSpace: {
            unit: state.space!.unit,
            hitRadius: state.space!.hitRadius,
            mapRadius: state.space!.mapRadius,
            supplyRounds: config?.supplyRounds ?? 2,
            fleetVision: config?.fleetVision ?? 0.2,
            surveyRange: config?.surveyRange ?? 2,
            scanRange: config?.scanRange ?? 1.5,
            strandedOrderCostsAction: config?.strandedOrderCostsAction === true,
            rangeHints: config?.rangeHints !== false,
            showRuler: config?.showRuler === true,
            maxFlightRounds: config?.maxFlightRounds ?? DEFAULT_MAX_FLIGHT_ROUNDS,
          },
          spottedFleets: (state.spottedFleets?.[playerId] ?? []).map((f) => ({ ...f, at: { ...f.at } })),
        }
      : {}),
    ...(state.hill
      ? {
          hill: {
            planetId: state.hill.planetId,
            points: { ...state.hill.points },
            pointsToWin: config?.hillPointsToWin ?? 10,
          },
        }
      : {}),
  };
}

/**
 * The DEV and spectator views (SPEC §3.7, §3.7.1): `view` (built with `revealMap`) gets the real
 * owner, forces, sieges and equipment of every planet and, in Deep Space, every other player's
 * fleet with its target (DDR-012). Never applied to a normal player view. `allFleets` also lists the
 * viewer's own fleets among the spotted ones (the DEV history board, which draws no own fleets).
 */
export function revealView(view: PlayerView, state: GameState, options: { allFleets?: boolean } = {}): void {
  for (const [pId, p] of Object.entries(state.planets)) {
    const pv = view.planets[pId];
    if (!pv) continue;
    pv.forces = p.forces;
    pv.ownerId = p.ownerId;
    delete pv.ownerUnknown;
  }
  // Sieges of all players (DDR-003 §4)
  for (const [pId, siege] of Object.entries(state.sieges ?? {})) {
    const pv = view.planets[pId];
    if (!pv) continue;
    pv.contested = true;
    pv.landed = { ...siege.landed };
  }
  // Equipment on every planet (DDR-007 §5)
  for (const eq of equipmentViews(state)) {
    if (view.planets[eq.planetId]) view.planets[eq.planetId]!.equipment = eq;
  }
  if (view.deepSpace) {
    view.spottedFleets = [];
    for (const f of state.fleets) {
      if (f.ownerId === view.playerId && options.allFleets !== true) continue;
      const at = fleetPosition(f);
      if (!at) continue;
      view.spottedFleets.push({
        id: f.id,
        ownerId: f.ownerId,
        at,
        forces: f.forces,
        stranded: f.stranded === true,
        ...(f.stranded || !f.toPos ? {} : { target: { at: { ...f.toPos }, planetId: f.to || null } }),
      });
    }
  }
}

/** One player's cards as a view, with the Command Deck limits and reroll prices. */
function cardsViewOf(state: GameState, playerId: string, cards: PlayerCards, owned: number, config?: CardsViewConfig): CardsView {
  return toCardsView(
    cards,
    config?.baseHandSize ?? 5,
    equipmentViews(state, playerId),
    {
      ...(state.beacons?.[playerId] ? { beacon: { ...state.beacons[playerId]! } } : {}),
      // No rerolls while Credits expire (DDR-010 §10): without the info the client shows no button
      ...(config?.creditsExpire === true ? {} : { reroll: rerollInfo(state, playerId, config ?? {}) }),
      ownedPlanets: owned,
    }
  );
}

/** Every player's cards for the gated DEV views (SPEC §3.7). Never part of a normal view. */
export function allCardsView(state: GameState, config?: CardsViewConfig): Record<string, CardsView> | undefined {
  if (!state.cards) return undefined;
  const result: Record<string, CardsView> = {};
  for (const [pId, c] of Object.entries(state.cards)) {
    const owned = Object.values(state.planets).filter((p) => p.ownerId === pId).length;
    result[pId] = cardsViewOf(state, pId, c, owned, config);
  }
  return result;
}
