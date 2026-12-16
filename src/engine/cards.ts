import type { GameState, PlayerCards } from "../types.js";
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

/** The equip data of an equip card (DDR-007 §1): effect handler id (equip.ts), lives and rounds. */
export interface EquipSpec {
  effect: string;
  /** Hits on the defender it takes first, 2–6 */
  lives: number;
  /** Rounds it acts, the round it is played in included */
  rounds: number;
}

export interface CardDef {
  id: string;
  name: string;
  /** Price on the market in credits (starting cards: 0) */
  cost: number;
  colour: CardColour;
  effects: CardEffects;
  /** Equip cards only (keyword `equip`): what lies on the planet (DDR-007 §1) */
  equip?: EquipSpec;
  /**
   * Colour combo effect (DDR-007 §4), applied once when 2+ cards of this colour are played in one
   * round. Missing: the colour's default (comboEffects in combos.ts); `{}` = no combo.
   */
  combo?: CardEffects;
  /** ★ versions only (DDR-009 §2): the plain card this one was made from */
  baseId?: string;
}

/**
 * The base cards. Every one without an `equip` and without an own `combo` comes in two versions
 * (DDR-009 §2): the plain card (no combo) and a ★ version with its colour's combo that costs 1 more.
 */
const BASE_CARDS = {
  // Starting cards
  supply: { id: "supply", name: "Supply", cost: 0, colour: "industry", effects: { produce: 1 } },
  trade: { id: "trade", name: "Trade", cost: 0, colour: "commerce", effects: { credits: 1 } },
  strike: { id: "strike", name: "Strike", cost: 0, colour: "military", effects: { assault: 1 } },
  // Market pool, first version (DDR-004 §5)
  assemblyLine: { id: "assemblyLine", name: "Assembly Line", cost: 2, colour: "industry", effects: { produce: 2 } },
  courier: { id: "courier", name: "Courier", cost: 2, colour: "commerce", effects: { credits: 2 } },
  raider: { id: "raider", name: "Raider", cost: 2, colour: "military", effects: { assault: 1, credits: 1 } },
  foundry: { id: "foundry", name: "Foundry", cost: 3, colour: "industry", effects: { produce: 2, credits: 1 } },
  strikeWing: { id: "strikeWing", name: "Strike Wing", cost: 3, colour: "military", effects: { assault: 2 } },
  recycler: { id: "recycler", name: "Recycler", cost: 3, colour: "commerce", effects: { credits: 1, scrap: 1 } },
  industrialHub: { id: "industrialHub", name: "Industrial Hub", cost: 4, colour: "industry", effects: { produce: 3 } },
  bombardFrigate: { id: "bombardFrigate", name: "Bombard Frigate", cost: 4, colour: "military", effects: { assault: 3 } },
  surveyDrone: { id: "surveyDrone", name: "Survey Drone", cost: 4, colour: "intel", effects: { credits: 1, draw: 2 } },
  battleCruiser: { id: "battleCruiser", name: "Battle Cruiser", cost: 5, colour: "military", effects: { assault: 2, produce: 2 } },
  dreadnought: { id: "dreadnought", name: "Dreadnought", cost: 6, colour: "military", effects: { assault: 4 } },
  megaForge: { id: "megaForge", name: "Mega Forge", cost: 6, colour: "industry", effects: { produce: 4 } },
  // Equip cards (DDR-007 §3): market only, 0 copies in the default market deck
  longRangeScanner: {
    id: "longRangeScanner",
    name: "Long-range Scanner",
    cost: 4,
    colour: "intel",
    effects: { equip: 1 },
    equip: { effect: "scanner", lives: 4, rounds: 3 },
  },
  autoFactory: {
    id: "autoFactory",
    name: "Auto Factory",
    cost: 3,
    colour: "industry",
    effects: { equip: 1 },
    equip: { effect: "autoFactory", lives: 3, rounds: 3 },
  },
  laserTower: {
    id: "laserTower",
    name: "Laser Tower",
    cost: 5,
    colour: "military",
    effects: { equip: 1 },
    equip: { effect: "laserTower", lives: 5, rounds: 4 },
  },
  // Decoder (DDR-010 §5): a Scan from the planet this round also shows owners (Deep Space)
  decoder: { id: "decoder", name: "Decoder", cost: 3, colour: "intel", effects: { decoder: 1 }, combo: {} },
  // Blockade (DDR-009 §3): a failed attack of 3+ units stops the planet's production next round
  blockade: { id: "blockade", name: "Blockade", cost: 2, colour: "military", effects: { blockade: 1 }, combo: {} },
} satisfies Record<string, CardDef>;

/** Id suffix of the ★ (combo) version of a card (DDR-009 §2). */
export const COMBO_SUFFIX = "Star";

/** Whether a base card comes in a plain and a ★ version: no equip and no own combo. */
function hasComboVersion(def: CardDef): boolean {
  return def.equip === undefined && def.combo === undefined;
}

function buildCards(base: Record<string, CardDef>): Record<string, CardDef> {
  const all: Record<string, CardDef> = {};
  for (const def of Object.values(base)) {
    if (!hasComboVersion(def)) {
      all[def.id] = def;
      continue;
    }
    // Plain: explicitly no combo. ★: the colour's default combo (combos.ts), 1 credit more.
    all[def.id] = { ...def, combo: {} };
    const starId = `${def.id}${COMBO_SUFFIX}`;
    all[starId] = { ...def, id: starId, name: `${def.name} ★`, cost: def.cost + 1, baseId: def.id };
  }
  return all;
}

