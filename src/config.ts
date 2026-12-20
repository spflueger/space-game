import { DEFAULT_MAX_FLIGHT_ROUNDS } from "./engine/deepSpace.js";
import { MAX_GALAXY_GAP, MAX_GALAXY_LINKS } from "./map/clusters.js";
import { DEEP_SPACE_MARKET, DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK, MIN_STARTING_DECK, deckCountsErrors, deckSize } from "./engine/cards.js";

export type MapDistribution = "scatter" | "ring" | "clusters";
/** Where the starting capitals sit on the map (SPEC §4) */
export type CapitalPlacement = "outerEdge" | "innerRing" | "nearCenter" | "randomSymmetric";
export const CAPITAL_PLACEMENTS: readonly CapitalPlacement[] = Object.freeze(["outerEdge", "innerRing", "nearCenter", "randomSymmetric"]);
/** Most symmetric extra route groups (`extraRoutes`). */
export const MAX_EXTRA_ROUTES = 4;
// Capital rules live in engine/capital.ts (no imports there, so no import cycle); re-exported here
export { CAPITAL_CAPTURE_REWARD, CAPITAL_RELOCATION_COST, CAPITAL_RELOCATION_ROUNDS } from "./engine/capital.js";
export type NeutralDistributionStrategy = "uniform" | "random" | "distance";
export type NeutralDistanceFocus = "center" | "home";
export type CombatModel = "risk" | "duel";
/** When production applies in a round (DDR-003 §8) */
export type ProductionTiming = "afterBattles" | "beforeBattles";
/** Where unused actions go as automatic GENERATE (DDR-003 §9) */
export type AutoGenerateMode = "off" | "random" | "farthestFromHome";
/** What happens when enemy fleets cross on one route (DDR-003 §10) */
export type CrossingFleetsMode = "pass" | "skirmish";
/** Deck-building card mode (DDR-004): off, or Command Deck (cards replace GENERATE) */
export type CardMode = "off" | "commandDeck";
/** How a game is won (DDR-005 §1) */
export type VictoryCondition = "elimination" | "hill";
/** Action budget per round (DDR-005 §3): per owned planet, or a fixed number */
export type ActionBudgetMode = "perPlanet" | "fixed" | "deck";
/** The bonuses a sub-sector can give its holder (DDR-006 §8) */
export type SectorBonusId = "credit" | "card" | "defence" | "production" | "scan";
/** Every sector bonus, in display order */
export const SECTOR_BONUS_IDS: readonly SectorBonusId[] = Object.freeze(["credit", "card", "defence", "production", "scan"]);
/** Duel tie rule (DDR-008 §1): 50/50 both or neither die, or a fixed outcome */
export type DuelTieRuleSetting = "coin" | "defender" | "attacker" | "both" | "none";
/** Market mode (DDR-010 §7): a personal market per player, or one shared trade row with blind bids */
export type MarketMode = "personal" | "tradeRow";
/** Risk tie rule (DDR-008 §2): who wins equal dice */
export type RiskTieRuleSetting = "defender" | "attacker";
/** How the sector bonuses change during a game (DDR-006 §9) */
export type SectorBonusRotation = "announce" | "surprise" | "constant";
/**
 * What a player who is out (eliminated or surrendered) sees (SPEC §3.5): `casual` lets them
 * spectate with the whole map revealed, `competitive` keeps their fog so they cannot pass
 * hidden information to a player still in the game.
 */
export type MatchType = "casual" | "competitive";

/** Players per game (SPEC §5). */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
/** Planet count limits (SPEC §4): every player's sector needs at least this many planets. */
export const MIN_PLANETS_PER_PLAYER = 2;
/** Largest map; generation and fairness are tested up to here for 2–4 players. */
export const MAX_PLANET_COUNT = 100;

/**
 * The planet counts a lobby may offer for `playerCount` players: every multiple of the player
 * count from MIN_PLANETS_PER_PLAYER per player up to MAX_PLANET_COUNT, so each sector is the same
 * size and the map stays symmetric (4 players: 8, 12, …, 20, 24, 28, …, 100; 3 players: 6, 9, …, 99).
 */
export function planetCountOptions(playerCount: number): number[] {
  const players = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(playerCount) || MIN_PLAYERS));
  const options: number[] = [];
  for (let n = players * MIN_PLANETS_PER_PLAYER; n <= MAX_PLANET_COUNT; n += players) options.push(n);
  return options;
}

/**
 * The valid planet count closest to `planetCount` for `playerCount` players (ties round up), so a
 * typed, pasted or stale value becomes one of `planetCountOptions`. Non-numbers give the smallest.
 */
export function normalizePlanetCount(planetCount: number, playerCount: number): number {
  const options = planetCountOptions(playerCount);
  if (typeof planetCount !== "number" || !Number.isFinite(planetCount)) return options[0]!;
  let best = options[0]!;
  for (const n of options) {
    if (Math.abs(n - planetCount) <= Math.abs(best - planetCount)) best = n;
  }
  return best;
}

