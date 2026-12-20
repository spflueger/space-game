/**
 * Help for the lobby settings: what each one does, with examples of what different values do.
 * The rules themselves are canonical in SPEC §5 and the DDRs; this only explains them to the host.
 */
export interface SettingHelp {
  summary: string;
  /** "value → effect" examples */
  examples: readonly string[];
}

export const SETTING_HELP: Readonly<Record<string, SettingHelp>> = {
  preset: {
    summary: "Loads a complete rule set. You can still change single settings afterwards.",
    examples: ["New rules → the current default rules", "Classic → Risk dice to the end, no limits", "Command Deck → cards replace Generate"],
  },
  seed: {
    summary: "Number that fixes the map layout and every dice roll. The same seed and settings give the same game.",
    examples: ["1 → the default map", "Any other number → a different map; 🎲 picks one at random"],
  },
  playerCount: {
    summary: "Seats in the room, humans and bots together. The planet count must be a multiple of it.",
    examples: ["2 → planets go 4, 6, 8 …", "3 → planets go 6, 9, 12 …", "4 → planets go 8, 12, 16 … 20, 24, 28"],
  },
  planetCount: {
    summary: "Planets on the map (up to 100). Every player gets an identical sector, so only multiples of the player count are offered.",
    examples: ["12 with 2 players → 6 planets per sector, a quick game", "24 with 4 players → 6 per sector", "100 with 4 players → 25 per sector, a long game"],
  },
  distribution: {
    summary: "How planets are placed inside each player's sector.",
    examples: [
      "scatter → irregular, evenly spaced positions",
      "ring → regular rings, planets offset like a honeycomb",
      "clusters → galaxies of 4–9 planets with a few links between them; sectors of 2–6 planets with bonus tiers",
    ],
  },
  galaxyGap: {
    summary:
      "Galaxy maps only: empty space between two galaxies, in planet spacings. Bigger gaps make the links between galaxies longer; in Deep Space a link is a flight of 1–2 rounds.",
    examples: ["0 → galaxies touch, most links one round", "0.25 → default: about one link in four is one round", "1 → clear gaps, long links"],
  },
  galaxyLinks: {
    summary:
      "Galaxy maps only: routes between two neighbouring galaxies, a seeded number between the fewest and the most. Fewer links make stronger chokepoints.",
    examples: ["1–1 → one link per pair: hard chokepoints", "2–3 → default", "4–5 → open borders between galaxies"],
  },
  extraRoutes: {
    summary:
      "Extra route groups (0–4) on top of the base network. Each group adds the same short link between neighbouring planets in every sector, so the map stays symmetric. More routes mean more mobility and attack paths and fewer chokepoints; routes never cross and Warp dead ends are kept.",
    examples: [
      "0 → only the base network: clear chokepoints, slow flanking",
      "2 → default: a few local shortcuts",
      "4 → most mobility, chokepoints are easier to bypass",
    ],
  },
  capitalPlacement: {
    summary:
      "Where the starting capitals sit. Every placement is rotated to every player, and each capital gets 3–4 routes in different directions where the map allows it.",
    examples: [
      "Outer Edge → capitals at the rim, a safe back, expansion inwards",
      "Inner Ring → default: halfway in, neighbours on all sides",
      "Near Center → close to the middle, early contact",
      "Random Symmetric → a seeded spot, the same for every player",
    ],
  },
  routeDistance: {
    summary: "Rounds a fleet needs to fly along one route.",
    examples: ["1 → fleets arrive at the next resolution", "3 → attacks take 3 rounds and can be seen coming"],
  },
  roundDurationSeconds: {
    summary: "Planning time per round. The round also ends early once every player is Ready.",
    examples: ["30 → fast, hectic games", "60 → default", "180 → time to think and talk"],
  },
  marketDurationSeconds: {
    summary: "Command Deck only: time to buy cards after the command phase, before the round resolves. Ends early once every player is Ready.",
    examples: ["15 → quick shopping", "30 → default", "90 → time to compare offers"],
  },
  maxRounds: {
    summary: "Round limit. If nobody has won by then, most planets wins (ties: most units).",
    examples: ["15 → short games, often decided by the limit", "30 → default", "100 → games end by conquest"],
  },
  startingForces: {
    summary: "Units on every home planet at the start.",
    examples: ["5 → fragile starts, early raids hurt", "10 → default", "25 → safe opening, slow first contact"],
  },
  neutralForces: {
    summary: "Defenders on every neutral planet with the uniform neutral mode.",
    examples: ["0 → neutral planets are free to take", "5 → default, takes a real attack", "15 → expansion is expensive"],
  },
  neutralDistribution: {
    summary: "How neutral defenders are spread.",
    examples: ["uniform → every neutral has the Neutral Base value", "random → a random value between min and max", "distance → stronger by distance (see Distance Focus)"],
  },
  neutralForcesMin: {
    summary: "Fewest neutral defenders with the random or distance mode.",
    examples: ["3 → default", "0 → some neutrals are free"],
  },
  neutralForcesMax: {
    summary: "Most neutral defenders with the random or distance mode (at least the minimum).",
    examples: ["7 → default", "20 → a few fortress planets"],
  },
  neutralDistanceFocus: {
    summary: "With the distance mode: which planets get the strongest neutrals.",
    examples: ["center → the middle of the map is the hardest to take", "home → the farther from your home, the stronger"],
  },
  neutralJitter: {
    summary: "Random variation added to distance-based neutrals.",
    examples: ["0 → exact values", "1 → default, ±1", "3 → noticeably uneven"],
  },
  passiveProduction: {
    summary: "Units every owned planet produces each round.",
    examples: ["0 → only Generate makes units", "1 → default", "3 → fast build-up, big battles"],
  },
  generateBonus: {
    summary: "Extra units from one Generate action on a planet.",
    examples: ["2 → default", "5 → Generate beats attacking early on"],
  },
  actionsPerPlanet: {
    summary: "Actions per round for every planet you own (with the per-planet action budget).",
    examples: ["1 → default: 4 planets give 4 actions", "2 → twice as many moves, faster games"],
  },
  scanRadius: {
    summary: "Route hops a Scan reveals around the scanning planet.",
    examples: ["1 → direct neighbours", "2 → neighbours of neighbours too"],
  },
  scanDuration: {
    summary: "Planning rounds a Scan or battle keeps showing the planets it revealed.",
    examples: ["1 → only the next round", "2 → default", "5 → long-lasting intel, less fog"],
  },
  fogHidesOwnership: {
    summary: "Whether the fog also hides who owns a planet you have no intel on.",
    examples: ["true → unknown planets look neutral grey", "false → everyone always sees every owner, only units are hidden"],
  },
  matchType: {
    summary: "What a player who is out (surrendered or eliminated) may see while watching the rest of the game.",
    examples: [
      "casual → spectators see the whole map and the full log",
      "competitive → spectators keep their fog, so they cannot tell a friend what they see",
    ],
  },
  combatModel: {
    summary: "How battles are fought.",
    examples: ["duel → units fight in parallel pairs with one die each", "risk → classic Risk: up to 3 attacker vs 2 defender dice"],
  },
  dieSides: {
    summary: "Sides of the duel die. More sides make each fight less swingy.",
    examples: ["6 → default", "2 → coin flips, very random", "20 → numbers matter more than luck"],
  },
  exchangesPerRound: {
    summary: "Combat exchanges per battle per round. Undecided battles continue next round as a siege.",
    examples: ["0 → every battle is fought to the end at once", "2 → default, sieges are common", "5 → most battles end in one round"],
  },
  retreatHitChance: {
    summary: "Chance that each defender shot destroys a retreating unit (0–1).",
    examples: ["0 → retreats are free", "0.25 → default", "1 → retreating under fire is very costly"],
  },
  retreatCostsAction: {
    summary: "Whether a retreat uses one action from the budget.",
    examples: ["false → default, retreats are free", "true → retreats compete with other actions"],
  },
  conquestProductionDelayRounds: {
    summary: "Rounds a freshly conquered planet produces nothing.",
    examples: ["0 → produces at once", "1 → default", "3 → conquest pays off slowly"],
  },
  maxGeneratePerPlanet: {
    summary: "Most Generate actions on one planet per round.",
    examples: ["0 → unlimited, stack everything on one planet", "1 → default, spread your Generates"],
  },
  productionTiming: {
    summary: "When production happens in a round.",
    examples: ["beforeBattles → new units defend the same round (default)", "afterBattles → new units arrive after the fighting"],
  },
  autoGenerate: {
    summary: "What happens to actions you did not use.",
    examples: ["off → they are lost", "farthestFromHome → they Generate on your farthest planets (default)", "random → they Generate on random planets"],
  },
  siegeBlocksPlanet: {
    summary: "Whether a besieged planet's owner loses its production, Generate and Scan.",
    examples: ["true → sieges starve the defender (default)", "false → a besieged planet keeps producing"],
  },
  crossingFleets: {
    summary: "Enemy fleets meeting on one route in opposite directions.",
    examples: ["skirmish → they fight in space first (default)", "pass → they fly past each other"],
  },
  cardMode: {
    summary: "Turns on the Command Deck: cards replace Generate.",
    examples: ["off → classic actions", "commandDeck → draw, play and buy cards every round"],
  },
  baseHandSize: {
    summary: "New cards drawn each round; every unplayed card goes to the discard pile first.",
    examples: ["5 → default", "3 → tight choices"],
  },
  cardProductionPerPlanet: {
    summary: "Ordinary production cards (Supply, Assembly Line, Mega Forge, …) per planet per round. Muster, Mercenary Contract and equipment do not count.",
    examples: ["2 → default", "0 → unlimited"],
  },
  capitalProductionRadius: {
    summary: "Route steps around your capital whose planets get passive production. Other planets produce nothing passively.",
    examples: ["1 → default: the capital and its neighbours", "-1 → every own planet produces (old rule)"],
  },
  musterUnits: {
    summary: "Units of one Muster action (1 action, once per planet per round).",
    examples: ["1 → default", "2 → actions turn into units faster"],
  },
  beaconCapitalRadius: {
    summary: "Production Beacon, Capital Boost: how far the capital's network reaches while it lasts.",
    examples: ["2 → default", "3 → a wider boost"],
  },
  beaconOutpostRadius: {
    summary: "Production Beacon, Forward Outpost: radius of the temporary network around the chosen planet.",
    examples: ["1 → default", "0 → only the outpost planet itself"],
  },
  beaconRounds: {
    summary: "Production rounds a Production Beacon lasts, the round it is played in included.",
    examples: ["2 → default", "4 → a longer boost"],
  },
  beaconMaxExtraPlanets: {
    summary: "Most planets a Beacon adds to your network per round (nearest first).",
    examples: ["3 → default", "10 → hardly limited"],
  },
  freeRerollRounds: {
    summary: "Rounds 1 to N give one free market reroll per round. No rerolls at all while Credits expire.",
    examples: ["5 → default", "0 → every reroll costs Credits"],
  },
  rerollCosts: {
    summary: "Prices of the paid market rerolls in one round; the last price repeats. Restarts every round. No rerolls at all while Credits expire.",
    examples: ["2, 4, 8, 16 → default", "1 → every reroll costs 1"],
  },
  victoryCondition: {
    summary: "How the game is won.",
    examples: ["elimination → last player standing (default)", "hill → hold the central Hill planet to score points"],
  },
  hillStartForces: {
    summary: "Neutral defenders on the Hill at the start.",
    examples: ["10 → default", "30 → the Hill takes a long build-up"],
  },
  hillPointsToWin: {
    summary: "Hill points needed to win (1 per round of holding it uncontested).",
    examples: ["5 → short races for the centre", "10 → default"],
  },
  actionBudgetMode: {
    summary: "How many actions a player gets per round.",
    examples: [
      "perPlanet → grows with your empire (default)",
      "fixed → everyone gets Fixed Actions, big empires lose their edge",
      "deck → Base Actions plus one per few planets; card plays cost actions too (Command Deck)",
    ],
  },
  baseActions: {
    summary: "Actions per round with the base + planets budget, before the planet bonus.",
    examples: ["3 → default", "5 → more card plays and moves early on"],
  },
  planetsPerAction: {
    summary: "With the base + planets budget: one more action for every this many planets you own.",
    examples: ["4 → default: 4 planets give 4 actions, 8 give 5", "100 → the budget hardly grows"],
  },
  fixedActions: {
    summary: "Actions per round with the fixed budget.",
    examples: ["3 → default", "6 → more freedom"],
  },
  deepSpace: {
    summary: "Deep Space (DDR-012): planets stay hidden until Survey, Scan or a fleet finds them; fleets fly to any known planet or any point and need supplies off the lanes.",
    examples: ["false → the whole map is known", "true → explore first, then expand"],
  },
  supplyRounds: {
    summary: "Rounds a fleet off the lanes survives in open space without losses.",
    examples: ["0 → losses from the first round in space", "2 → two rounds safe (default)", "5 → long blind flights"],
  },
  showRuler: {
    summary: "Deep Space: a ruler of 1 distance unit (= 1 round of flight) at the map's bottom left, scaled with the zoom. Display only.",
    examples: ["false → no ruler (default)", "true → ruler shown"],
  },
  maxFlightRounds: {
    summary: "Most rounds one Send or Fly order may fly; longer trips go in steps (fly to a point, then on with a Fly order).",
    examples: ["1 → one round per order (default)", "0 → no limit"],
  },
  spaceAttrition: {
    summary: "Share of a fleet lost per round once its supplies are used up; at least 1 unit while above 0, rounded down.",
    examples: ["100 → the whole fleet is lost (default)", "50 → 5 units become 2, then 1, then 0", "0 → never"],
  },
  fleetVision: {
    summary: "Radius in which a fleet finds planets on its way, in distance units (1 = one round of flight, see the ruler on the map).",
    examples: ["0 → fleets find only their target", "0.2 → close to the flight path (default)", "1 → a neighbour distance around"],
  },
  hitRadius: {
    summary: "How close a flight to a point must end to a planet to land on it, in distance units (1 = one round of flight, see the ruler on the map).",
    examples: ["0.15 → about the drawn planet plus a little (default)", "0.3 → twice as forgiving"],
  },
  contactRadius: {
    summary: "Deep Space with Crossing Fleets = skirmish: enemy fleets whose paths come this close during a round (in distance units) fight in open space, flying or waiting.",
    examples: ["0.2 → close passes fight (default)", "0.5 → wider contact"],
  },
  surveyRange: {
    summary: "Range of a Survey (finds planets), in distance units (1 = one round of flight, see the ruler on the map).",
    examples: ["1 → the nearest neighbours", "2 → two steps out (default)"],
  },
  scanRange: {
    summary: "Range of a Scan (planets and their units), in distance units (1 = one round of flight, see the ruler on the map).",
    examples: ["1 → the nearest neighbours", "1.5 → a bit further (default)"],
  },
  scanShowsOwner: {
    summary: "Whether a Scan also shows who owns the scanned planets.",
    examples: ["false → only with the Decoder card (default)", "true → every Scan shows owners"],
  },
  strandedOrderCostsAction: {
    summary: "Whether a new target for a stranded fleet uses an action.",
    examples: ["false → free (default)", "true → costs one action"],
  },
  rangeHints: {
    summary: "Deep Space: show how far a fleet can fly while you drag it and on a clicked fleet.",
    examples: ["true → range rings while dragging (default)", "false → no hints"],
  },
  sectorBonus: {
    summary: "Whoever holds every planet of a sub-sector gets its bonus next round.",
    examples: ["false → off", "true → sub-sectors are worth fighting over"],
  },
  sectorBonusRotation: {
    summary: "How the bonuses change during the game.",
    examples: ["constant → default: each sector keeps its bonus all game", "announce → reshuffled, the next ones shown a round ahead", "surprise → reshuffled, shown when they start"],
  },
  sectorBonusEveryRounds: {
    summary: "Rounds between two reshuffles of the sector bonuses.",
    examples: ["1 → every round", "3 → slow rotation"],
  },
  duelMaxRatio: {
    summary: "Experimental. In a duel, the most enemy units one unit of the smaller side faces.",
    examples: ["1 → strict 1 vs 1", "2 → default, at most 2 vs 1", "5 → big stacks overwhelm"],
  },
  duelTieRule: {
    summary: "Experimental. What an equal roll does in a duel.",
    examples: ["coin → both or neither die (default)", "defender → the defender wins ties", "both → both units die"],
  },
  riskAttackerDice: {
    summary: "Experimental. Most attacker dice per Risk roll.",
    examples: ["3 → default", "4 → attacking is stronger"],
  },
  riskDefenderDice: {
    summary: "Experimental. Most defender dice per Risk roll.",
    examples: ["2 → default", "3 → defending is much stronger"],
  },
  riskDieSides: {
    summary: "Experimental. Sides of the Risk dice.",
    examples: ["6 → default", "12 → the tie rule matters less"],
  },
  riskTieRule: {
    summary: "Experimental. Who wins equal dice in Risk combat.",
    examples: ["defender → default", "attacker → attacking gets easier"],
  },
  marketOffers: {
    summary: "Experimental. Cards offered in your market each round.",
    examples: ["3 → default", "6 → more choice when buying"],
  },
  marketMode: {
    summary: "Where cards are bought: your own market, or one shared trade row with blind bids (DDR-010 §7).",
    examples: ["personal → default, own offers and rerolls", "tradeRow → everyone bids on the same face-up cards"],
  },
  creditsExpire: {
    summary:
      "Credits left after the round's buys are lost, so expensive cards need a deck that makes many Credits in one round. Credits from a sector bonus or a captured capital still arrive for the next round (DDR-010 §10).",
    examples: ["on → default of the Command Deck presets: buy Credit cards to afford the dear ones", "off → Credits are banked"],
  },
  tradeRowSize: {
    summary: "Face-up cards in the shared trade row (only with the trade row).",
    examples: ["5 → default", "3 → fewer cards, more contested bids"],
  },
};

/** One line for a tooltip (title attribute): summary, then the examples. */
export function settingHelpText(field: string): string {
  const help = SETTING_HELP[field];
  if (!help) return "";
  return `${help.summary}\nExamples:\n${help.examples.map((e) => `• ${e}`).join("\n")}`;
}
