import type { GameConfig } from "../config.js";

export interface HowToPlaySection {
  icon: string;
  title: string;
  /** One short sentence per line. */
  lines: string[];
}

type HowToPlayConfig = Partial<
  Pick<
    GameConfig,
    | "maxRounds"
    | "roundDurationSeconds"
    | "actionsPerPlanet"
    | "generateBonus"
    | "scanRadius"
    | "scanDuration"
    | "passiveProduction"
    | "combatModel"
    | "dieSides"
    | "exchangesPerRound"
    | "conquestProductionDelayRounds"
    | "maxGeneratePerPlanet"
    | "productionTiming"
    | "autoGenerate"
    | "siegeBlocksPlanet"
    | "crossingFleets"
    | "cardMode"
    | "victoryCondition"
    | "hillPointsToWin"
    | "actionBudgetMode"
    | "fixedActions"
    | "baseActions"
    | "planetsPerAction"
    | "sectorBonus"
    | "deepSpace"
    | "supplyRounds"
    | "duelMaxRatio"
    | "duelTieRule"
    | "riskTieRule"
    | "capitalProductionRadius"
  >
>;

type NonNumericKey =
  | "combatModel"
  | "productionTiming"
  | "autoGenerate"
  | "siegeBlocksPlanet"
  | "crossingFleets"
  | "cardMode"
  | "victoryCondition"
  | "actionBudgetMode"
  | "sectorBonus"
  | "deepSpace"
  | "duelTieRule"
  | "riskTieRule";

function plural(n: number, word: string): string {
  return n === 1 ? `${n} ${word}` : `${n} ${word}s`;
}

/**
 * The rules in a nutshell for players who have never seen the game. Canonical rules live in
 * the domain docs and the prototype spec, this is only the short player-facing version.
 *
 * Numbers come from the room's game config, because the host can tune them in the lobby. A
 * value that is not known (no room yet, config not loaded) is never guessed from the defaults:
 * that line is worded generically instead ("a time limit", "a few rounds").
 */