export interface GameConfig {
  /** Seeds map generation (and, without `playSeed`, the cards and dice) */
  seed: number;
  /**
   * Seeds the cards, dice and bots of one game (owner 2026-12-16: "the deck shuffles the same every
   * time"). Not a lobby setting: the server draws a new one when a game starts and keeps it
   * private; tests and simulations leave it out and use `seed`.
   */
  playSeed?: number;
  /** Players count (2–4) */
  playerCount: number;
  /** Total planets, must be divisible by playerCount */
  planetCount: number;
  /** Layout distribution within a sector: 'scatter', 'ring' or 'clusters' (galaxies, DDR-014) */
  distribution: MapDistribution;
  /** `clusters` only: empty space between the rims of two galaxies, in planet spacings (0–2, default 0.25) */
  galaxyGap?: number;
  /** `clusters` only: fewest and most routes per pair of neighbouring galaxies (1–5, default 2–3) */
  galaxyLinksMin?: number;
  galaxyLinksMax?: number;
  /** Symmetric extra route groups on top of the base routes (0–4); one group = one route per sector */
  extraRoutes: number;
  /** Where the starting capitals sit: outer edge, inner ring (default), near the centre or random (symmetric) */
  capitalPlacement: CapitalPlacement;
  /** Transit rounds per route (uniform in v1, >= 1) */
  routeDistance: number;
  /** Planning window length in seconds (> 0) */
  roundDurationSeconds: number;
  /** NEW (DDR-013 §1): market phase length in seconds in Command Deck games (1–600) */
  marketDurationSeconds: number;
  /** Round limit for victory (> 0) */
  maxRounds: number;
  /** Forces on each home planet (> 0) */
  startingForces: number;
  /** Forces on each neutral planet when distribution is 'uniform' (>= 0) */
  neutralForces: number;
  /** Strategy for neutral forces: 'uniform', 'random', or 'distance' */
  neutralDistribution: NeutralDistributionStrategy;
  /** Minimum neutral forces for random or distance distribution (>= 0) */
  neutralForcesMin: number;
  /** Maximum neutral forces for random or distance distribution (>= neutralForcesMin) */
  neutralForcesMax: number;
  /** For 'distance' distribution: 'center' (closer to center = stronger) or 'home' (further from home = stronger) */
  neutralDistanceFocus: NeutralDistanceFocus;
  /** Max random variation/jitter added to distance-scaled neutral garrisons (>= 0) */
  neutralJitter: number;
  /** Forces per owned planet per round (>= 0) */
  passiveProduction: number;
  /** Extra forces per GENERATE action (>= 0) */
  generateBonus: number;
  /** Action budget per owned planet (>= 1) */
  actionsPerPlanet: number;
  /** Route-hops revealed by SCAN (>= 1) */
  scanRadius: number;
  /** Number of rounds scan/combat intel remains active (>= 1) */
  scanDuration: number;
  /** Whether planets outside own control or active intel hide their true owner */
  fogHidesOwnership: boolean;
  /** NEW (DDR-003): rounds without production after a conquest, beyond the conquest round (0 = produce at once) */
  conquestProductionDelayRounds: number;
  /** NEW (DDR-003): GENERATE orders per planet per round (0 = unlimited) */
  maxGeneratePerPlanet: number;
  /** NEW (DDR-003): combat model, Risk dice (DDR-002) or parallel duels */
  combatModel: CombatModel;
  /** NEW (DDR-003): sides of the die in the Duel model (2 = coin flip) */
  dieSides: number;
  /** NEW (DDR-003): exchanges per planet battle per round; 0 = fight to the end (no sieges) */
  exchangesPerRound: number;
  /** NEW (DDR-003): chance (0-1) that one retreat-fire shot destroys a fleeing unit */
  retreatHitChance: number;
  /** NEW (DDR-003): whether a RETREAT order uses one action */
  retreatCostsAction: boolean;
  /** NEW (DDR-003 §8): production after the battles (as before) or before them, so new units defend */
  productionTiming: ProductionTiming;
  /** NEW (DDR-003 §9): spend unused actions as GENERATE automatically ("off" = they are lost) */
  autoGenerate: AutoGenerateMode;
  /** NEW (DDR-003 §4): a contested planet's owner gets no production, Generate or Scan there */
  siegeBlocksPlanet: boolean;
  /** NEW (DDR-003 §10): enemy fleets crossing on one route pass each other or fight in space */
  crossingFleets: CrossingFleetsMode;
  /** NEW (DDR-004 §1): Command Deck card mode; GENERATE does not exist while it is on */
  cardMode: CardMode;
  /** NEW (DDR-010 §1): cards drawn each round; the whole hand is discarded before */
  baseHandSize: number;
  /** NEW (DDR-004 §3): the room's starting deck, card id → copies (same for every player) */
  startingDeck: Readonly<Record<string, number>>;
  /** NEW (DDR-004 §5): the room's market deck, card id → copies (unlimited for now: count > 0 = offered) */
  marketDeck: Readonly<Record<string, number>>;
  /** NEW (DDR-005 §1): last player standing, or King of the Hill points */
  victoryCondition: VictoryCondition;
  /** NEW (DDR-005 §2): neutral defenders on the Hill at the start */
  hillStartForces: number;
  /** NEW (DDR-005 §2): Hill points that win the game */
  hillPointsToWin: number;
  /** NEW (DDR-005 §3): actions per owned planet, or a fixed number per round */
  actionBudgetMode: ActionBudgetMode;
  /** NEW (DDR-005 §3): actions per round with actionBudgetMode "fixed" */
  fixedActions: number;
  /** NEW (DDR-010 §2): actions per round with actionBudgetMode "deck", before the planet bonus */
  baseActions: number;
  /** NEW (DDR-010 §2): with actionBudgetMode "deck", one more action per this many owned planets */
  planetsPerAction: number;
  /** NEW (DDR-006 §7): every sub-sector gives a bonus to the player who holds all its planets */
  sectorBonus: boolean;
  /** NEW (DDR-006 §8): the bonuses handed out to the sub-sectors (Credit and card need the Command Deck) */
  sectorBonusPool: readonly SectorBonusId[];
  /** NEW (DDR-006 §9): reshuffle with the next assignment shown a round ahead, shown only when it starts, or never */
  sectorBonusRotation: SectorBonusRotation;
  /** NEW (DDR-006 §9): rounds between two reshuffles (1–3); ignored for "constant" */
  sectorBonusEveryRounds: number;
  // Experimental rules (DDR-008): the defaults are the current rules
  /** NEW (DDR-008 §1): Duel model, most enemy units one unit of the smaller side faces (1–5) */
  duelMaxRatio: number;
  /** NEW (DDR-008 §1): Duel model, what a tie does in planet battles */
  duelTieRule: DuelTieRuleSetting;
  /** NEW (DDR-008 §2): Risk model, most attacker dice per roll (1–4) */
  riskAttackerDice: number;
  /** NEW (DDR-008 §2): Risk model, most defender dice per roll (1–3) */
  riskDefenderDice: number;
  /** NEW (DDR-008 §2): Risk model, sides of the dice (2–20) */
  riskDieSides: number;
  /** NEW (DDR-008 §2): Risk model, who wins equal dice */
  riskTieRule: RiskTieRuleSetting;
  /** NEW (DDR-008 §3): Command Deck, market offers per round (1–6) */
  marketOffers: number;
  /** NEW (DDR-010 §7): personal market (default) or a shared trade row with blind bids */
  marketMode: MarketMode;
  /** NEW (DDR-010 §7): face-up cards of the trade row (1–10) */
  tradeRowSize: number;
  /**
   * NEW (DDR-010 §10, owner 2026-12-19): Credits left in the bank after the round's buys are lost;
   * Credits the game grants for the next round (sector bonus, capital capture) still arrive
   */
  creditsExpire: boolean;
  /** Casual: players who are out spectate with full map visibility; competitive: they keep their fog (SPEC §3.5) */
  matchType: MatchType;
  // Command Deck balance (DDR-009). Card amounts and prices live in the card table (cards.ts).
  /** NEW (DDR-009 §4): ordinary card production effects per planet per round (0 = unlimited) */
  cardProductionPerPlanet: number;
  /** NEW (DDR-009 §5): route steps of the capital's passive-production network (-1 = every own planet produces) */
  capitalProductionRadius: number;
  /** NEW (DDR-009 §6): units of one Muster action */
  musterUnits: number;
  /** NEW (DDR-009 §7): Capital Boost radius of the Production Beacon */
  beaconCapitalRadius: number;
  /** NEW (DDR-009 §7): Forward Outpost radius of the Production Beacon */
  beaconOutpostRadius: number;
  /** NEW (DDR-009 §7): production rounds a Production Beacon lasts */
  beaconRounds: number;
  /** NEW (DDR-009 §7): most planets a Beacon adds to the network per round */
  beaconMaxExtraPlanets: number;
  /** NEW (DDR-009 §10): rounds 1..N give one free market reroll per round (0 = none) */
  freeRerollRounds: number;
  /** NEW (DDR-009 §10): prices of the paid rerolls in one round; the last repeats */
  rerollCosts: readonly number[];
  // Deep Space mode (DDR-012)
  /** NEW (DDR-012): hidden planets, free flight anywhere, supplies */
  deepSpace: boolean;
  /** NEW (DDR-012 §4): rounds a fleet off the lanes survives in space without losses (0–5) */
  supplyRounds: number;
  /** NEW (DDR-012 §4): % of a fleet lost per round once its supplies are used up (0–100) */
  spaceAttrition: number;
  /** NEW (DDR-012 §3): radius (distance units) in which a fleet finds planets (0–1) */
  fleetVision: number;
  /** NEW (DDR-012 §2, owner Q23): planet hit radius in distance units (0.05–1) */
  hitRadius: number;
  /** NEW (DDR-012 §3): range of a Survey (distance units, 0.5–5) */
  surveyRange: number;
  /** NEW (DDR-012 §3): range of a Scan in Deep Space (distance units, 0.5–5) */
  scanRange: number;
  /** NEW (DDR-012 §3): a Scan also shows owners without the Decoder card */
  scanShowsOwner: boolean;
  /** NEW (DDR-012 §4): a new target for a stranded fleet costs an action */
  strandedOrderCostsAction: boolean;
  /** NEW (owner Q24): hit circles while dragging a flight, vision band of a clicked fleet (display only) */
  rangeHints: boolean;
  /** NEW (DDR-012 §4.6, owner Q32): distance (units) at which enemy fleets in open space meet and fight (0.05–1) */
  contactRadius: number;
  /** NEW (owner 2026-12-16): the 1-unit ruler at the map's bottom left (display only) */
  showRuler: boolean;
  /** NEW (DDR-012 §4, owner Q30): most rounds one Send or Fly order may fly (0 = no limit, 0–5) */
  maxFlightRounds: number;
}

