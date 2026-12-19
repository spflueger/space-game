import type { CardPlayMode, GameState, PlayerCards } from "../types.js";
import type { Rng } from "../utils/prng.js";
import { equipText } from "./equip.js";
import { KEYWORDS } from "./keywords.js";

/**
 * Command Deck cards (DDR-004). Cards are DATA: one table of card definitions, and two count
 * tables (the same for every player) for the starting deck and the market deck. The rules only
 * know the keyword handlers (keywords.ts), never a single card, so the list can change freely.
 */

/** Display name of the card resource (DDR-004 §2). The one place to rename it. */
export const RESOURCE_NAME = "Credits";

export type CardColour = "industry" | "military" | "commerce" | "intel";

/** Display names of the card colours (log texts; the client adds its own display colours). */
export const CARD_COLOUR_NAMES: Readonly<Record<CardColour, string>> = Object.freeze({
  industry: "Industry",
  military: "Military",
  commerce: "Commerce",
  intel: "Intel",
});

/**
 * The keyword amounts of a card (DDR-004 §4), keyed by keyword id of a handler in keywords.ts:
 * produce, assault, credits, draw, scrap. Missing keywords are 0.
 */
export type CardEffects = Readonly<Record<string, number | undefined>>;

/**
 * How an equip card is destroyed (DDR-010 §4). A destroyed card leaves the game for good:
 * - `lives`: its lives take the hits on the defender first; destroyed at 0 lives or when the planet is lost
 * - `planetLost`: destroyed only when the planet changes owner
 * - `attacked`: destroyed at the start of the first battle on its planet, before it acts there
 */
export type EquipDestroy = "lives" | "planetLost" | "attacked";

/** The equip data of an equip card (DDR-007 §1, DDR-010 §4): effect handler id (equip.ts), destruction type, lives and rounds. */
export interface EquipSpec {
  effect: string;
  destroy: EquipDestroy;
  /** Hits on the defender it takes first, 2–6; only for destruction type `lives` */
  lives?: number;
  /**
   * Rounds it acts, the round it is played in included; then it goes to the discard pile.
   * Missing: it stays until it is destroyed (owner 2026-12-19, DDR-010 §4).
   */
  rounds?: number;
}

/**
 * Card lifecycle (DDR-009 §9): a permanent card goes to the discard pile after a play and comes
 * back; a consumable leaves the game when played (buy it again); equipment lies on the map while
 * active and then returns to the discard pile.
 */
export type CardCategory = "permanent" | "consumable" | "equipment";

export const CARD_CATEGORY_NAMES: Readonly<Record<CardCategory, string>> = Object.freeze({
  permanent: "Permanent",
  consumable: "Consumable",
  equipment: "Equipment",
});

/** One line per category for card tooltips and the gallery. */
export const CARD_CATEGORY_HELP: Readonly<Record<CardCategory, string>> = Object.freeze({
  permanent: "Permanent: back to your discard pile after a play, so it comes round again.",
  consumable: "Consumable: leaves the game when played. Buy it again for another copy.",
  equipment: "Equipment: installed on the map; it leaves your deck while active and returns to your discard pile when its rounds run out. Destroyed equipment leaves the game.",
});

export interface CardDef {
  id: string;
  name: string;
  /** Price on the market in credits (starting cards: 0) */
  cost: number;
  /** Actions a play of this card uses (DDR-010 §2). Missing: 1 */
  actions?: number;
  colour: CardColour;
  /** The primary effect */
  effects: CardEffects;
  /** The alternative effect (DDR-009 §1): a play uses one or the other, never both */
  secondary?: CardEffects;
  /** Short names of the two effects, e.g. "Capital Boost" / "Forward Outpost" */
  primaryLabel?: string;
  secondaryLabel?: string;
  /** Lifecycle (DDR-009 §9). Missing: equipment for equip cards, else permanent */
  category?: CardCategory;
  /** Equip cards only (keyword `equip`): what lies on the planet (DDR-007 §1) */
  equip?: EquipSpec;
  /**
   * Ally bonus (DDR-010 §5, ally.ts): keyword amounts that act once when another card of this
   * colour is played in the same round. Missing: no bonus.
   */
  ally?: CardEffects;
  /** The Ally bonus acts once per other card of this colour played this round, not once (Exchange) */
  allyEach?: boolean;
  /** The Ally bonus needs another card of this colour that is not a copy of this card (Trade) */
  allyOtherCards?: boolean;
}