export function howToPlaySections(config?: HowToPlayConfig | null): HowToPlaySection[] {
  const known = (key: Exclude<keyof HowToPlayConfig, NonNumericKey>): number | null => {
    const value = config?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  /** `n` with its unit (`3 actions`) when known, otherwise the generic wording. */
  const count = (key: Exclude<keyof HowToPlayConfig, NonNumericKey>, unit: string, generic: string): string => {
    const n = known(key);
    return n === null ? generic : plural(n, unit);
  };

  const lastRound = known("maxRounds");
  const timeLimit = count("roundDurationSeconds", "second", "a time limit");
  const production = count("passiveProduction", "force", "forces");
  const actions = count("actionsPerPlanet", "action", "actions");
  const bonus = known("generateBonus");
  const radius = count("scanRadius", "jump", "a few jumps");
  const duration = count("scanDuration", "round", "a few rounds");
  // DDR-003 rules: only mentioned when the room's config says they are on
  const combatModel = config?.combatModel === "duel" || config?.combatModel === "risk" ? config.combatModel : null;
  const dieSides = known("dieSides");
  const exchanges = known("exchangesPerRound");
  const delay = known("conquestProductionDelayRounds");
  const generateCap = known("maxGeneratePerPlanet");
  // Game modes (DDR-004, DDR-005): they replace lines, so the text stays as short
  const cards = config?.cardMode === "commandDeck";
  // Command Deck: passive production only in the capital's network (DDR-009 §5)
  const radius0 = cards ? known("capitalProductionRadius") : null;
  const producers =
    radius0 === null || radius0 < 0
      ? "Every planet you own makes"
      : radius0 === 0
        ? "Only your capital makes"
        : `Your capital and own planets within ${plural(radius0, "step")} of it make`;
  const hill = config?.victoryCondition === "hill";
  const hillPoints = known("hillPointsToWin");
  const fixedActions = config?.actionBudgetMode === "fixed" ? known("fixedActions") : null;
  const deckActions =
    config?.actionBudgetMode === "deck" ? { base: known("baseActions") ?? 3, per: known("planetsPerAction") ?? 4 } : null;
  /** "Generate" in the texts below, or the cards that replace it */
  const gen = (text: string) => (cards ? text.replace("production and Generate", "production and cards").replace("your Generate order", "your Produce card") : text);

  // DDR-003 §4: only with sieges (exchanges > 0) and while the room blocks besieged planets
  const siegeBlocks = exchanges !== null && exchanges > 0 && config?.siegeBlocksPlanet !== false;
  // Unused actions: lost, or spent as Generate at resolve time (DDR-003 §9)
  const unusedActions = cards
    ? "Cards: Ally with a same-colour card. Muster: 1 action, +1." // DDR-010 §5, DDR-009 §6
    : config?.autoGenerate === "farthestFromHome"
      ? "Unused actions become Generate, farthest from home first."
      : config?.autoGenerate === "random"
        ? "Unused actions become Generate on random planets."
        : "Unused actions are lost.";
  // The order of the turn resolution lines follows productionTiming (DDR-003 §8)
  const productionFirst = config?.productionTiming === "beforeBattles";
  const attack =
    exchanges !== null && exchanges > 0
      ? `hostile fleets attack, ${plural(exchanges, "exchange")} per round. A siege lasts until one side is gone (↩ Retreat).`
      : "hostile fleets attack. If defenders fall, the planet is conquered.";
  const noProductionAfterConquest =
    delay !== null && delay > 0 ? `new conquests make nothing for ${plural(delay, "more round")}` : null;
  const resolutionLines = (productionFirst
    ? [
        "First, production and Generate apply, then reinforcements land: all of them defend this round.",
        `Next, ${attack}`,
        `What a planet makes goes to its owner at round start${noProductionAfterConquest ? `; ${noProductionAfterConquest}` : ", even if it falls"}.`,
      ]
    : [
        "First, reinforcements land to assist defense before battles begin.",
        `Next, ${attack}`,
        noProductionAfterConquest
          ? `Finally, production and Generate apply. Lost planets void Generate; ${noProductionAfterConquest}.`
          : "Finally, production and Generate apply. If you lose the planet, your Generate order is void.",
      ]).map(gen);
  // Experimental rules (DDR-008) change the wording only when they are set
  const ratio = known("duelMaxRatio") ?? 2;
  const duelTie: Record<string, string> = {
    defender: "A tie goes to the defender.",
    attacker: "A tie goes to the attacker.",
    both: "A tie hits both.",
    none: "A tie hits neither.",
  };
  const diceLine =
    combatModel === "duel"
      ? `Battles pair units 1 vs 1 (at most ${ratio} vs 1), one ${dieSides === null ? "die" : `d${dieSides}`} roll each. ${duelTie[config?.duelTieRule ?? ""] ?? "A tie hits both or neither."}`
      : `Fleets that arrive at an enemy or neutral planet fight with dice. Ties go to the ${config?.riskTieRule === "attacker" ? "attacker" : "defender"}.`;

  return [
    {
      icon: "🎯",
      title: "Goal",
      lines: hill
        ? [
            `Hold ♛ The Hill: 1 point per round while not contested. ${hillPoints === null ? "Enough points" : `${hillPoints} points`} win.`,
            `Last one standing wins too. After ${lastRound === null ? "the last round" : `round ${lastRound}`}, most points win.`,
          ]
        : [
            "Conquer planets and be the last commander standing.",
            `Still more than one left after ${lastRound === null ? "the last round" : `round ${lastRound}`}? Most planets wins.`,
          ],
    },
    {
      icon: "🔄",
      title: "Each round",
      lines: [
        `You have ${timeLimit} to give orders. Press Mark ready to finish early.`,
        `Then everyone's orders play out at once.${config?.crossingFleets === "skirmish" ? " Enemy fleets that cross on a route fight in space first." : ""}`,
        known("passiveProduction") === 0
          ? `Planets make no forces on their own: ${cards ? "Produce cards" : "Generate"} make${cards ? "" : "s"} them${siegeBlocks ? (cards ? " (besieged: no Scan)" : " (besieged: no Generate or Scan)") : ""}.`
          : `${producers} ${production} per round${siegeBlocks ? (cards ? " (besieged: no production or Scan)" : " (besieged: no production, Generate or Scan)") : ""}.`,
      ],
    },
    {
      icon: "⚡",
      title: "Your orders",
      lines: [
        `You get ${
          fixedActions !== null
            ? `${plural(fixedActions, "action")} per round`
            : deckActions
              ? `${plural(deckActions.base, "action")} + 1 per ${deckActions.per} planets`
              : `${actions} per planet you own`
        } (⚡ in the header). ${unusedActions}`,
        "Send: select your planet, then a neighbour (or drag to it). Tap a planned move's number to change it.",
        ...(cards
          ? [`Cards: drag onto a planet; unplayed cards are discarded at the end of the round. Buy with ◈ Credits, 🎲 rerolls offers.`]
          : [
              `Generate: ${bonus === null ? "extra forces" : `+${plural(bonus, "extra force")}`} on that planet${generateCap !== null && generateCap > 0 ? `, at most ${generateCap}× per round` : ""}.`,
            ]),
        `Scan: see forces and owners on planets within ${radius}, live for ${duration}.`,
      ],
    },
    {
      icon: "⚙️",
      title: "Turn resolution",
      lines: resolutionLines,
    },
    {
      icon: "⚔️",
      title: "Good to know",
      lines: [
        diceLine,
        // Deep Space (DDR-012) replaces the fog lines
        ...(config?.deepSpace === true
          ? [
              "Deep Space: you know only your planets. 🔭 Survey finds planets nearby, 📡 Scan their units, a Decoder owners.",
              `Fly to known planets or click into space; ${known("supplyRounds") ?? 2} rounds of supplies off lanes, then losses. Click a stranded fleet.`,
            ]
          : [
              "You only see forces on your own planets and on planets you scanned or fought at lately.",
              // Sector bonuses (DDR-006): the fog detail makes room for them
              config?.sectorBonus === true
                ? "Own all planets of a named sector, none contested, at round end: its bonus (on the map) is yours next round."
                : "When that runs out, a planet still shows the last owner you saw, but not its forces.",
            ]),
      ],
    },
  ];
}
