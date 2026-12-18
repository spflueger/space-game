import type { CardsView, PlayerView } from "../engine/view.js";
import {
  CARDS,
  CARD_CATEGORY_HELP,
  CARD_CATEGORY_NAMES,
  cardCategory,
  cardDef,
  countCards,
  modeLabel,
  type CardColour,
  type DeckCounts,
} from "../engine/cards.js";
import { cardKeywords } from "../engine/keywords.js";
import { comboText } from "../engine/combos.js";
import { equipDestroyText, equipEffect } from "../engine/equip.js";

/**
 * The card gallery (DDR-004): a scrollable dialog that shows cards as full tiles. Pure data here,
 * the dialog is components/CardGallery.tsx. In the lobby it shows the room's decks; in a game the
 * player's own piles (draw pile and market deck sorted by name, so their order stays secret).
 */

/** One tile: a card and how many copies (none = the card itself, e.g. "All cards"). */
export interface GalleryEntry {
  cardId: string;
  count?: number;
  /** A line under the tile, e.g. "equipped on Vega · 3 lives · 2 rounds left" */
  note?: string;
}

export interface GallerySection {
  title?: string;
  entries: GalleryEntry[];
  /** Shown when there are no entries */
  empty?: string;
}

export interface GalleryTab {
  id: string;
  label: string;
  sections: GallerySection[];
}

/** Colour group names and colours of the card tiles (as on the card review page). */
export const CARD_COLOURS: Readonly<Record<CardColour, { name: string; colour: string }>> = {
  industry: { name: "Industry", colour: "#46c38a" },
  military: { name: "Military", colour: "#ff6b5e" },
  commerce: { name: "Commerce", colour: "#f2c14e" },
  intel: { name: "Intel", colour: "#6aa7ff" },
};

const cardName = (id: string) => cardDef(id)?.name ?? id;

/** Copies per card, sorted by card name; unknown ids are dropped. */
export function countedEntries(ids: readonly string[]): GalleryEntry[] {
  return [...countCards(ids.filter((id) => cardDef(id))).entries()]
    .map(([cardId, count]) => ({ cardId, count }))
    .sort((a, b) => cardName(a.cardId).localeCompare(cardName(b.cardId)));
}

/** A deck setting (card id → copies) as entries, sorted by cost, then name; 0 copies left out. */
export function deckEntries(counts: DeckCounts): GalleryEntry[] {
  return Object.entries(counts)
    .filter(([id, n]) => n > 0 && cardDef(id))
    .map(([cardId, count]) => ({ cardId, count }))
    .sort((a, b) => cardDef(a.cardId)!.cost - cardDef(b.cardId)!.cost || cardName(a.cardId).localeCompare(cardName(b.cardId)));
}

/** Every card of the card table, by cost, then name. */
export function allCardEntries(): GalleryEntry[] {
  return Object.values(CARDS)
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name))
    .map((c) => ({ cardId: c.id }));
}

const total = (entries: readonly GalleryEntry[]) => entries.reduce((n, e) => n + (e.count ?? 1), 0);

/** Lobby tabs: the room's starting deck and market deck with their counts, and every card. */
export function lobbyGalleryTabs(startingDeck: DeckCounts, marketDeck: DeckCounts): GalleryTab[] {
  const start = deckEntries(startingDeck);
  const market = deckEntries(marketDeck);
  return [
    { id: "starting", label: `Starting deck (${total(start)})`, sections: [{ entries: start, empty: "The starting deck is empty" }] },
    { id: "market", label: `Market deck (${total(market)})`, sections: [{ entries: market, empty: "The market deck is empty" }] },
    { id: "all", label: "All cards", sections: [{ entries: allCardEntries() }] },
  ];
}

/** The own piles of one player's cards, as sections. */
function pileSections(cards: CardsView): GallerySection[] {
  return [
    { title: `Hand (${cards.hand.length})`, entries: countedEntries(cards.hand), empty: "No cards" },
    { title: `Draw pile (${cards.drawSorted.length})`, entries: countedEntries(cards.drawSorted), empty: "Empty" },
    { title: `Discard (${cards.discardSorted.length})`, entries: countedEntries(cards.discardSorted), empty: "Empty" },
  ];
}

/**
 * Game tabs from the player's own view: hand, draw pile (sorted, order secret), discard, own market
 * deck (besides the offers), every card, and in the DEV view every player's piles.
 */