/** The card table (DDR-010 §8). Prices and amounts are first drafts; simulations and playtests tune them. */
export const CARDS: Readonly<Record<string, CardDef>> = Object.freeze({
  // Starting cards
  supply: { id: "supply", name: "Supply", cost: 0, colour: "industry", effects: { produce: 2 } },
  // Owner 2026-12-19: +1 Credit; its Ally needs another Commerce card, so Trades alone stay weak
  trade: {
    id: "trade",
    name: "Trade",
    cost: 0,
    actions: 0,
    colour: "commerce",
    effects: { credits: 1 },
    ally: { credits: 1 },
    allyOtherCards: true,
  },
  strike: { id: "strike", name: "Strike", cost: 0, colour: "military", effects: { assault: 1 } },
  // Commerce: Credits and actions
  courier: { id: "courier", name: "Courier", cost: 3, actions: 0, colour: "commerce", effects: { credits: 3 }, ally: { credits: 1 } },
  logisticsHub: { id: "logisticsHub", name: "Logistics Hub", cost: 3, colour: "commerce", effects: { gainActions: 2, draw: 1 } },
  commandCenter: {
    id: "commandCenter",
    name: "Command Center",
    cost: 5,
    colour: "commerce",
    effects: { gainActions: 2, draw: 2, credits: 1 },
  },
  // Owner 2026-12-19: Salvage Yard costs an action (thinning the deck is not free)
  salvageYard: { id: "salvageYard", name: "Salvage Yard", cost: 2, colour: "commerce", effects: { scrap: 1, credits: 1 } },
  // Economy ladder for expiring Credits (DDR-010 §10, owner 2026-12-19)
  taxOffice: { id: "taxOffice", name: "Tax Office", cost: 4, colour: "commerce", effects: { tax: 2 } },
  miningStation: {
    id: "miningStation",
    name: "Mining Station",
    cost: 5,
    colour: "commerce",
    effects: { equip: 1 },
    // Pays at the end of each round for the next one, the install round included (equip.ts); stays until the planet is lost
    equip: { effect: "mine", destroy: "planetLost" },
  },
  exchange: {
    id: "exchange",
    name: "Exchange",
    cost: 6,
    actions: 0,
    colour: "commerce",
    effects: { credits: 4 },
    ally: { credits: 1 },
    allyEach: true,
  },
  vault: { id: "vault", name: "Vault", cost: 3, actions: 0, colour: "commerce", effects: { vault: 3 } },
  // Mercenary Contract (DDR-009 §11): a consumable, outside the card-production limit
  mercenaryContract: {
    id: "mercenaryContract",
    name: "Mercenary Contract",
    cost: 3,
    colour: "commerce",
    category: "consumable",
    effects: { hire: 3 },
  },
  // Intel: scouting and drawing
  // Owner 2026-12-19: no action cost (with one it was worse than the Logistics Hub), price 4
  surveyDrone: { id: "surveyDrone", name: "Survey Drone", cost: 4, actions: 0, colour: "intel", effects: { draw: 2 } },
  // Sabotage: destroys enemy equipment on a planet before the battles (keywords.ts)
  sabotage: { id: "sabotage", name: "Sabotage", cost: 4, colour: "intel", effects: { sabotage: 1 } },
  reconDrone: {
    id: "reconDrone",
    name: "Recon Drone",
    cost: 2,
    actions: 0,
    colour: "intel",
    effects: { reveal: 1 },
    primaryLabel: "Reveal",
    secondary: { stealth: 1 },
    secondaryLabel: "Stealth",
  },
  longRangeScanner: {
    id: "longRangeScanner",
    name: "Long-range Scanner",
    cost: 4,
    colour: "intel",
    effects: { equip: 1 },
    equip: { effect: "scanner", destroy: "planetLost" },
  },
  scoutProbe: { id: "scoutProbe", name: "Scout Probe", cost: 1, actions: 0, colour: "intel", category: "consumable", effects: { reveal: 1 } },
  // Industry: production
  assemblyLine: { id: "assemblyLine", name: "Assembly Line", cost: 3, colour: "industry", effects: { produce: 3 } },
  // Owner 2026-12-19 (balance pass): Produce 5 without Ally at 7 Credits, a Credit-engine reward
  megaForge: { id: "megaForge", name: "Mega Forge", cost: 7, colour: "industry", effects: { produce: 5 } },
  autoFactory: {
    id: "autoFactory",
    name: "Autofactory",
    cost: 5,
    colour: "industry",
    effects: { equip: 1 },
    // 1 unit at once, then 1 in every round until the planet is lost (DDR-009 §8, owner 2026-12-19)
    equip: { effect: "autoFactory", destroy: "planetLost" },
  },
  shipyard: {
    id: "shipyard",
    name: "Shipyard",
    cost: 5,
    colour: "industry",
    effects: { equip: 1 },
    equip: { effect: "shipyard", destroy: "attacked", rounds: 4 },
  },
  // Production Beacon (DDR-009 §7): equipment of the production network, one active per player
  productionBeacon: {
    id: "productionBeacon",
    name: "Production Beacon",
    cost: 4,
    colour: "industry",
    category: "equipment",
    effects: { beacon: 1 },
    primaryLabel: "Capital Boost",
    secondary: { outpost: 1 },
    secondaryLabel: "Forward Outpost",
  },
  // Military: attacks and protection
  raider: { id: "raider", name: "Raider", cost: 3, colour: "military", effects: { assault: 1, credits: 1 }, ally: { assault: 1 } },
  strikeWing: { id: "strikeWing", name: "Strike Wing", cost: 4, colour: "military", effects: { assault: 3 } },
  dreadnought: { id: "dreadnought", name: "Dreadnought", cost: 7, colour: "military", effects: { assault: 5 } },
  // Top tier (owner 2026-12-19): only a Credit engine reaches it while Credits expire
  titan: { id: "titan", name: "Titan", cost: 9, colour: "military", effects: { assault: 7 } },
  planetaryFortress: {
    id: "planetaryFortress",
    name: "Planetary Fortress",
    cost: 8,
    colour: "military",
    effects: { equip: 1 },
    equip: { effect: "laserTower", destroy: "lives", lives: 6, rounds: 5 },
  },
  // Blockade (DDR-011): a failed attack of 3+ units still stops the planet's production next round
  blockade: { id: "blockade", name: "Blockade", cost: 2, colour: "military", effects: { blockade: 1 } },
  shieldGenerator: {
    id: "shieldGenerator",
    name: "Shield Generator",
    cost: 4,
    colour: "military",
    effects: { equip: 1 },
    equip: { effect: "shield", destroy: "lives", lives: 3, rounds: 4 },
  },
  laserTower: {
    id: "laserTower",
    name: "Laser Tower",
    cost: 5,
    colour: "military",
    effects: { equip: 1 },
    equip: { effect: "laserTower", destroy: "lives", lives: 4, rounds: 4 },
  },
  // Decoder (DDR-012 §5): a Scan from the planet this round also shows owners (Deep Space); it
  // only modifies the Scan, which costs the action
  decoder: { id: "decoder", name: "Decoder", cost: 3, actions: 0, colour: "intel", effects: { decoder: 1 } },
} satisfies Record<string, CardDef>);

