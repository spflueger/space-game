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

/** The equip data of an equip card (DDR-007 §1): effect handler id (equip.ts), lives and rounds. */
export interface EquipSpec {
  effect: string;
  /** Hits on the defender it takes first, 2–6 */
  lives: number;
  /** Rounds it acts, the round it is played in included */
  rounds: number;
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
  equipment: "Equipment: installed on the map; it leaves your deck while active and returns to your discard pile when it ends.",
});

export interface CardDef {
  id: string;
  name: string;
  /** Price on the market in credits (starting cards: 0) */
  cost: number;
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
   * Colour combo effect (DDR-007 §4), applied once when 2+ cards of this colour are played in one
   * round. Missing: the colour's default (comboEffects in combos.ts); `{}` = no combo.
   */
  combo?: CardEffects;
}

export const CARDS: Readonly<Record<string, CardDef>> = Object.freeze({
  // Starting cards (DDR-009 §1): each has a primary effect and an alternative
  supply: { id: "supply", name: "Supply", cost: 0, colour: "industry", effects: { produce: 2 }, secondary: { credits: 1 } },
  trade: { id: "trade", name: "Trade", cost: 0, colour: "commerce", effects: { credits: 2 }, secondary: { credits: 1, cycle: 1 } },
  recycle: { id: "recycle", name: "Recycle", cost: 0, colour: "commerce", effects: { scrap: 1, draw: 1 }, secondary: { scrapSelf: 1, draw: 1 } },
  recon: { id: "recon", name: "Recon", cost: 0, colour: "intel", effects: { reveal: 1 }, secondary: { cycle: 1 } },
  stealth: { id: "stealth", name: "Stealth", cost: 0, colour: "intel", effects: { stealth: 1 }, secondary: { scout: 1 } },
  strike: { id: "strike", name: "Strike", cost: 0, colour: "military", effects: { assault: 1 }, secondary: { produce: 1 } },
  fortify: { id: "fortify", name: "Fortify", cost: 0, colour: "military", effects: { fortify: 2 }, secondary: { produce: 1 } },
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
    name: "Autofactory",
    cost: 3,
    colour: "industry",
    effects: { equip: 1 },
    // Rounds count the install round: 1 unit at once, then 1 in each of the next 3 rounds (DDR-009 §8)
    equip: { effect: "autoFactory", lives: 3, rounds: 4 },
    secondary: { scrapSelf: 1, produce: 2 },
    secondaryLabel: "Scrap to produce",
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
  // Mercenary Contract (DDR-009 §11): a consumable Credit sink, outside the card-production limit
  mercenaryContract: {
    id: "mercenaryContract",
    name: "Mercenary Contract",
    cost: 2,
    colour: "commerce",
    category: "consumable",
    effects: { action: 1, pay: 4, hire: 3 },
  },
  laserTower: {
    id: "laserTower",
    name: "Laser Tower",
    cost: 5,
    colour: "military",
    effects: { equip: 1 },
    equip: { effect: "laserTower", lives: 5, rounds: 4 },
  },
} satisfies Record<string, CardDef>);

/** A deck composition: card id → number of copies. */
export type DeckCounts = Readonly<Record<string, number>>;

/**
 * Default starting deck of every player, 16 cards (DDR-009 §1). The room's deck is the lobby
 * setting `startingDeck` (GameConfig); this is its default.
 */
export const DEFAULT_STARTING_DECK: DeckCounts = Object.freeze({
  supply: 4,
  autoFactory: 1,
  trade: 2,
  recycle: 1,
  recon: 2,
  stealth: 2,
  strike: 2,
  fortify: 2,
});

/** The first hand holds at least one of this card when the starting deck has it (DDR-009 §3). */
export const GUARANTEED_FIRST_HAND_CARD = "supply";

/**
 * Default market deck (DDR-004 §5), the lobby setting `marketDeck`: 3 copies of each card costing
 * 2–3, 2 of each costing 4–5, 1 of each costing 6. Every player gets an own copy that is used up.
 * The equip cards (DDR-007 §3) are listed with 0 copies: the host adds them in the deck setup.
 */
export const DEFAULT_MARKET_DECK: DeckCounts = Object.freeze({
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
  productionBeacon: 2,
  mercenaryContract: 1,
  longRangeScanner: 0,
  autoFactory: 0,
  laserTower: 0,
});

/** Market deck of the "Command Deck" preset (DDR-007 §3): the default plus 1 copy of each equip card. */
export const COMMAND_DECK_MARKET: DeckCounts = Object.freeze({
  ...DEFAULT_MARKET_DECK,
  longRangeScanner: 1,
  autoFactory: 1,
  laserTower: 1,
});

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
    if (n > 0 && k.id !== "equip") parts.push(`${k.id === "credits" ? RESOURCE_NAME : k.label} ${n}`);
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
  guaranteeFirstHandCard(cards);
  renewOffers(cards, rng, offers, restockCards(market));
  return cards;
}

/**
 * Makes sure the first hand holds a GUARANTEED_FIRST_HAND_CARD (DDR-009 §3) when the deck has one:
 * the first such card of the draw pile swaps places with the last hand card. Deterministic.
 */
export function guaranteeFirstHandCard(cards: PlayerCards, cardId = GUARANTEED_FIRST_HAND_CARD): PlayerCards {
  if (cards.hand.length === 0 || cards.hand.includes(cardId)) return cards;
  const i = cards.draw.indexOf(cardId);
  if (i < 0) return cards;
  const last = cards.hand.length - 1;
  [cards.hand[last], cards.draw[i]] = [cards.draw[i]!, cards.hand[last]!];
  return cards;
}

/**
 * The refill of the Command Deck hand management (DDR-009 §3), at the end of a round. `kept` are
 * the hand cards the player keeps (at most `maxRetained`, in hand order); every other card still
 * in the hand goes to the discard pile. Then `draws` new cards are drawn, but the normal hand stops
 * at `maxHand`; Draw/Cycle extras (`extraDraw`, at most `maxExtra`) come on top. Cards are never
 * lost: what is not drawn stays in the draw pile. Mutates and returns `cards`.
 */
export function endOfRoundHand(
  cards: PlayerCards,
  kept: readonly string[],
  opts: { draws: number; maxHand: number; maxRetained: number; maxExtra: number },
  rng: Pick<Rng, "int">
): { cards: PlayerCards; drawn: number; reshuffled: boolean } {
  const keep: string[] = [];
  const rest = [...cards.hand];
  for (const id of kept) {
    if (keep.length >= opts.maxRetained) break;
    const i = rest.indexOf(id);
    if (i < 0) continue;
    keep.push(id);
    rest.splice(i, 1);
  }
  cards.discard.push(...rest);
  cards.hand = keep;
  const normal = Math.max(0, Math.min(opts.draws, opts.maxHand - keep.length));
  const extra = Math.max(0, Math.min(cards.extraDraw, opts.maxExtra));
  cards.extraDraw = 0;
  const before = cards.hand.length;
  const discardBefore = cards.discard.length;
  refillHand(cards, before + normal + extra, rng);
  return { cards, drawn: cards.hand.length - before, reshuffled: cards.discard.length < discardBefore };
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
