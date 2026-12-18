import { describe, it, expect } from "vitest";
import { CARDS, DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK } from "../engine/cards.js";
import type { CardsView, PlayerView } from "../engine/view.js";
import { allCardEntries, cardEffectLines, countedEntries, deckEntries, gameGalleryTabs, lobbyGalleryTabs } from "./cardGallery.js";

const cardsView = (extra: Partial<CardsView> = {}): CardsView => ({
  hand: ["supply", "trade", "supply"],
  drawCount: 3,
  discardCount: 1,
  bank: 0,
  offers: ["courier"],
  marketCount: 2,
  handSize: 5,
  extraDraw: 0,
  drawSorted: ["strike", "supply", "supply"],
  discardSorted: ["trade"],
  marketSorted: ["raider", "raider"],
  ...extra,
});

const players = { "player-1": { id: "player-1", name: "Ann", isAlive: true }, "player-2": { id: "player-2", name: "Bo", isAlive: true } };

describe("card gallery (DDR-004)", () => {
  it("counts copies, sorted by name, and drops unknown ids", () => {
    expect(countedEntries(["trade", "supply", "trade", "nope"])).toEqual([
      { cardId: "supply", count: 1 },
      { cardId: "trade", count: 2 },
    ]);
  });

  it("shows the room's decks with their counts in the lobby", () => {
    const tabs = lobbyGalleryTabs(DEFAULT_STARTING_DECK, { ...DEFAULT_MARKET_DECK, megaForge: 0 });
    expect(tabs.map((t) => t.id)).toEqual(["starting", "market", "all"]);
    expect(tabs[0]!.label).toBe("Starting deck (16)");
    expect(tabs[0]!.sections[0]!.entries).toEqual([
      { cardId: "fortify", count: 2 },
      { cardId: "recon", count: 2 },
      { cardId: "recycle", count: 1 },
      { cardId: "stealth", count: 2 },
      { cardId: "strike", count: 2 },
      { cardId: "supply", count: 4 },
      { cardId: "trade", count: 2 },
      // Equip cards come last
      { cardId: "autoFactory", count: 1 },
    ]);
    expect(tabs[1]!.sections[0]!.entries.some((e) => e.cardId === "megaForge")).toBe(false);
    expect(deckEntries({ supply: 2, unknown: 3 })).toEqual([{ cardId: "supply", count: 2 }]);
    expect(allCardEntries()).toHaveLength(Object.keys(CARDS).length);
  });

  it("shows the own piles in a game, the DEV tab only with allCards", () => {
    const view = { cards: cardsView(), players } as unknown as PlayerView;
    const tabs = gameGalleryTabs(view);
    expect(tabs.map((t) => t.id)).toEqual(["hand", "draw", "discard", "equipped", "market", "all"]);
    expect(tabs[0]!.sections[0]!.entries).toEqual([
      { cardId: "supply", count: 2 },
      { cardId: "trade", count: 1 },
    ]);
    expect(tabs[1]!.sections[0]!.entries).toEqual([
      { cardId: "strike", count: 1 },
      { cardId: "supply", count: 2 },
    ]);
    expect(tabs[4]!.sections.map((s) => s.entries)).toEqual([[{ cardId: "courier", count: 1 }], [{ cardId: "raider", count: 2 }]]);

    const dev = gameGalleryTabs({ ...view, allCards: { "player-1": cardsView(), "player-2": cardsView({ hand: ["dreadnought"] }) } } as PlayerView);
    const all = dev.find((t) => t.id === "players")!;
    expect(all.sections.map((s) => s.title)).toEqual([
      "Ann: Hand (3)",
      "Ann: Draw pile (3)",
      "Ann: Discard (1)",
      "Ann: Equipped on planets (out of hand, draw and discard pile)",
      "Bo: Hand (1)",
      "Bo: Draw pile (3)",
      "Bo: Discard (1)",
      "Bo: Equipped on planets (out of hand, draw and discard pile)",
    ]);
    // Without cards (no Command Deck): only all cards
    expect(gameGalleryTabs({ players } as unknown as PlayerView).map((t) => t.id)).toEqual(["all"]);
  });

  it("explains every keyword of a card", () => {
    const lines = cardEffectLines("raider");
    expect(lines.map((l) => [l.label, l.amount])).toEqual([
      ["Permanent", 0],
      ["Assault", 1],
      ["Credits", 1],
      ["Ally", 0],
    ]);
    expect(lines[3]!.title).toBe("Ally: +1 Assault");
    // No Ally bonus, no Ally line (DDR-010 §5)
    expect(cardEffectLines("battleCruiser").map((l) => l.keyword)).toEqual(["category", "produce", "assault"]);
    for (const l of lines) expect(l.how.length).toBeGreaterThan(10);
  });

  it("shows an equip card's effect, lives and rounds, and where it lies (DDR-007)", () => {
    const [category, equip, ally] = cardEffectLines("longRangeScanner");
    expect(category!.label).toBe("Equipment");
    expect(equip!.title).toBe("Equip · lost with the planet · 3 rounds");
    expect(equip!.how).toContain("Scan from this planet reaches 1 route step further");
    expect(ally).toBeUndefined();
    expect(cardEffectLines("laserTower").map((l) => l.keyword)).toEqual(["category", "equip"]);
    const view = {
      cards: { ...cardsView(), equipped: [{ planetId: "p1", cardId: "laserTower", ownerId: "player-1", lives: 3, roundsLeft: 2 }] },
      players,
      planets: { p1: { name: "Vega" } },
    } as unknown as PlayerView;
    const tab = gameGalleryTabs(view).find((t) => t.id === "equipped")!;
    expect(tab.label).toBe("Equipped (1)");
    expect(tab.sections[0]!.entries).toEqual([{ cardId: "laserTower", note: "equipped on Vega · 3 lives · 2 rounds left" }]);
  });
});