/** A deck composition: card id → number of copies. */
export type DeckCounts = Readonly<Record<string, number>>;

/**
 * Default starting deck of every player, 12 cards (DDR-010 §8): big and weak on purpose, so
 * scrapping matters. The room's deck is the lobby setting `startingDeck` (GameConfig); this is its default.
 */
export const DEFAULT_STARTING_DECK: DeckCounts = Object.freeze({
  supply: 4,
  trade: 4,
  strike: 4,
});

/**
 * Default market deck (DDR-010 §8), the lobby setting `marketDeck`: 3 copies of each card costing
 * 2–3, 2 of each costing 4–5, 1 of each costing 6 or more, and 1 of each consumable; fewer of the
 * weak cheap cards Recon Drone (2) and Blockade (1). Every player gets an own copy that is used up
 * (personal market).
 */
export const DEFAULT_MARKET_DECK: DeckCounts = Object.freeze({
  courier: 3,
  logisticsHub: 3,
  commandCenter: 2,
  salvageYard: 3,
  taxOffice: 2,
  miningStation: 2,
  exchange: 1,
  vault: 3,
  mercenaryContract: 1,
  surveyDrone: 2,
  sabotage: 2,
  reconDrone: 2,
  longRangeScanner: 2,
  scoutProbe: 1,
  assemblyLine: 3,
  megaForge: 1,
  autoFactory: 2,
  shipyard: 2,
  productionBeacon: 2,
  raider: 3,
  strikeWing: 2,
  dreadnought: 1,
  titan: 1,
  planetaryFortress: 1,
  blockade: 1,
  shieldGenerator: 2,
  laserTower: 2,
  // Deep Space only (DDR-012 §5)
  decoder: 0,
});

