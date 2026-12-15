import type { GameState, PlayerCards } from "../types.js";
import type { Rng } from "../utils/prng.js";

/**
 * Command Deck cards (DDR-004). Cards are DATA: one table of card definitions, the starting deck
 * and the market pool reference card ids. The rules only know the keyword effects (Produce,
 * Assault, Credits, Draw, Scrap), never a single card, so the list can change freely.
 */

/** Display name of the card resource (DDR-004 §2). The one place to rename it. */
export const RESOURCE_NAME = "Credits";

export type CardColour = "industry" | "military" | "commerce" | "intel";

/** The keyword effects of a card (DDR-004 §4). Missing keywords are 0. */
export interface CardEffects {
  /** +N units on an own planet at the production step */
  produce?: number;
  /** N defenders destroyed before the first exchange of a battle the player fights in */
  assault?: number;
  /** +N credits to the bank */
  credits?: number;
  /** N extra cards at the next refill */
  draw?: number;
  /** Remove N cards of the hand from the game (only 1 is supported) */
  scrap?: number;
}

export interface CardDef {
  id: string;
  name: string;
  /** Price on the market in credits (starting cards: 0) */
  cost: number;
  colour: CardColour;
  effects: CardEffects;
}

export const CARDS: Readonly<Record<string, CardDef>> = Object.freeze({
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
} satisfies Record<string, CardDef>);

/** Starting deck, 20 cards (DDR-004 §3). */
export const STARTING_DECK: readonly string[] = Object.freeze([
  ...Array<string>(10).fill("supply"),
  ...Array<string>(6).fill("trade"),
  ...Array<string>(4).fill("strike"),
]);

/** Cards the market offers (unlimited copies, DDR-004 §5). */
export const MARKET_POOL: readonly string[] = Object.freeze([
  "assemblyLine",
  "courier",
  "raider",
  "foundry",
  "strikeWing",
  "recycler",
  "industrialHub",
  "bombardFrigate",
  "surveyDrone",
  "battleCruiser",
  "dreadnought",
  "megaForge",
]);

/** Personal market offers per round (DDR-004 §5). */
export const OFFERS_PER_ROUND = 3;

export function cardDef(cardId: string): CardDef | undefined {
  return Object.prototype.hasOwnProperty.call(CARDS, cardId) ? CARDS[cardId] : undefined;
}

/** Short effect text, e.g. "Produce 2 · Credits 1". */
export function effectText(effects: CardEffects): string {
  const parts: string[] = [];
  if (effects.produce) parts.push(`Produce ${effects.produce}`);
  if (effects.assault) parts.push(`Assault ${effects.assault}`);
  if (effects.credits) parts.push(`${RESOURCE_NAME} ${effects.credits}`);
  if (effects.draw) parts.push(`Draw ${effects.draw}`);
  if (effects.scrap) parts.push(`Scrap ${effects.scrap}`);
  return parts.join(" · ");
}

/**
 * Hand size from the number of owned planets (DDR-004 §3): `base` up to `base` planets, then one
 * more card after 2 more planets, the next after 3 more, then 4, 5, … capped by `max`.
 * With base 5: 1–6 planets → 5, 7 → 6, 10 → 7, 14 → 8, 19 → 9, 25 → 10.
 */
export function handSize(planets: number, base: number, max: number): number {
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

/** Draws `count` offers from the market pool (repeats allowed, unlimited copies). */
export function drawOffers(rng: Pick<Rng, "int">, count = OFFERS_PER_ROUND): string[] {
  const offers: string[] = [];
  for (let i = 0; i < count; i++) offers.push(MARKET_POOL[rng.int(0, MARKET_POOL.length - 1)]!);
  return offers;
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
export function newPlayerCards(rng: Pick<Rng, "int">, size: number): PlayerCards {
  const cards: PlayerCards = {
    draw: shuffle(STARTING_DECK, rng),
    hand: [],
    discard: [],
    bank: 0,
    offers: [],
    extraDraw: 0,
  };
  refillHand(cards, size, rng);
  cards.offers = drawOffers(rng);
  return cards;
}

export function clonePlayerCards(c: PlayerCards): PlayerCards {
  return {
    draw: [...c.draw],
    hand: [...c.hand],
    discard: [...c.discard],
    bank: c.bank,
    offers: [...c.offers],
    extraDraw: c.extraDraw,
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
