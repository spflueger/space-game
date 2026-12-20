export interface Planet {
  id: string;
  name: string;
  ownerId: string | null;
  forces: number;
  productionRate: number;
  /** Sector index (0..playerCount-1) for symmetric maps */
  sector?: number;
  /** Normalized coordinate for rendering (e.g. { x, y } in [0, 1] or similar) */
  position?: { x: number; y: number };
  /**
   * Last round in which the planet produces nothing after a conquest (DDR-003 §7). Production and
   * GENERATE are blocked while `round <= productionBlockedUntilRound`.
   */
  productionBlockedUntilRound?: number;
  /**
   * Warp planet: a dead end of the normal route graph, linked to the Warp planets of the same
   * group by Warp routes (map generation, at most 2 per player).
   */
  warp?: true;
  /** Galaxy of a `clusters` map (DDR-014 §1): sector × galaxies per sector + index in the sector */
  galaxy?: number;
}

export interface Route {
  from: string;
  to: string;
  distance: number;
  /**
   * Warp route between two Warp planets. A move over it costs a normal Move action and needs the
   * Warp planet it starts from (the player's own planet). It is not a normal connection: it does not
   * count for dead ends or the capital's production network.
   */
  warp?: true;
  /** One of the `extraRoutes` symmetric route groups added on top of the map's base routes */
  extra?: true;
}

export interface Player {
  id: string;
  name: string;
  isAlive: boolean;
  /** The player's original home planet; kept after it is lost (DDR-003 §9 auto Generate) */
  homePlanetId?: string;
  /** The player gave up (SPEC §3.5 Surrender); `isAlive` is false from then on */
  surrendered?: boolean;
  /**
   * The active capital when it is not the home planet (capital relocation). The capital is
   * `capitalPlanetId ?? homePlanetId`; use `capitalOf` (engine/capital.ts).
   */
  capitalPlanetId?: string;
  /** A pending capital relocation (at most one) */
  capitalRelocation?: CapitalRelocation;
  /**
   * This player's capital has given its one-time capture reward. Tracked by the original capital
   * owner, so recaptures and relocations never pay again.
   */
  capitalRewardClaimed?: true;
}

/** A capital relocation ordered and paid for, waiting for its two full rounds. */
export interface CapitalRelocation {
  /** The planet that becomes the capital */
  planetId: string;
  /** The round the relocation was ordered in */
  orderedRound: number;
  /** The relocation takes effect at the end of this round's resolution (orderedRound + 2) */
  activatesAfterRound: number;
}

/** A point of the map in normalized coordinates, like Planet.position. */
export interface Point {
  x: number;
  y: number;
}

export interface Fleet {
  id: string;
  ownerId: string;
  /** Origin planet id ("" for a stranded fleet that flies on, Deep Space) */
  from: string;
  /** Target planet id; "" while flying to a point (Deep Space, DDR-012 §4) */
  to: string;
  forces: number;
  /** Rounds left until arrival */
  remainingDistance: number;
  /** Stealth card (Command Deck): the fleet bypasses crossing-fleet skirmishes during its transit */
  stealth?: true;
  // Deep Space (DDR-012 §4)
  /** Where the flight started */
  fromPos?: Point;
  /** Where the flight ends (the target planet's position, or the chosen point) */
  toPos?: Point;
  /** Rounds of the whole flight */
  totalRounds?: number;
  /** Supply rounds left; used up at the end of each round in open space */
  supply?: number;
  /** Flying along a shown lane: uses no supplies */
  onLane?: boolean;
  /** Arrived at an empty point and waiting for a new target */
  stranded?: boolean;
  /**
   * Deep Space (DDR-012 §7): Assault carried by the fleet, from cards played on it or on its send;
   * destroys that many defenders before the first exchange where it lands and fights
   */
  assault?: number;
}

export type OrderType =
  | "SEND_FORCES"
  | "GENERATE"
  | "SCAN"
  | "RETREAT"
  | "PLAY_CARD"
  | "BUY_CARD"
  | "MUSTER"
  | "RELOCATE_CAPITAL"
  | "SURVEY"
  | "FLY";

export interface BaseOrder {
  type: OrderType;
  playerId: string;
  planetId: string;
}

