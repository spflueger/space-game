import type { CardPlayMode } from "../types.js";
import { CARD_COLOUR_NAMES, RESOURCE_NAME, cardDef, playEffects, type CardColour } from "./cards.js";
import { cardKeywords, type KeywordHandler } from "./keywords.js";

/**
 * Ally effects (DDR-010 §5): a card may print an Ally bonus (`ally` in the card table). When the
 * player plays another card of the same colour in the same round, the bonus acts once, run through
 * the same keyword hooks as a card's effects (keywords.ts). A keyword that needs a target uses the
 * card's own target for that keyword; a card without it skips that part. Cards without `ally` get
 * nothing: there are no colour defaults.
 */

export interface AllyKeyword {
  handler: KeywordHandler;
  amount: number;
}

/**
 * The Ally keywords a card applies, minus targets the effect played (primary or alternative,
 * DDR-009 §1) lacks.
 */
export function allyKeywords(cardId: string, mode?: CardPlayMode): AllyKeyword[] {
  const def = cardDef(cardId);
  if (!def?.ally) return [];
  const own = new Set(cardKeywords(playEffects(cardId, mode)).map((k) => k.handler.id));
  return cardKeywords(def.ally).filter((k) => !k.handler.target || own.has(k.handler.id));
}

/** One line for the card face, e.g. "Ally: +1 Assault", or "" when the card has no Ally bonus. */
export function allyText(cardId: string): string {
  const parts = allyKeywords(cardId).map(({ handler, amount }) => `+${amount} ${handler.id === "credits" ? RESOURCE_NAME : handler.label}`);
  if (parts.length === 0) return "";
  const def = cardDef(cardId);
  if (def?.allyEach) return `Ally: ${parts.join(", ")} per other ${CARD_COLOUR_NAMES[def.colour]} card`;
  if (def?.allyOtherCards) return `Ally: ${parts.join(", ")} with a non-${def.name} ${CARD_COLOUR_NAMES[def.colour]} card`;
  return `Ally: ${parts.join(", ")}`;
}

/** A card play as the Ally rule needs it. */
export interface AllyPlay {
  cardId: string;
  targets?: Readonly<Record<string, string>>;
  mode?: CardPlayMode;
}

export interface AllyBonus extends AllyKeyword {
  /** Index of the play in `plays` */
  index: number;
  cardId: string;
  colour: CardColour;
  target?: string;
}

/** Every Ally bonus this set of one player's plays triggers, in play order. Pure. */
export function allyBonuses(plays: readonly AllyPlay[]): AllyBonus[] {
  const counts = new Map<CardColour, number>();
  for (const p of plays) {
    const colour = cardDef(p.cardId)?.colour;
    if (colour) counts.set(colour, (counts.get(colour) ?? 0) + 1);
  }
  const result: AllyBonus[] = [];
  plays.forEach((p, index) => {
    const colour = cardDef(p.cardId)?.colour;
    // Another card of the colour: this play and at least one more
    if (!colour || (counts.get(colour) ?? 0) < 2) return;
    // Trade (owner 2026-12-19): copies of the same card do not count as the other card
    if (cardDef(p.cardId)?.allyOtherCards && !plays.some((q) => q.cardId !== p.cardId && cardDef(q.cardId)?.colour === colour)) return;
    // Once, or once per other card of the colour (allyEach, Exchange)
    const times = cardDef(p.cardId)?.allyEach ? counts.get(colour)! - 1 : 1;
    for (const k of allyKeywords(p.cardId, p.mode)) {
      const target = k.handler.target ? p.targets?.[k.handler.id] : undefined;
      if (k.handler.target && !target) continue;
      for (let i = 0; i < times; i++) result.push({ ...k, index, cardId: p.cardId, colour, ...(target ? { target } : {}) });
    }
  });
  return result;
}