/** Market deck of the "Deep Space" preset (DDR-012 §5): the default market plus 2 Decoders. */
export const DEEP_SPACE_MARKET: DeckCounts = Object.freeze({ ...DEFAULT_MARKET_DECK, decoder: 2 });

/** Most copies of one card in a deck setting (validated on the server). */
export const MAX_DECK_COUNT = 20;
/** Smallest starting deck: one full first hand at the default base hand size. */
export const MIN_STARTING_DECK = 5;

/** A count table as a list of card ids, in table order. */
export function deckList(counts: DeckCounts): string[] {
  const list: string[] = [];
  for (const [id, n] of Object.entries(counts)) for (let i = 0; i < n; i++) list.push(id);
  return list;
}

/** The cards the market can offer (count above 0). */
export function marketCardIds(counts: DeckCounts = DEFAULT_MARKET_DECK): string[] {
  return Object.keys(counts).filter((id) => (counts[id] ?? 0) > 0);
}

/** Personal market offers per round (DDR-004 §5). */
export const OFFERS_PER_ROUND = 3;

export function cardDef(cardId: string): CardDef | undefined {
  return Object.prototype.hasOwnProperty.call(CARDS, cardId) ? CARDS[cardId] : undefined;
}

/** A card's lifecycle category (DDR-009 §9). */
export function cardCategory(cardId: string): CardCategory {
  const def = cardDef(cardId);
  if (!def) return "permanent";
  return def.category ?? ((def.effects.equip ?? 0) > 0 ? "equipment" : "permanent");
}

/** The effects a play uses: the primary ones, or the alternative for mode "secondary". */
export function playEffects(cardId: string, mode: CardPlayMode | undefined): CardEffects {
  const def = cardDef(cardId);
  if (!def) return {};
  return mode === "secondary" ? (def.secondary ?? {}) : def.effects;
}

/** Actions a play of the card uses (DDR-010 §2): the card's `actions`, 1 when missing. */
export function cardActionCost(cardId: string): number {
  return cardDef(cardId)?.actions ?? 1;
}

/**
 * The net actions of one play: its action cost minus the actions its effect gives (+Actions,
 * DDR-010 §2). Negative when the play gives more than it uses.
 */
export function playNetActions(cardId: string, mode: CardPlayMode | undefined): number {
  return cardActionCost(cardId) - (playEffects(cardId, mode).gainActions ?? 0);
}

/**
 * Credits one play gives this round (DDR-004 §4, DDR-010 §10): its Credits plus Tax, which pays
 * +1 per `tax` planets owned at the start of the round. Ally bonuses are counted apart (ally.ts).
 */
export function playCredits(effects: CardEffects, ownedPlanets: number): number {
  const tax = effects.tax ?? 0;
  return (effects.credits ?? 0) + (tax > 0 ? Math.floor(Math.max(0, ownedPlanets) / tax) : 0);
}

/** Whether a card has an alternative effect. */
export function hasSecondary(cardId: string): boolean {
  return !!cardDef(cardId)?.secondary;
}

/** Display name of one effect of a card, e.g. "Capital Boost", or "Primary" / "Alternative". */
export function modeLabel(cardId: string, mode: CardPlayMode): string {
  const def = cardDef(cardId);
  if (mode === "secondary") return def?.secondaryLabel ?? "Alternative";
  return def?.primaryLabel ?? "Primary";
}

/** Short effect text, e.g. "Produce 2 · Credits 1". The `equip` keyword is told by cardText. */
export function effectText(effects: CardEffects): string {
  const parts: string[] = [];
  for (const k of KEYWORDS) {
    const n = effects[k.id] ?? 0;
    if (n <= 0 || k.id === "equip") continue;
    if (k.id === "gainActions") parts.push(`+${n} Action${n === 1 ? "" : "s"}`);
    else if (k.id === "tax") parts.push(`+1 ${RESOURCE_NAME} per ${n} planets`);
    else if (k.id === "vault") parts.push(`Keep ${n} ${RESOURCE_NAME}`);
    else parts.push(`${k.id === "credits" ? RESOURCE_NAME : k.label} ${n}`);
  }
  return parts.join(" · ");
}