/** Settings of DDR-003 that the presets switch (DDR-003 §1). */
export type RuleSettings = Pick<
  GameConfig,
  | "combatModel"
  | "dieSides"
  | "exchangesPerRound"
  | "retreatHitChance"
  | "retreatCostsAction"
  | "conquestProductionDelayRounds"
  | "maxGeneratePerPlanet"
  | "productionTiming"
  | "autoGenerate"
  | "siegeBlocksPlanet"
  | "crossingFleets"
  | "cardMode"
  | "victoryCondition"
  | "actionBudgetMode"
  | "sectorBonus"
  | "deepSpace"
>;

/** Mode settings of DDR-004/DDR-005 that every built-in preset sets, so switching presets is complete. */
export const NO_MODES = Object.freeze({
  cardMode: "off",
  victoryCondition: "elimination",
  actionBudgetMode: "perPlanet",
  sectorBonus: false,
  deepSpace: false,
} as const);

/** "Classic" preset: the rules before DDR-003 (Risk dice to the end, no limits). */
export const CLASSIC_RULES: Readonly<RuleSettings> = Object.freeze({
  combatModel: "risk",
  dieSides: 6,
  exchangesPerRound: 0,
  retreatHitChance: 0.25,
  retreatCostsAction: false,
  conquestProductionDelayRounds: 0,
  maxGeneratePerPlanet: 0,
  productionTiming: "afterBattles",
  autoGenerate: "off",
  siegeBlocksPlanet: true,
  // Skirmishes are on in every new game, whatever the preset (DDR-009 §2); the host may turn them off
  crossingFleets: "skirmish",
  ...NO_MODES,
});

