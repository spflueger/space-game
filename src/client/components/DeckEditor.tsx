import { useState } from "preact/hooks";
import {
  CARDS,
  DEFAULT_MARKET_DECK,
  DEFAULT_STARTING_DECK,
  MAX_DECK_COUNT,
  MIN_STARTING_DECK,
  deckSize,
  effectText,
  parseDeckImport,
  type DeckCounts,
} from "../../engine/cards.js";

interface DeckEditorProps {
  startingDeck: DeckCounts;
  marketDeck: DeckCounts;
  onChange: (decks: { startingDeck?: Record<string, number>; marketDeck?: Record<string, number> }) => void;
  disabled?: boolean;
}

/**
 * Lobby "Deck setup" (DDR-004 §3, §5): copies of each card in the room's starting deck and market
 * deck, the same for every player. Import accepts {"startingDeck":{…},"marketDeck":{…}} from the
 * card review page; unknown card ids are ignored with a warning.
 */
export function DeckEditor({ startingDeck, marketDeck, onChange, disabled }: DeckEditorProps) {
  const [importText, setImportText] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const step = (deck: "startingDeck" | "marketDeck", id: string, delta: number) => {
    const current = deck === "startingDeck" ? startingDeck : marketDeck;
    const n = Math.max(0, Math.min(MAX_DECK_COUNT, (current[id] ?? 0) + delta));
    onChange({ [deck]: { ...current, [id]: n } });
  };

  const handleImport = () => {
    const r = parseDeckImport(importText);
    if (r.error) {
      setMessage(r.error);
      return;
    }
    onChange({
      ...(r.startingDeck ? { startingDeck: r.startingDeck } : {}),
      ...(r.marketDeck ? { marketDeck: r.marketDeck } : {}),
    });
    setMessage(r.warnings.length > 0 ? `Imported with warnings: ${r.warnings.join("; ")}` : "Deck imported");
  };

  const startTotal = deckSize(startingDeck);
  return (
    <div class="deck-editor" id="deck-editor">
      <table class="deck-table">
        <thead>
          <tr>
            <th>Card</th>
            <th title="Copies in every player's starting deck">Start</th>
            <th title="Copies in every player's own market deck">Market</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(CARDS).map((c) => (
            <tr key={c.id} title={`${c.name} (cost ${c.cost}): ${effectText(c.effects)}`}>
              <td>
                {c.name} <span class="deck-cost">{c.cost}</span>
              </td>
              {(["startingDeck", "marketDeck"] as const).map((deck) => {
                const n = (deck === "startingDeck" ? startingDeck : marketDeck)[c.id] ?? 0;
                return (
                  <td key={deck} class="deck-count">
                    <button type="button" disabled={disabled || n <= 0} onClick={() => step(deck, c.id, -1)} aria-label={`fewer ${c.name}`}>
                      −
                    </button>
                    <span>{n}</span>
                    <button type="button" disabled={disabled || n >= MAX_DECK_COUNT} onClick={() => step(deck, c.id, 1)} aria-label={`more ${c.name}`}>
                      +
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr class="deck-total">
            <td>Total</td>
            <td class={startTotal < MIN_STARTING_DECK ? "deck-too-small" : ""} title={`At least ${MIN_STARTING_DECK} cards`}>
              {startTotal}
            </td>
            <td>{deckSize(marketDeck)}</td>
          </tr>
        </tbody>
      </table>
      <div class="deck-actions">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          disabled={disabled}
          onClick={() => onChange({ startingDeck: { ...DEFAULT_STARTING_DECK }, marketDeck: { ...DEFAULT_MARKET_DECK } })}
        >
          Reset to default
        </button>
      </div>
      <label htmlFor="deck-import">Import deck (JSON)</label>
      <textarea
        id="deck-import"
        rows={3}
        placeholder='{"startingDeck":{"supply":10},"marketDeck":{"courier":3}}'
        value={importText}
        disabled={disabled}
        onInput={(e) => setImportText((e.target as HTMLTextAreaElement).value)}
      />
      <button type="button" class="btn btn-secondary btn-sm" disabled={disabled || importText.trim() === ""} onClick={handleImport}>
        Import deck
      </button>
      {message && <div class="deck-message">{message}</div>}
    </div>
  );
}