/** The text of one effect of a card: its keywords, for the equip effect also lives and rounds. */
export function modeText(cardId: string, mode: CardPlayMode = "primary"): string {
  const def = cardDef(cardId);
  if (!def) return "";
  const effects = playEffects(cardId, mode);
  return [effectText(effects), (effects.equip ?? 0) > 0 ? equipText(cardId) : ""].filter((t) => t !== "").join(" · ");
}

/** A card's text: its primary effect, and "or …" its alternative (DDR-009 §1). */
export function cardText(cardId: string): string {
  const def = cardDef(cardId);
  if (!def) return "";
  const primary = modeText(cardId, "primary");
  if (!def.secondary) return primary;
  return `${primary} — or — ${modeText(cardId, "secondary")}`;
}

/** Fisher–Yates shuffle with the seeded rng; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Pick<Rng, "int">): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Consumable cards of a room's market deck, sorted (DDR-009 §10): they restock a player's market
 * deck that has fewer cards left than offer slots, so the market never runs dry.
 */
export function restockCards(market: DeckCounts = DEFAULT_MARKET_DECK): string[] {
  return Object.keys(market)
    .filter((id) => (market[id] ?? 0) > 0 && cardCategory(id) === "consumable")
    .sort();
}

/**
 * New offers from the player's own market deck (DDR-004 §5): this round's unbought offers go back,
 * the market deck is reshuffled and up to `count` offers are drawn from it. When fewer than `count`
 * cards are left, copies of the `restock` cards (consumables, DDR-009 §10) fill the market deck up
 * first, so every slot has an offer; permanent cards stay limited to their copies. Without restock
 * cards an empty market deck gives no offers. Mutates and returns `cards`.
 */
export function renewOffers(cards: PlayerCards, rng: Pick<Rng, "int">, count = OFFERS_PER_ROUND, restock: readonly string[] = []): PlayerCards {
  const pool = [...cards.market, ...cards.offers];
  for (let i = 0; pool.length < count && restock.length > 0; i++) pool.push(restock[i % restock.length]!);
  cards.market = shuffle(pool, rng);
  cards.offers = cards.market.splice(0, count);
  return cards;
}

/**
 * Fills the hand up to `size` from the draw pile, reshuffling the discard pile into a new draw
 * pile when it runs out (DDR-004 §3). Mutates and returns `cards`.
 */
export function refillHand(cards: PlayerCards, size: number, rng: Pick<Rng, "int">): PlayerCards {
  while (cards.hand.length < size) {
    if (cards.draw.length === 0) {
      if (cards.discard.length === 0) break;
      cards.draw = shuffle(cards.discard, rng);
      cards.discard = [];
    }
    cards.hand.push(cards.draw.shift()!);
  }
  return cards;
}

/** A new player's cards: shuffled starting deck, first hand, first offers. */
export function newPlayerCards(
  rng: Pick<Rng, "int">,
  size: number,
  starting: DeckCounts = DEFAULT_STARTING_DECK,
  market: DeckCounts = DEFAULT_MARKET_DECK,
  offers = OFFERS_PER_ROUND
): PlayerCards {
  const cards: PlayerCards = {
    draw: shuffle(deckList(starting), rng),
    hand: [],
    discard: [],
    bank: 0,
    offers: [],
    market: deckList(market),
    extraDraw: 0,
  };
  refillHand(cards, size, rng);
  renewOffers(cards, rng, offers, restockCards(market));
  return cards;
}

/**
 * The refill at the end of a round (DDR-010 §1): every card left in the hand goes to the discard
 * pile, then `draws` new cards plus the Draw extras of this round are drawn. Mutates and returns
 * `cards`; `reshuffled` says whether the discard pile became the new draw pile.
 */
export function endOfRoundRefill(
  cards: PlayerCards,
  draws: number,
  rng: Pick<Rng, "int">
): { cards: PlayerCards; drawn: number; reshuffled: boolean } {
  cards.discard.push(...cards.hand);
  cards.hand = [];
  const extra = Math.max(0, cards.extraDraw);
  cards.extraDraw = 0;
  const discardBefore = cards.discard.length;
  refillHand(cards, Math.max(0, draws) + extra, rng);
  return { cards, drawn: cards.hand.length, reshuffled: cards.discard.length < discardBefore };
}