export interface SendForcesOrder extends BaseOrder {
  type: "SEND_FORCES";
  /** Target planet; "" with `toPoint` (Deep Space) */
  toPlanetId: string;
  forces: number;
  /** Deep Space (DDR-012 §4): fly to this point of the map instead of a planet */
  toPoint?: Point;
  /**
   * Client-chosen id, unique among the player's orders of the round (e.g. "s1"): a card play
   * targets the fleet this send launches as `send:<tag>` (Deep Space Assault, DDR-012 §7)
   */
  tag?: string;
}

/** Deep Space (DDR-012 §3): finds every planet within `surveyRange` of an own planet. */
export interface SurveyOrder extends BaseOrder {
  type: "SURVEY";
}

/**
 * Deep Space (DDR-012 §4): a new target for an own stranded fleet: a known planet or a point.
 * `planetId` is always "".
 */
export interface FlyOrder extends BaseOrder {
  type: "FLY";
  fleetId: string;
  toPlanetId: string;
  toPoint?: Point;
}

export interface GenerateOrder extends BaseOrder {
  type: "GENERATE";
  /** Added by the engine from an unused action (autoGenerate, DDR-003 §9), never by a player */
  auto?: true;
  /** Units added; set by the engine for a card's Produce effect (DDR-004 §4), else generateBonus */
  amount?: number;
  /** The card whose Produce effect this is (engine only, DDR-004) */
  cardId?: string;
  /** The sub-sector whose production bonus this is (engine only, DDR-006 §7) */
  sectorBonus?: string;
  /** A Muster action (Command Deck, engine only) */
  muster?: true;
}

/**
 * Muster (Command Deck basic action): 1 action, +`musterUnits` units on an own planet, once per
 * planet per round. Independent of the card-production limit.
 */
export interface MusterOrder extends BaseOrder {
  type: "MUSTER";
}

/**
 * Moves the player's capital to `planetId`, an own planet (Command Deck, where Credits exist).
 * Costs `capitalRelocationCost` Credits, no action, and takes effect after two full rounds.
 */
export interface RelocateCapitalOrder extends BaseOrder {
  type: "RELOCATE_CAPITAL";
}

export interface ScanOrder extends BaseOrder {
  type: "SCAN";
}

/**
 * Pulls the player's whole landed force off a contested planet (`planetId`) to a neighbouring
 * planet (DDR-003 §6). A planet that is not the player's is attacked, or occupied if empty.
 */
export interface RetreatOrder extends BaseOrder {
  type: "RETREAT";
  toPlanetId: string;
}

/**
 * Plays one card from the hand (DDR-004 §4). `planetId` repeats the first planet target (or "")
 * so order lists stay keyed by a planet. Each keyword of the card that needs a target gets one in
 * `targets`, keyed by keyword id: `produce` (own planet), `assault` (planet the player fights on),
 * `scrap` (card id in the hand).
 */
export interface PlayCardOrder extends BaseOrder {
  type: "PLAY_CARD";
  cardId: string;
  targets?: Record<string, string>;
  /** Which effect of a two-effect card is used: never both (default "primary") */
  mode?: CardPlayMode;
  /**
   * Set by the engine only: the play was resolved at once while planning (a Draw play, DDR-010 §3)
   * and cannot be undone; its card already left the hand. Never accepted from a client.
   */
  locked?: boolean;
}

/** The effect of a card that a play uses: its primary effect or its alternative. */
export type CardPlayMode = "primary" | "secondary";

/**
 * Buys one of the player's market offers (DDR-004 §5). `planetId` is always "". In the trade row
 * (DDR-010 §7) a buy of a row card names its `slot` and carries a blind `bid` (≥ the printed cost,
 * missing = the cost); a buy without a slot is an always-available consumable at its price.
 */
export interface BuyCardOrder extends BaseOrder {
  type: "BUY_CARD";
  cardId: string;
  /** Trade row only: index of the row card at the start of the round */
  slot?: number;
  /** Trade row only: the blind bid in Credits */
  bid?: number;
}

export type Order =
  | SendForcesOrder
  | GenerateOrder
  | ScanOrder
  | RetreatOrder
  | PlayCardOrder
  | BuyCardOrder
  | MusterOrder
  | RelocateCapitalOrder
  | SurveyOrder
  | FlyOrder;

export interface TurnEvent {
  type: string;
  round: number;
  description: string;
  playerId?: string;
  planetId?: string;
  data?: Record<string, unknown>;
}