/** "New rules" preset, the default for new games (DDR-003 §1). */
export const NEW_RULES: Readonly<RuleSettings> = Object.freeze({
  combatModel: "duel",
  dieSides: 6,
  // Sieges are off by default (owner decision 2026-12-16); 1+ brings them back as a lobby option
  exchangesPerRound: 0,
  retreatHitChance: 0.25,
  retreatCostsAction: false,
  conquestProductionDelayRounds: 1,
  maxGeneratePerPlanet: 1,
  productionTiming: "beforeBattles",
  autoGenerate: "farthestFromHome",
  // Owner 2026-12-18: a siege no longer blocks the planet's production by default
  siegeBlocksPlanet: false,
  crossingFleets: "skirmish",
  ...NO_MODES,
});

/**
 * The experimental settings (DDR-008) at their defaults, which are the current rules. The presets
 * leave them alone; the lobby summary says "Experimental rules: on" when one differs.
 */
export const EXPERIMENTAL_DEFAULTS = Object.freeze({
  duelMaxRatio: 2,
  duelTieRule: "coin",
  riskAttackerDice: 3,
  riskDefenderDice: 2,
  riskDieSides: 6,
  riskTieRule: "defender",
  marketOffers: 3,
} as const satisfies Partial<GameConfig>);

/** Whether any experimental setting (DDR-008) differs from its default. */
export function experimentalRulesOn(config: Readonly<Partial<GameConfig>> | Readonly<Record<string, unknown>>): boolean {
  return Object.entries(EXPERIMENTAL_DEFAULTS).some(([k, def]) => {
    const v = (config as Record<string, unknown>)[k];
    if (v === undefined) return false;
    if (Array.isArray(def)) return !Array.isArray(v) || v.length !== def.length || v.some((x, i) => x !== def[i]);
    return v !== def;
  });
}

/** The Deep Space settings besides the mode switch (DDR-012 §1), at their defaults. */
export const DEEP_SPACE_DEFAULTS = Object.freeze({
  supplyRounds: 2,
  spaceAttrition: 100,
  fleetVision: 0.2,
  hitRadius: 0.15,
  surveyRange: 2,
  scanRange: 1.5,
  scanShowsOwner: false,
  strandedOrderCostsAction: false,
  rangeHints: true,
  showRuler: false,
  contactRadius: 0.2,
  maxFlightRounds: DEFAULT_MAX_FLIGHT_ROUNDS,
} as const satisfies Partial<GameConfig>);