export function clonePlayerCards(c: PlayerCards): PlayerCards {
  return {
    draw: [...c.draw],
    hand: [...c.hand],
    discard: [...c.discard],
    bank: c.bank,
    offers: [...c.offers],
    market: [...(c.market ?? [])],
    extraDraw: c.extraDraw,
    ...(c.rerolls ? { rerolls: c.rerolls } : {}),
    ...(c.locked && c.locked.length > 0 ? { locked: c.locked.map((o) => ({ ...o, targets: { ...(o.targets ?? {}) } })) } : {}),
  };
}

/**
 * Price of the next market reroll (DDR-009 §10): in rounds 1..freeRerollRounds the first reroll
 * of a round is free; every other reroll is paid along `costs` (the last price repeats). The
 * count restarts each round.
 */
export function rerollCost(round: number, rerollsThisRound: number, freeRerollRounds: number, costs: readonly number[]): number {
  const free = round <= freeRerollRounds ? 1 : 0;
  if (rerollsThisRound < free) return 0;
  const paid = rerollsThisRound - free;
  if (costs.length === 0) return 0;
  return costs[Math.min(paid, costs.length - 1)]!;
}

/** Free rerolls left this round (0 or 1). */
export function freeRerollsLeft(round: number, rerollsThisRound: number, freeRerollRounds: number): number {
  return round <= freeRerollRounds && rerollsThisRound === 0 ? 1 : 0;
}

/** Owned planets of a player in a state, for the hand size. */
export function ownedPlanetCount(state: Pick<GameState, "planets">, playerId: string): number {
  return Object.values(state.planets).filter((p) => p.ownerId === playerId).length;
}

/** Counts of each card id in a list. */
export function countCards(ids: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/** Removes one copy of `cardId` from `list` (in place); false if there is none. */
export function removeOne(list: string[], cardId: string): boolean {
  const i = list.indexOf(cardId);
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}

/**
 * Problems of a deck setting (lobby, validated on the server): known card ids only, integer
 * counts 0–MAX_DECK_COUNT. Returns messages, empty when fine.
 */
export function deckCountsErrors(counts: unknown, label: string): string[] {
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) return [`${label} must be an object of card id → count`];
  const errors: string[] = [];
  for (const [id, n] of Object.entries(counts as Record<string, unknown>)) {
    if (!cardDef(id)) errors.push(`${label}: unknown card '${id}'`);
    else if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX_DECK_COUNT) {
      errors.push(`${label}: count of '${id}' must be an integer 0–${MAX_DECK_COUNT}`);
    }
  }
  return errors;
}

/** Number of cards in a deck setting. */
export function deckSize(counts: DeckCounts): number {
  return Object.values(counts).reduce((a, n) => a + (n > 0 ? n : 0), 0);
}

/**
 * Reads pasted deck JSON of the shape {"startingDeck":{...},"marketDeck":{...}} (from the card
 * review page). Unknown card ids are dropped with a warning; counts are clamped to whole numbers
 * 0–MAX_DECK_COUNT. Either part may be missing.
 */
export function parseDeckImport(text: string): {
  startingDeck?: Record<string, number>;
  marketDeck?: Record<string, number>;
  warnings: string[];
  error?: string;
} {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { warnings: [], error: "Not valid JSON" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { warnings: [], error: "Expected an object" };
  const warnings: string[] = [];
  const read = (key: "startingDeck" | "marketDeck"): Record<string, number> | undefined => {
    const part = (raw as Record<string, unknown>)[key];
    if (part === undefined) return undefined;
    if (!part || typeof part !== "object" || Array.isArray(part)) {
      warnings.push(`${key} is not an object and was ignored`);
      return undefined;
    }
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(part as Record<string, unknown>)) {
      if (!cardDef(id)) {
        warnings.push(`${key}: unknown card '${id}' ignored`);
        continue;
      }
      const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : NaN;
      if (Number.isNaN(v)) {
        warnings.push(`${key}: count of '${id}' is not a number, ignored`);
        continue;
      }
      out[id] = Math.max(0, Math.min(MAX_DECK_COUNT, v));
    }
    return out;
  };
  const startingDeck = read("startingDeck");
  const marketDeck = read("marketDeck");
  if (!startingDeck && !marketDeck) return { warnings, error: "Neither startingDeck nor marketDeck found" };
  return { ...(startingDeck ? { startingDeck } : {}), ...(marketDeck ? { marketDeck } : {}), warnings };
}