export interface PlanetIntel {
  /** Round when this intel was gathered */
  round: number;
  /** Observed forces count */
  forces: number;
  /** Observed ownerId (or null for neutral) */
  ownerId: string | null;
  /**
   * How the intel was gathered. A `scan` is live: while it is active the view shows the planet's
   * current forces and owner, not the values stored here. `combat` (and legacy intel without a
   * source) is a snapshot of the round it was gathered.
   */
  source?: "scan" | "combat";
  /** Deep Space (DDR-012 §3): false when the intel shows units but not the owner */
  ownerSeen?: boolean;
}

/** A remembered planet owner without forces (SPEC §3.4, last known owner). */
export interface OwnerIntel {
  /** Round when the owner was observed */
  round: number;
  /** Observed ownerId (or null for neutral) */
  ownerId: string | null;
}

export interface ScanIntel {
  /** Round when this intel was gathered or refreshed */
  round: number;
  /** Map of planetId to observed forces */
  planetForces: Record<string, number>;
  /** Detailed per-planet intel including observation round and owner */
  planets?: Record<string, PlanetIntel>;
  /**
   * Last known owner of planets without active intel: left behind when scan or combat intel
   * expires, or when the player loses the planet in combat. Never expires: it is only replaced by
   * newer intel on that planet (scan, attack, losing it) or dropped when the planet is the
   * player's again.
   */
  lastKnownOwners?: Record<string, OwnerIntel>;
  /**
   * Equipment last seen on planets without active intel (DDR-010 §4, owner 2026-12-19): left
   * behind when a live scan of a planet with equipment expires. Replaced by the next scan of the
   * planet, dropped when the planet is the player's again or the player loses it.
   */
  lastKnownEquipment?: Record<string, LastSeenEquipment>;
}

/** An equip card as a scan last saw it (ScanIntel.lastKnownEquipment). */
export interface LastSeenEquipment {
  /** Round the scan last showed it */
  round: number;
  cardId: string;
  ownerId: string;
  lives: number;
  roundsLeft?: number;
}

/** A siege on one planet: the attackers' landed units, kept between rounds (DDR-003 §4). */
export interface Siege {
  /** Landed attacker units per player */
  landed: Record<string, number>;
  /** Attacker colours in the order they take turns (random start, DDR-003 §5) */
  rotation: string[];
  /** Index into `rotation` of the colour that starts the next exchange */
  nextStart: number;
}

/** One player's cards in the Command Deck mode (DDR-004 §3). Hidden data: owner (and DEV) only. */
export interface PlayerCards {
  /** Draw pile, top card first (card ids of the card table) */
  draw: string[];
  hand: string[];
  discard: string[];
  /** Banked credits */
  bank: number;
  /** This round's personal market offers (card ids), drawn from `market` */
  offers: string[];
  /**
   * The player's own copy of the room's market deck (DDR-004 §5), shuffled; it is used up:
   * bought cards leave it, unbought offers go back each round
   */
  market: string[];
  /** Extra cards for the next refill (Draw and Cycle effects) */
  extraDraw: number;
  /** Market rerolls made in the current round (reset at the refill) */
  rerolls?: number;
  /** This round's plays resolved at once (Draw plays, DDR-010 §3): locked, their cards out of the hand */
  locked?: PlayCardOrder[];
}

/**
 * The shared trade row (DDR-010 §7). The deck order is hidden data; the row is public.
 */
export interface TradeRow {
  /** Trade deck, top card first */
  deck: string[];
  /** Face-up cards, oldest first; a new card joins at the end */
  row: string[];
}

/**
 * An active Production Beacon (Command Deck equipment, one per player). Out of the owner's hand,
 * draw and discard pile while active; back to the discard pile when it expires.
 */
export interface Beacon {
  cardId: string;
  /** Capital Boost widens the capital's network; Forward Outpost adds a network around `planetId` */
  mode: "capital" | "outpost";
  /** The planet the network is centred on (the capital for Capital Boost) */
  planetId: string;
  /** Production rounds it still acts, this round included */
  roundsLeft: number;
}

/** A named group of 3–5 neighbouring planets of one player's sector, or the Core (DDR-006). */
export interface SubSector {
  id: string;
  name: string;
  /** Short mark (A, B, C, …) that starts its planets' names ("A1"); the Core has none */
  letter?: string;
  planetIds: string[];
  /** Bonus tier 1–3 on a `clusters` map (DDR-014 §3): N × the sector's numeric bonus */
  tier?: 1 | 2 | 3;
}

/**
 * Sector bonuses (DDR-006 §7–§10). Public, except `next` in the "surprise" rotation, which stays on
 * the server until it is current.
 */