export function gameGalleryTabs(
  view: Pick<PlayerView, "cards" | "allCards" | "players"> & Partial<Pick<PlayerView, "planets">>
): GalleryTab[] {
  const cards = view.cards;
  const tabs: GalleryTab[] = [];
  const planetName = (id: string) => view.planets?.[id]?.name ?? id;
  if (cards) {
    const [hand, draw, discard] = pileSections(cards);
    tabs.push(
      { id: "hand", label: `Hand (${cards.hand.length})`, sections: [{ ...hand!, title: undefined }] },
      {
        id: "draw",
        label: `Draw pile (${cards.drawSorted.length})`,
        sections: [{ ...draw!, title: "Sorted by name: the order stays secret", empty: "Empty: the discard pile is shuffled in at the next refill" }],
      },
      { id: "discard", label: `Discard (${cards.discardSorted.length})`, sections: [{ ...discard!, title: undefined }] },
      {
        id: "equipped",
        label: `Equipped (${cards.equipped?.length ?? 0})`,
        sections: [{ ...equippedSection(cards, planetName), title: "On your planets: out of hand, draw and discard pile" }],
      },
      {
        id: "market",
        label: `My market deck (${cards.marketSorted.length})`,
        sections: [
          { title: "On offer this round", entries: countedEntries(cards.offers), empty: "Nothing on offer" },
          { title: "Still in your market deck (sorted by name)", entries: countedEntries(cards.marketSorted), empty: "Used up" },
        ],
      }
    );
  }
  tabs.push({ id: "all", label: "All cards", sections: [{ entries: allCardEntries() }] });
  if (view.allCards) {
    tabs.push({
      id: "players",
      label: "All players (DEV)",
      sections: Object.keys(view.allCards)
        .sort()
        .flatMap((pId) => {
          const name = view.players[pId]?.name ?? pId;
          return [...pileSections(view.allCards![pId]!), equippedSection(view.allCards![pId]!, planetName)].map((s) => ({
            ...s,
            title: `${name}: ${s.title}`,
          }));
        }),
    });
  }
  return tabs;
}

/**
 * The lines of a card tile: one per keyword with its explanation (an equip card: its effect, lives
 * and rounds), then the colour combo line (DDR-007 §4) if the card has one.
 */
export function cardEffectLines(
  cardId: string
): Array<{ keyword: string; label: string; amount: number; title: string; how: string }> {
  const def = cardDef(cardId);
  if (!def) return [];
  const effectLines = (effects: typeof def.effects) =>
    cardKeywords(effects).map(({ handler, amount }) => {
      const spec = handler.id === "equip" ? def.equip : undefined;
      return {
        keyword: handler.id,
        label: handler.label,
        amount,
        title: spec ? `Equip · ${equipDestroyText(spec)} · ${spec.rounds} rounds` : `${handler.label} ${amount}`,
        how: spec ? `${equipEffect(cardId)?.how ?? ""} ${handler.how(amount)}`.trim() : handler.how(amount),
      };
    });
  const category = cardCategory(cardId);
  const lines = [
    {
      keyword: "category",
      label: CARD_CATEGORY_NAMES[category],
      amount: 0,
      title: CARD_CATEGORY_NAMES[category],
      how: CARD_CATEGORY_HELP[category],
    },
    ...(def.secondary
      ? [{ keyword: "mode", label: modeLabel(cardId, "primary"), amount: 0, title: modeLabel(cardId, "primary"), how: "Choose this effect or the alternative, never both." }]
      : []),
    ...effectLines(def.effects),
  ];
  if (def.secondary) {
    lines.push({
      keyword: "mode",
      label: `or ${modeLabel(cardId, "secondary")}`,
      amount: 0,
      title: `or ${modeLabel(cardId, "secondary")}`,
      how: "The alternative effect: useful when the primary one has no target.",
    });
    lines.push(...effectLines(def.secondary));
  }
  const combo = comboText(cardId);
  if (combo) {
    const colour = CARD_COLOURS[def.colour].name;
    lines.push({
      keyword: "combo",
      label: "Combo",
      amount: 0,
      title: combo,
      how: `When you play 2 or more ${colour} cards in one round, each of them adds this once.`,
    });
  }
  return lines;
}

/** Own equip cards lying on planets, as a gallery section ("equipped on X", DDR-007 §1). */
export function equippedSection(
  cards: Pick<CardsView, "equipped">,
  planetName: (id: string) => string
): GallerySection {
  return {
    title: "Equipped on planets (out of hand, draw and discard pile)",
    entries: (cards.equipped ?? []).map((e) => ({
      cardId: e.cardId,
      note: `equipped on ${planetName(e.planetId)} · ${e.lives > 0 ? `${e.lives} lives · ` : ""}${e.roundsLeft} rounds left`,
    })),
    empty: "No equip cards on planets",
  };
}
