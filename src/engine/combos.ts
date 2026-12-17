import type { CardPlayMode } from "../types.js";
import { RESOURCE_NAME, cardDef, playEffects, type CardColour, type CardEffects } from "./cards.js";
import { cardKeywords, type KeywordHandler } from "./keywords.js";

/**
 * Colour combos (DDR-007 §4): when a player plays 2 or more cards of one colour in a round, every
 * played card of that colour applies its combo effect too, once per card. The combo is keyword
 * amounts like a card's effects, run through the same keyword hooks (keywords.ts). A keyword that
 * needs a target uses the card's own target for that keyword; a card without it skips that part.
 */

/** Plays of one colour in one round that trigger its combo. */
export const COMBO_MIN_CARDS = 2;

/** The combo of a colour when the card table gives none (DDR-007 §4). */
export const DEFAULT_COMBOS: Readonly<Record<CardColour, CardEffects>> = Object.freeze({
  military: { assault: 1 },
  industry: { produce: 1 },
  commerce: { credits: 1 },
  intel: { draw: 1 },
});

export interface ComboKeyword {
  handler: KeywordHandler;
  amount: number;
}

/**
 * The combo keywords a card applies: its own `combo` or its colour's default, minus targets the
 * effect played (primary or alternative, DDR-009 §1) lacks.
 */
export function comboKeywords(cardId: string, mode?: CardPlayMode): ComboKeyword[] {
  const def = cardDef(cardId);
  if (!def) return [];
  const own = new Set(cardKeywords(playEffects(cardId, mode)).map((k) => k.handler.id));
  return cardKeywords(def.combo ?? DEFAULT_COMBOS[def.colour]).filter((k) => !k.handler.target || own.has(k.handler.id));
}

/** One line for the card face, e.g. "Combo: +1 Assault", or "" when the card has no combo. */
export function comboText(cardId: string): string {
  const parts = comboKeywords(cardId).map(
    ({ handler, amount }) => `+${amount} ${handler.id === "credits" ? RESOURCE_NAME : handler.label}`
  );
  return parts.length > 0 ? `Combo: ${parts.join(", ")}` : "";
}

/** A card play as the combo rules need it. */
export interface ComboPlay {
  cardId: string;
  targets?: Readonly<Record<string, string>>;
  mode?: CardPlayMode;
}

/** Colours with at least COMBO_MIN_CARDS plays among `plays`, in table order. */
export function comboColours(plays: readonly ComboPlay[]): CardColour[] {
  const counts = new Map<CardColour, number>();
  for (const p of plays) {
    const colour = cardDef(p.cardId)?.colour;
    if (colour) counts.set(colour, (counts.get(colour) ?? 0) + 1);
  }
  return (Object.keys(DEFAULT_COMBOS) as CardColour[]).filter((c) => (counts.get(c) ?? 0) >= COMBO_MIN_CARDS);
}

export interface ComboBonus extends ComboKeyword {
  /** Index of the play in `plays` */
  index: number;
  cardId: string;
  colour: CardColour;
  target?: string;
}

/** Every combo effect this set of one player's plays triggers, in play order. Pure. */
export function comboBonuses(plays: readonly ComboPlay[]): ComboBonus[] {
  const colours = new Set(comboColours(plays));
  const result: ComboBonus[] = [];
  plays.forEach((p, index) => {
    const colour = cardDef(p.cardId)?.colour;
    if (!colour || !colours.has(colour)) return;
    for (const k of comboKeywords(p.cardId, p.mode)) {
      const target = k.handler.target ? p.targets?.[k.handler.id] : undefined;
      if (k.handler.target && !target) continue;
      result.push({ ...k, index, cardId: p.cardId, colour, ...(target ? { target } : {}) });
    }
  });
  return result;
}