export const CARDS: Readonly<Record<string, CardDef>> = Object.freeze(buildCards(BASE_CARDS));

/** The card a ★ version was made from (its art and family), or the card itself. */
export function baseCardId(cardId: string): string {
  return cardDef(cardId)?.baseId ?? cardId;
}

/**
 * A count table split half plain, half ★ (DDR-009 §2): n copies of a card with a ★ version become
 * ceil(n/2) plain and floor(n/2) ★. Cards without a ★ version keep their count.
 */
export function splitComboHalf(counts: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(counts)) {
    const star = `${id}${COMBO_SUFFIX}`;
    if (!CARDS[star]) {
      out[id] = n;
      continue;
    }
    out[id] = Math.ceil(n / 2);
    out[star] = Math.floor(n / 2);
  }
  return out;
}

/** A deck composition: card id → number of copies. */
export type DeckCounts = Readonly<Record<string, number>>;

/**
 * Default starting deck of every player, 20 cards (DDR-004 §3), half plain, half ★ (DDR-009 §2). The room's deck is the lobby
 * setting `startingDeck` (GameConfig); this is its default.
 */
export const DEFAULT_STARTING_DECK: DeckCounts = Object.freeze(splitComboHalf({ supply: 10, trade: 6, strike: 4 }));

/**
 * Default market deck (DDR-004 §5), the lobby setting `marketDeck`: 3 copies of each card costing
 * 2–3, 2 of each costing 4–5, 1 of each costing 6, split half plain, half ★ (DDR-009 §2), and
 * 2 Blockades (DDR-009 §3). Every player gets an own copy that is used up.
 * The equip cards (DDR-007 §3) are listed with 0 copies: the host adds them in the deck setup.
 */
export const DEFAULT_MARKET_DECK: DeckCounts = Object.freeze(splitComboHalf({
  assemblyLine: 3,
  courier: 3,
  raider: 3,
  foundry: 3,
  strikeWing: 3,
  recycler: 3,
  industrialHub: 2,
  bombardFrigate: 2,
  surveyDrone: 2,
  battleCruiser: 2,
  dreadnought: 1,
  megaForge: 1,
  blockade: 2,
  decoder: 0,
  longRangeScanner: 0,
  autoFactory: 0,
  laserTower: 0,
}));

/** Market deck of the "Command Deck" preset (DDR-007 §3): the default plus 1 copy of each equip card. */
export const COMMAND_DECK_MARKET: DeckCounts = Object.freeze({
  ...DEFAULT_MARKET_DECK,
  longRangeScanner: 1,
  autoFactory: 1,
  laserTower: 1,
});

/** Market deck of the "Deep Space" preset (DDR-010 §5): the Command Deck market plus 2 Decoders. */
export const DEEP_SPACE_MARKET: DeckCounts = Object.freeze({ ...COMMAND_DECK_MARKET, decoder: 2 });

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

/** Short effect text, e.g. "Produce 2 · Credits 1". The `equip` keyword is told by cardText. */
export function effectText(effects: CardEffects): string {
  const parts: string[] = [];
  for (const k of KEYWORDS) {
    const n = effects[k.id] ?? 0;
    if (n > 0 && k.id !== "equip") parts.push(`${k.id === "credits" ? RESOURCE_NAME : k.label} ${n}`);
  }
  return parts.join(" · ");
}

/** A card's text: its keywords, or for an equip card its effect, lives and rounds. */
export function cardText(cardId: string): string {
  const def = cardDef(cardId);
  if (!def) return "";
  return [effectText(def.effects), equipText(cardId)].filter((t) => t !== "").join(" · ");
}

/**
 * Hand size from the number of owned planets (DDR-004 §3): `base` up to `base` planets, then one
 * more card after 2 more planets, the next after 3 more, then 4, 5, … capped by `max`.
 * With base 5: 1–6 planets → 5, 7 → 6, 10 → 7, 14 → 8, 19 → 9, 25 → 10.
 * With `steps` (the setting handSizeSteps, DDR-008 §3): `base` plus one card per step reached,
 * capped by `max`; the default steps 7, 10, 14, 19, 25 give the same sizes for base 5.
 */
export function handSize(planets: number, base: number, max: number, steps?: readonly number[]): number {
  if (steps) {
    const size = base + steps.filter((s) => planets >= s).length;
    return Math.min(Math.max(size, base), Math.max(max, base));
  }
  let size = base;
  let threshold = base;
  let gap = 2;
  while (planets >= threshold + gap && size < max) {
    threshold += gap;
    gap++;
    size++;
  }
  return Math.min(Math.max(size, base), Math.max(max, base));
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
 * New offers from the player's own market deck (DDR-004 §5): this round's unbought offers go back,
 * the market deck is reshuffled and up to `count` offers are drawn from it. An empty market deck
 * gives no offers. Mutates and returns `cards`.
 */
export function renewOffers(cards: PlayerCards, rng: Pick<Rng, "int">, count = OFFERS_PER_ROUND): PlayerCards {
  cards.market = shuffle([...cards.market, ...cards.offers], rng);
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
  renewOffers(cards, rng, offers);
  return cards;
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
    ...(c.scrapped ? { scrapped: [...c.scrapped] } : {}),
  };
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