/** Game mode presets (DDR-005 §4), each on top of the New rules. */
export const MODE_PRESETS: Readonly<Record<string, Readonly<Partial<GameConfig>>>> = Object.freeze({
  // Credits expire in every Command Deck preset (DDR-010 §10, owner 2026-12-19); the host may turn it off
  "Command Deck": Object.freeze({ ...NEW_RULES, cardMode: "commandDeck", actionBudgetMode: "deck", creditsExpire: true, marketDeck: DEFAULT_MARKET_DECK }),
  "King of the Hill": Object.freeze({ ...NEW_RULES, victoryCondition: "hill" }),
  "Limited Moves": Object.freeze({ ...NEW_RULES, actionBudgetMode: "fixed", fixedActions: 3 }),
  "Deck + Hill": Object.freeze({ ...NEW_RULES, cardMode: "commandDeck", actionBudgetMode: "deck", creditsExpire: true, victoryCondition: "hill" }),
  Sectors: Object.freeze({ ...NEW_RULES, sectorBonus: true }),
  // Deep Space (DDR-012): exploration with the Command Deck, the Decoder in the market
  "Deep Space": Object.freeze({
    ...NEW_RULES,
    cardMode: "commandDeck",
    actionBudgetMode: "deck",
    creditsExpire: true,
    deepSpace: true,
    marketDeck: DEEP_SPACE_MARKET,
    // Sector bonuses on, rotation off by default (owner 2026-12-20)
    sectorBonus: true,
  }),
} as Record<string, Partial<GameConfig>>);

/** Command Deck balance defaults (DDR-009). Card amounts and prices are in the card table. */
export const CARD_BALANCE_DEFAULTS = Object.freeze({
  cardProductionPerPlanet: 2,
  capitalProductionRadius: 1,
  musterUnits: 1,
  beaconCapitalRadius: 2,
  beaconOutpostRadius: 1,
  beaconRounds: 2,
  beaconMaxExtraPlanets: 3,
  freeRerollRounds: 5,
  rerollCosts: Object.freeze([2, 4, 8, 16]) as readonly number[],
} as const satisfies Partial<GameConfig>);

export const DEFAULT_CONFIG: Readonly<GameConfig> = Object.freeze({
  seed: 1,
  playerCount: 2,
  planetCount: 12,
  distribution: "scatter",
  extraRoutes: 2,
  capitalPlacement: "innerRing",
  routeDistance: 1,
  roundDurationSeconds: 60,
  marketDurationSeconds: 30,
  maxRounds: 30,
  startingForces: 10,
  neutralForces: 5,
  neutralDistribution: "uniform",
  neutralForcesMin: 3,
  neutralForcesMax: 7,
  neutralDistanceFocus: "center",
  neutralJitter: 1,
  // Owner 2026-12-18: no passive production by default (Generate and Produce cards make units)
  passiveProduction: 0,
  generateBonus: 2,
  actionsPerPlanet: 1,
  scanRadius: 1,
  scanDuration: 2,
  fogHidesOwnership: true,
  baseHandSize: 5,
  startingDeck: DEFAULT_STARTING_DECK,
  marketDeck: DEFAULT_MARKET_DECK,
  marketMode: "personal",
  tradeRowSize: 5,
  creditsExpire: false,
  hillStartForces: 10,
  hillPointsToWin: 10,
  fixedActions: 3,
  baseActions: 3,
  planetsPerAction: 4,
  sectorBonusPool: SECTOR_BONUS_IDS,
  sectorBonusRotation: "constant",
  sectorBonusEveryRounds: 2,
  matchType: "casual",
  ...CARD_BALANCE_DEFAULTS,
  ...DEEP_SPACE_DEFAULTS,
  ...EXPERIMENTAL_DEFAULTS,
  ...NEW_RULES,
});

export interface ConfigValidationError {
  field: keyof GameConfig;
  message: string;
}

