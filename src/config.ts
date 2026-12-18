import { DEFAULT_MAX_FLIGHT_ROUNDS } from "./engine/deepSpace.js";
import { COMMAND_DECK_MARKET, DEEP_SPACE_MARKET, DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK, MIN_STARTING_DECK, deckCountsErrors, deckSize } from "./engine/cards.js";

export type MapDistribution = "scatter" | "ring";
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
export type ActionBudgetMode = "perPlanet" | "fixed";
/** The bonuses a sub-sector can give its holder (DDR-006 §8) */
export type SectorBonusId = "credit" | "card" | "defence" | "production" | "scan";
/** Every sector bonus, in display order */
export const SECTOR_BONUS_IDS: readonly SectorBonusId[] = Object.freeze(["credit", "card", "defence", "production", "scan"]);
/** Duel tie rule (DDR-008 §1): 50/50 both or neither die, or a fixed outcome */
export type DuelTieRuleSetting = "coin" | "defender" | "attacker" | "both" | "none";
/** Risk tie rule (DDR-008 §2): who wins equal dice */
export type RiskTieRuleSetting = "defender" | "attacker";
/** What an eliminated player may watch (SPEC §3.7.1): the whole board, or only their own (fogged) view */
export type SpectatorView = "full" | "off";
/** How the sector bonuses change during a game (DDR-006 §9) */
export type SectorBonusRotation = "announce" | "surprise" | "constant";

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
  /** Layout distribution within a sector: 'scatter' or 'ring' */
  distribution: MapDistribution;
  /** Share of additional routes beyond a connecting backbone (0–1) */
  extraRoutes: number;
  /** Transit rounds per route (uniform in v1, >= 1) */
  routeDistance: number;
  /** Planning window length in seconds (> 0) */
  roundDurationSeconds: number;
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
  /** NEW (SPEC §3.7.1): eliminated players may switch on a spectator view of the whole board */
  spectatorView: SpectatorView;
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
  /** NEW (DDR-004 §3): minimum hand size, also the planet count where the hand starts to grow */
  baseHandSize: number;
  /** NEW (DDR-004 §3): largest hand size from planets */
  maxHandSize: number;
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
  /** NEW (DDR-008 §3): Command Deck, planet counts at which the hand grows by one card (increasing) */
  handSizeSteps: readonly number[];
  /** NEW (DDR-008 §3): Command Deck, market offers per round (1–6) */
  marketOffers: number;
  // Deep Space mode (DDR-010)
  /** NEW (DDR-010): hidden planets, free flight anywhere, supplies */
  deepSpace: boolean;
  /** NEW (DDR-010 §4): rounds a fleet off the lanes survives in space without losses (0–5) */
  supplyRounds: number;
  /** NEW (DDR-010 §4): % of a fleet lost per round once its supplies are used up (0–100) */
  spaceAttrition: number;
  /** NEW (DDR-010 §3): radius (distance units) in which a fleet finds planets (0–1) */
  fleetVision: number;
  /** NEW (DDR-010 §2, owner Q23): planet hit radius in distance units (0.05–1) */
  hitRadius: number;
  /** NEW (DDR-010 §3): range of a Survey (distance units, 0.5–5) */
  surveyRange: number;
  /** NEW (DDR-010 §3): range of a Scan in Deep Space (distance units, 0.5–5) */
  scanRange: number;
  /** NEW (DDR-010 §3): a Scan also shows owners without the Decoder card */
  scanShowsOwner: boolean;
  /** NEW (DDR-010 §4): a new target for a stranded fleet costs an action */
  strandedOrderCostsAction: boolean;
  /** NEW (owner Q24): hit circles while dragging a flight, vision band of a clicked fleet (display only) */
  rangeHints: boolean;
  /** NEW (DDR-010 §4.6, owner Q32): distance (units) at which enemy fleets in open space meet and fight (0.05–1) */
  contactRadius: number;
  /** NEW (owner 2026-12-16): the 1-unit ruler at the map's bottom left (display only) */
  showRuler: boolean;
  /** NEW (DDR-010 §4, owner Q30): most rounds one Send or Fly order may fly (0 = no limit, 0–5) */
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
  crossingFleets: "pass",
  ...NO_MODES,
});