export interface SectorBonusState {
  /** Bonus id (sectorBonus.ts) per sub-sector id for the current round */
  current: Record<string, string>;
  /** The assignment from `nextChangeRound` on (rotations "announce" and "surprise" only) */
  next?: Record<string, string>;
  /** First round of the next assignment */
  nextChangeRound?: number;
  /** Player holding each held sub-sector, decided at the end of the previous round */
  holders: Record<string, string>;
}

/** King of the Hill (DDR-005 §2). Public. */
export interface HillState {
  planetId: string;
  /** Points per player */
  points: Record<string, number>;
}

export interface GameState {
  round: number;
  /** Legacy turn field for backwards compatibility, mirrors round */
  turn?: number;
  planets: Record<string, Planet>;
  routes: Route[];
  players: Record<string, Player>;
  fleets: Fleet[];
  /** Intel visible to each player for the current round (keyed by playerId) */
  scanIntel: Record<string, ScanIntel>;
  winnerId?: string | null;
  isGameOver?: boolean;
  /** Contested planets by planet id (DDR-003 §4). Hidden data: only involved players see a siege. */
  sieges?: Record<string, Siege>;
  /** Command Deck cards per player (DDR-004). Hidden data: each player sees only their own. */
  cards?: Record<string, PlayerCards>;
  /** The shared trade row of `marketMode: tradeRow` (DDR-010 §7) */
  tradeRow?: TradeRow;
  /** King of the Hill (DDR-005 §2) */
  hill?: HillState;
  /** Named sub-sectors of the map (DDR-006), public map structure */
  subSectors?: SubSector[];
  /** Sector bonuses (DDR-006 §7), when the lobby setting is on */
  sectorBonus?: SectorBonusState;
  /**
   * Equip cards lying on planets, by planet id (DDR-007 §1). Hidden data: a player sees the
   * equipment of a planet only where the planet's forces are live-visible (getPlayerView).
   */
  equipment?: Record<string, Equipment>;
  /** Active Production Beacons by player id (Command Deck). Hidden data: owner (and DEV) only. */
  beacons?: Record<string, Beacon>;
  /** Deep Space (DDR-012 §2): distance unit and planet hit radius, in normalized coordinates */
  space?: SpaceGeometry;
  /** Deep Space (DDR-012 §3): planets each player has found (sorted ids). Hidden data. */
  discovered?: Record<string, string[]>;
  /** Deep Space: enemy fleets each player saw at the end of the last round (DDR-012 §3) */
  spottedFleets?: Record<string, SpottedFleet[]>;
}

/** Deep Space distances (DDR-012 §2), fixed for a game. */
/**
 * Deep Space (DDR-012 §3): an enemy fleet a player saw in open space at the end of a round, by
 * Scan (units, owner only if the scan shows owners), Survey or own fleet vision (no units, no owner).
 */
export interface SpottedFleet {
  id: string;
  ownerId: string | null;
  at: Point;
  forces: number | null;
  stranded: boolean;
}

export interface SpaceGeometry {
  /** One distance unit: the median route length */
  unit: number;
  /** A planet's hit radius */
  hitRadius: number;
  /** Distance from the map centre to the outermost planet (the client's fixed map scale) */
  mapRadius: number;
}

/** An equip card on a planet (DDR-007 §1): out of its owner's hand, draw and discard pile. */
export interface Equipment {
  cardId: string;
  /** The player who played it; it acts only while this player owns the planet */
  ownerId: string;
  /** Hits on the defender it still takes before the defending units (DDR-007 §2) */
  lives: number;
  /**
   * Rounds it still acts, this round included; it leaves at the end of the round it reaches 0.
   * Missing: it stays until it is destroyed (an equip card without `rounds`, DDR-010 §4).
   */
  roundsLeft?: number;
}

/**
 * One resolved round of the full game history (DEV mode only, SPEC §3.7). Holds hidden data:
 * never send it to a client outside the gated history endpoint.
 */
export interface RoundRecord {
  round: number;
  /** Full, unfiltered game state at the start of the round (deep copy) */
  stateBefore: GameState;
  /** Orders handed to the engine per player, as submitted (bots and away players included) */
  orders: Record<string, Order[]>;
  /** Every event of the round, unfiltered */
  events: TurnEvent[];
  /**
   * Players whose surrender took effect at the start of this round (SPEC §3.5). `stateBefore` is
   * the state after their surrender, so `resolveTurn(stateBefore, orders, config)` replays the round.
   */
  surrendered?: string[];
}