export function validateConfig(config: GameConfig): ConfigValidationError[] {
  const errors: ConfigValidationError[] = [];

  if (!Number.isInteger(config.seed)) {
    errors.push({ field: "seed", message: "seed must be an integer" });
  }

  const playersOk =
    Number.isInteger(config.playerCount) && config.playerCount >= MIN_PLAYERS && config.playerCount <= MAX_PLAYERS;
  if (!playersOk) {
    errors.push({
      field: "playerCount",
      message: `playerCount must be an integer between ${MIN_PLAYERS} and ${MAX_PLAYERS}`,
    });
  }

  if (!Number.isInteger(config.planetCount) || config.planetCount <= 0) {
    errors.push({
      field: "planetCount",
      message: "planetCount must be a positive integer",
    });
  } else if (playersOk && config.planetCount % config.playerCount !== 0) {
    errors.push({
      field: "planetCount",
      message: `planetCount (${config.planetCount}) must be divisible by playerCount (${config.playerCount})`,
    });
  } else if (
    playersOk &&
    (config.planetCount < config.playerCount * MIN_PLANETS_PER_PLAYER || config.planetCount > MAX_PLANET_COUNT)
  ) {
    errors.push({
      field: "planetCount",
      message: `planetCount must be between ${config.playerCount * MIN_PLANETS_PER_PLAYER} and ${MAX_PLANET_COUNT} for ${config.playerCount} players`,
    });
  }

  if (config.distribution !== "scatter" && config.distribution !== "ring" && config.distribution !== "clusters") {
    errors.push({
      field: "distribution",
      message: "distribution must be 'scatter', 'ring' or 'clusters'",
    });
  }

  if (config.galaxyGap !== undefined && (typeof config.galaxyGap !== "number" || !(config.galaxyGap >= 0 && config.galaxyGap <= MAX_GALAXY_GAP))) {
    errors.push({
      field: "galaxyGap",
      message: `galaxyGap must be between 0 and ${MAX_GALAXY_GAP} planet spacings`,
    });
  }

  for (const field of ["galaxyLinksMin", "galaxyLinksMax"] as const) {
    const v = config[field];
    if (v !== undefined && (!Number.isInteger(v) || v < 1 || v > MAX_GALAXY_LINKS)) {
      errors.push({ field, message: `${field} must be a whole number between 1 and ${MAX_GALAXY_LINKS}` });
    }
  }
  if ((config.galaxyLinksMin ?? 2) > (config.galaxyLinksMax ?? 3)) {
    errors.push({ field: "galaxyLinksMax", message: "galaxyLinksMax must be at least galaxyLinksMin" });
  }

  if (!Number.isInteger(config.extraRoutes) || config.extraRoutes < 0 || config.extraRoutes > MAX_EXTRA_ROUTES) {
    errors.push({
      field: "extraRoutes",
      message: `extraRoutes must be a whole number of route groups between 0 and ${MAX_EXTRA_ROUTES}`,
    });
  }

  if (config.capitalPlacement !== undefined && !CAPITAL_PLACEMENTS.includes(config.capitalPlacement)) {
    errors.push({
      field: "capitalPlacement",
      message: "capitalPlacement must be 'outerEdge', 'innerRing', 'nearCenter' or 'randomSymmetric'",
    });
  }

  if (!Number.isInteger(config.routeDistance) || config.routeDistance < 1) {
    errors.push({
      field: "routeDistance",
      message: "routeDistance must be an integer >= 1",
    });
  }

  if (
    typeof config.roundDurationSeconds !== "number" ||
    Number.isNaN(config.roundDurationSeconds) ||
    config.roundDurationSeconds <= 0
  ) {
    errors.push({
      field: "roundDurationSeconds",
      message: "roundDurationSeconds must be a positive number",
    });
  }

  if (!Number.isInteger(config.maxRounds) || config.maxRounds <= 0) {
    errors.push({
      field: "maxRounds",
      message: "maxRounds must be an integer > 0",
    });
  }

  if (!Number.isInteger(config.startingForces) || config.startingForces <= 0) {
    errors.push({
      field: "startingForces",
      message: "startingForces must be an integer > 0",
    });
  }

  if (!Number.isInteger(config.neutralForces) || config.neutralForces < 0) {
    errors.push({
      field: "neutralForces",
      message: "neutralForces must be an integer >= 0",
    });
  }

  if (
    config.neutralDistribution !== "uniform" &&
    config.neutralDistribution !== "random" &&
    config.neutralDistribution !== "distance"
  ) {
    errors.push({
      field: "neutralDistribution",
      message: "neutralDistribution must be 'uniform', 'random', or 'distance'",
    });
  }

  if (!Number.isInteger(config.neutralForcesMin) || config.neutralForcesMin < 0) {
    errors.push({
      field: "neutralForcesMin",
      message: "neutralForcesMin must be an integer >= 0",
    });
  }

  if (!Number.isInteger(config.neutralForcesMax) || config.neutralForcesMax < 0) {
    errors.push({
      field: "neutralForcesMax",
      message: "neutralForcesMax must be an integer >= 0",
    });
  } else if (
    Number.isInteger(config.neutralForcesMin) &&
    config.neutralForcesMin >= 0 &&
    config.neutralForcesMax < config.neutralForcesMin
  ) {
    errors.push({
      field: "neutralForcesMax",
      message: `neutralForcesMax (${config.neutralForcesMax}) must be >= neutralForcesMin (${config.neutralForcesMin})`,
    });
  }

  if (config.neutralDistanceFocus !== "center" && config.neutralDistanceFocus !== "home") {
    errors.push({
      field: "neutralDistanceFocus",
      message: "neutralDistanceFocus must be 'center' or 'home'",
    });
  }

  if (!Number.isInteger(config.neutralJitter) || config.neutralJitter < 0) {
    errors.push({
      field: "neutralJitter",
      message: "neutralJitter must be an integer >= 0",
    });
  }

  if (!Number.isInteger(config.passiveProduction) || config.passiveProduction < 0) {
    errors.push({
      field: "passiveProduction",
      message: "passiveProduction must be an integer >= 0",
    });
  }

  if (!Number.isInteger(config.generateBonus) || config.generateBonus < 0) {
    errors.push({
      field: "generateBonus",
      message: "generateBonus must be an integer >= 0",
    });
  }

  if (!Number.isInteger(config.actionsPerPlanet) || config.actionsPerPlanet < 1) {
    errors.push({
      field: "actionsPerPlanet",
      message: "actionsPerPlanet must be an integer >= 1",
    });
  }

  if (!Number.isInteger(config.scanRadius) || config.scanRadius < 1) {
    errors.push({
      field: "scanRadius",
      message: "scanRadius must be an integer >= 1",
    });
  }

  if (!Number.isInteger(config.scanDuration) || config.scanDuration < 1) {
    errors.push({
      field: "scanDuration",
      message: "scanDuration must be an integer >= 1",
    });
  }

  if (!Number.isInteger(config.conquestProductionDelayRounds) || config.conquestProductionDelayRounds < 0) {
    errors.push({
      field: "conquestProductionDelayRounds",
      message: "conquestProductionDelayRounds must be an integer >= 0",
    });
  }

  if (!Number.isInteger(config.maxGeneratePerPlanet) || config.maxGeneratePerPlanet < 0) {
    errors.push({
      field: "maxGeneratePerPlanet",
      message: "maxGeneratePerPlanet must be an integer >= 0 (0 = unlimited)",
    });
  }

  if (config.combatModel !== "risk" && config.combatModel !== "duel") {
    errors.push({ field: "combatModel", message: "combatModel must be 'risk' or 'duel'" });
  }

  if (!Number.isInteger(config.dieSides) || config.dieSides < 2 || config.dieSides > 100) {
    errors.push({ field: "dieSides", message: "dieSides must be an integer between 2 and 100" });
  }

  if (!Number.isInteger(config.exchangesPerRound) || config.exchangesPerRound < 0) {
    errors.push({
      field: "exchangesPerRound",
      message: "exchangesPerRound must be an integer >= 0 (0 = fight to the end)",
    });
  }

  if (
    typeof config.retreatHitChance !== "number" ||
    Number.isNaN(config.retreatHitChance) ||
    config.retreatHitChance < 0 ||
    config.retreatHitChance > 1
  ) {
    errors.push({ field: "retreatHitChance", message: "retreatHitChance must be a number between 0 and 1" });
  }

  if (!["off", "random", "farthestFromHome"].includes(config.autoGenerate)) {
    errors.push({
      field: "autoGenerate",
      message: "autoGenerate must be 'off', 'random' or 'farthestFromHome'",
    });
  }
  if (config.productionTiming !== "afterBattles" && config.productionTiming !== "beforeBattles") {
    errors.push({
      field: "productionTiming",
      message: "productionTiming must be 'afterBattles' or 'beforeBattles'",
    });
  }
  if (config.crossingFleets !== "pass" && config.crossingFleets !== "skirmish") {
    errors.push({ field: "crossingFleets", message: "crossingFleets must be 'pass' or 'skirmish'" });
  }
  if (typeof config.siegeBlocksPlanet !== "boolean") {
    errors.push({ field: "siegeBlocksPlanet", message: "siegeBlocksPlanet must be a boolean" });
  }
  if (typeof config.retreatCostsAction !== "boolean") {
    errors.push({ field: "retreatCostsAction", message: "retreatCostsAction must be a boolean" });
  }

  if (config.cardMode !== undefined && config.cardMode !== "off" && config.cardMode !== "commandDeck") {
    errors.push({ field: "cardMode", message: "cardMode must be 'off' or 'commandDeck'" });
  }
  const intIn = (field: keyof GameConfig, min: number, max: number) => {
    const v = config[field] as unknown;
    if (v === undefined) return;
    if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) {
      errors.push({ field, message: `${field} must be an integer between ${min} and ${max}` });
    }
  };
  intIn("baseHandSize", 1, 20);
  // Deck settings (DDR-004 §3, §5): known card ids, counts 0–20, a starting deck of at least 5
  if (config.startingDeck !== undefined) {
    const deckErrors = deckCountsErrors(config.startingDeck, "startingDeck");
    for (const message of deckErrors) errors.push({ field: "startingDeck", message });
    if (deckErrors.length === 0 && deckSize(config.startingDeck) < MIN_STARTING_DECK) {
      errors.push({ field: "startingDeck", message: `startingDeck needs at least ${MIN_STARTING_DECK} cards` });
    }
  }
  if (config.marketDeck !== undefined) {
    for (const message of deckCountsErrors(config.marketDeck, "marketDeck")) errors.push({ field: "marketDeck", message });
  }
  if (config.victoryCondition !== undefined && config.victoryCondition !== "elimination" && config.victoryCondition !== "hill") {
    errors.push({ field: "victoryCondition", message: "victoryCondition must be 'elimination' or 'hill'" });
  }
  intIn("hillStartForces", 0, 1000);
  intIn("hillPointsToWin", 1, 1000);
  if (config.actionBudgetMode !== undefined && !["perPlanet", "fixed", "deck"].includes(config.actionBudgetMode)) {
    errors.push({ field: "actionBudgetMode", message: "actionBudgetMode must be 'perPlanet', 'fixed' or 'deck'" });
  }
  intIn("fixedActions", 1, 50);
  intIn("baseActions", 0, 50);
  intIn("planetsPerAction", 1, 100);
  if (config.sectorBonus !== undefined && typeof config.sectorBonus !== "boolean") {
    errors.push({ field: "sectorBonus", message: "sectorBonus must be a boolean" });
  }
  if (config.sectorBonusPool !== undefined) {
    const pool = config.sectorBonusPool as unknown;
    if (
      !Array.isArray(pool) ||
      pool.some((b) => !SECTOR_BONUS_IDS.includes(b as SectorBonusId)) ||
      new Set(pool).size !== pool.length
    ) {
      errors.push({ field: "sectorBonusPool", message: `sectorBonusPool must be a list of different bonuses: ${SECTOR_BONUS_IDS.join(", ")}` });
    } else if (config.sectorBonus === true && pool.length === 0) {
      errors.push({ field: "sectorBonusPool", message: "sectorBonusPool needs at least one bonus while sector bonuses are on" });
    } else if (
      config.sectorBonus === true &&
      config.cardMode !== "commandDeck" &&
      pool.every((b) => b === "credit" || b === "card")
    ) {
      errors.push({ field: "sectorBonusPool", message: "sectorBonusPool needs a bonus besides Credit and card without the Command Deck" });
    }
  }
  if (config.sectorBonusRotation !== undefined && !["announce", "surprise", "constant"].includes(config.sectorBonusRotation)) {
    errors.push({ field: "sectorBonusRotation", message: "sectorBonusRotation must be 'announce', 'surprise' or 'constant'" });
  }
  intIn("sectorBonusEveryRounds", 1, 3);

  // Experimental rules (DDR-008)
  intIn("duelMaxRatio", 1, 5);
  if (config.duelTieRule !== undefined && !["coin", "defender", "attacker", "both", "none"].includes(config.duelTieRule)) {
    errors.push({ field: "duelTieRule", message: "duelTieRule must be 'coin', 'defender', 'attacker', 'both' or 'none'" });
  }
  intIn("riskAttackerDice", 1, 4);
  intIn("riskDefenderDice", 1, 3);
  intIn("riskDieSides", 2, 20);
  if (config.riskTieRule !== undefined && config.riskTieRule !== "defender" && config.riskTieRule !== "attacker") {
    errors.push({ field: "riskTieRule", message: "riskTieRule must be 'defender' or 'attacker'" });
  }
  intIn("marketOffers", 1, 6);
  intIn("marketDurationSeconds", 1, 600);

  // Deep Space (DDR-012 §1)
  for (const key of ["creditsExpire", "deepSpace", "scanShowsOwner", "strandedOrderCostsAction", "rangeHints", "showRuler"] as const) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") errors.push({ field: key, message: `${key} must be a boolean` });
  }
  intIn("supplyRounds", 0, 5);
  intIn("spaceAttrition", 0, 100);
  intIn("maxFlightRounds", 0, 5);
  const numIn = (field: "fleetVision" | "surveyRange" | "scanRange" | "hitRadius" | "contactRadius", min: number, max: number) => {
    const v = config[field] as unknown;
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)) {
      errors.push({ field, message: `${field} must be a number between ${min} and ${max}` });
    }
  };
  numIn("fleetVision", 0, 1);
  numIn("hitRadius", 0.05, 1);
  numIn("surveyRange", 0.5, 5);
  numIn("scanRange", 0.5, 5);
  numIn("contactRadius", 0.05, 1);

  intIn("tradeRowSize", 1, 10);
  if (config.marketMode !== undefined && config.marketMode !== "personal" && config.marketMode !== "tradeRow") {
    errors.push({ field: "marketMode", message: "marketMode must be 'personal' or 'tradeRow'" });
  }
  // Command Deck balance (DDR-009)
  intIn("cardProductionPerPlanet", 0, 20);
  intIn("capitalProductionRadius", -1, 10);
  intIn("musterUnits", 0, 20);
  intIn("beaconCapitalRadius", 0, 10);
  intIn("beaconOutpostRadius", 0, 10);
  intIn("beaconRounds", 1, 20);
  intIn("beaconMaxExtraPlanets", 0, 50);
  intIn("freeRerollRounds", 0, 1000);
  if (config.rerollCosts !== undefined) {
    const costs = config.rerollCosts as unknown;
    const ok =
      Array.isArray(costs) &&
      costs.length >= 1 &&
      costs.length <= 20 &&
      costs.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000);
    if (!ok) errors.push({ field: "rerollCosts", message: "rerollCosts must be 1–20 whole Credit prices (0–1000)" });
  }
  if (config.matchType !== undefined && config.matchType !== "casual" && config.matchType !== "competitive") {
    errors.push({ field: "matchType", message: "matchType must be 'casual' or 'competitive'" });
  }

  if (typeof config.fogHidesOwnership !== "boolean") {
    errors.push({
      field: "fogHidesOwnership",
      message: "fogHidesOwnership must be a boolean",
    });
  }

  return errors;
}