/** "New rules" preset, the default for new games (DDR-003 §1). */
export const NEW_RULES: Readonly<RuleSettings> = Object.freeze({
  combatModel: "duel",
  dieSides: 6,
  // Sieges are off by default (DDR-009 §1); 1+ brings them back as a lobby option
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
  handSizeSteps: Object.freeze([7, 10, 14, 19, 25]) as readonly number[],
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

/** The Deep Space settings besides the mode switch (DDR-010 §1), at their defaults. */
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
  // The equip cards join this preset's market at 1 copy each (DDR-007 §3)
  "Command Deck": Object.freeze({ ...NEW_RULES, cardMode: "commandDeck", marketDeck: COMMAND_DECK_MARKET }),
  "King of the Hill": Object.freeze({ ...NEW_RULES, victoryCondition: "hill" }),
  "Limited Moves": Object.freeze({ ...NEW_RULES, actionBudgetMode: "fixed", fixedActions: 3 }),
  "Deck + Hill": Object.freeze({ ...NEW_RULES, cardMode: "commandDeck", victoryCondition: "hill" }),
  Sectors: Object.freeze({ ...NEW_RULES, sectorBonus: true }),
  // Deep Space (DDR-010): exploration with the Command Deck, the Decoder in the market
  "Deep Space": Object.freeze({ ...NEW_RULES, cardMode: "commandDeck", deepSpace: true, marketDeck: DEEP_SPACE_MARKET }),
} as Record<string, Partial<GameConfig>>);

export const DEFAULT_CONFIG: Readonly<GameConfig> = Object.freeze({
  seed: 1,
  playerCount: 2,
  planetCount: 12,
  distribution: "scatter",
  extraRoutes: 0.3,
  routeDistance: 1,
  roundDurationSeconds: 60,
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
  spectatorView: "full",
  baseHandSize: 5,
  maxHandSize: 9,
  startingDeck: DEFAULT_STARTING_DECK,
  marketDeck: DEFAULT_MARKET_DECK,
  hillStartForces: 10,
  hillPointsToWin: 10,
  fixedActions: 3,
  sectorBonusPool: SECTOR_BONUS_IDS,
  sectorBonusRotation: "announce",
  sectorBonusEveryRounds: 2,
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

  if (!Number.isInteger(config.playerCount) || config.playerCount < 2 || config.playerCount > 4) {
    errors.push({
      field: "playerCount",
      message: "playerCount must be an integer between 2 and 4",
    });
  }

  if (!Number.isInteger(config.planetCount) || config.planetCount <= 0) {
    errors.push({
      field: "planetCount",
      message: "planetCount must be a positive integer",
    });
  } else if (
    Number.isInteger(config.playerCount) &&
    config.playerCount >= 2 &&
    config.playerCount <= 4 &&
    config.planetCount % config.playerCount !== 0
  ) {
    errors.push({
      field: "planetCount",
      message: `planetCount (${config.planetCount}) must be divisible by playerCount (${config.playerCount})`,
    });
  }

  if (config.distribution !== "scatter" && config.distribution !== "ring") {
    errors.push({
      field: "distribution",
      message: "distribution must be 'scatter' or 'ring'",
    });
  }

  if (
    typeof config.extraRoutes !== "number" ||
    Number.isNaN(config.extraRoutes) ||
    config.extraRoutes < 0 ||
    config.extraRoutes > 1
  ) {
    errors.push({
      field: "extraRoutes",
      message: "extraRoutes must be a number between 0 and 1",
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
  intIn("maxHandSize", 1, 30);
  if (
    Number.isInteger(config.baseHandSize) &&
    Number.isInteger(config.maxHandSize) &&
    config.maxHandSize < config.baseHandSize
  ) {
    errors.push({ field: "maxHandSize", message: "maxHandSize must be >= baseHandSize" });
  }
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
  if (config.actionBudgetMode !== undefined && config.actionBudgetMode !== "perPlanet" && config.actionBudgetMode !== "fixed") {
    errors.push({ field: "actionBudgetMode", message: "actionBudgetMode must be 'perPlanet' or 'fixed'" });
  }
  intIn("fixedActions", 1, 50);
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
  if (config.handSizeSteps !== undefined) {
    const steps = config.handSizeSteps as unknown;
    const ok =
      Array.isArray(steps) &&
      steps.length <= 20 &&
      steps.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 1000 && (i === 0 || n > (steps[i - 1] as number)));
    if (!ok) {
      errors.push({ field: "handSizeSteps", message: "handSizeSteps must be up to 20 increasing whole planet counts (1–1000)" });
    }
  }
  intIn("marketOffers", 1, 6);

  // Deep Space (DDR-010 §1)
  for (const key of ["deepSpace", "scanShowsOwner", "strandedOrderCostsAction", "rangeHints", "showRuler"] as const) {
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

  if (config.spectatorView !== undefined && config.spectatorView !== "full" && config.spectatorView !== "off") {
    errors.push({ field: "spectatorView", message: "spectatorView must be 'full' or 'off'" });
  }

  if (typeof config.fogHidesOwnership !== "boolean") {
    errors.push({
      field: "fogHidesOwnership",
      message: "fogHidesOwnership must be a boolean",
    });
  }

  return errors;
}
