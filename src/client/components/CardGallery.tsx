import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cardDef } from "../../engine/cards.js";
import { CARD_COLOURS, cardEffectLines, type GalleryTab } from "../cardGallery.js";
import { CardArt, CardInfoButton, type CardZoomHandlers } from "./CardZoom.js";
import { fitCard } from "../cardFit.js";

/**
 * One card shape (cardFit.ts): measures the card at its fixed 63:88 size and shrinks the font,
 * then grows the card, until the text fits. Sets `--card-fs` and `--card-grow` on the element.
 */
function useCardFit(ref: { current: HTMLElement | null }, key: string, fixed = false) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = (f: number, g: number) => {
      el.style.setProperty("--card-fs", String(f));
      el.style.setProperty("--card-grow", String(g));
    };
    set(1, 1);
    const baseFontPx = parseFloat(getComputedStyle(el).fontSize) || 13;
    const fit = fitCard(
      (f, g) => {
        set(f, g);
        return el.scrollHeight <= el.clientHeight + 1;
      },
      fixed ? { baseFontPx, minFontPx: 7, grow: false } : { baseFontPx }
    );
    set(fit.fontScale, fit.sizeScale);
    el.dataset.fitGrow = String(fit.sizeScale);
  }, [key, fixed]);
}

/**
 * Cards in one row (the bar's large cards) share one size: every card takes the largest growth a
 * card of the row needed (`data-fit-grow`), so they stay alike. Call after the row rendered.
 */
export function equalizeCardRow(row: Element | null): void {
  if (!row) return;
  const cards = Array.from(row.querySelectorAll<HTMLElement>(".gallery-card"));
  const grow = Math.max(1, ...cards.map((c) => Number(c.dataset.fitGrow) || 1));
  for (const c of cards) c.style.setProperty("--card-grow", String(grow));
}

/** Keyword icons of the card tiles. */
const KEYWORD_ICON: Readonly<Record<string, string>> = {
  produce: "⚙",
  assault: "✦",
  credits: "◈",
  draw: "🂠",
  scrap: "♻",
  equip: "🛡",
  combo: "✚",
};

/** Small button that opens the card gallery. */
export function CardsButton({ onClick, class: extra = "" }: { onClick: () => void; class?: string }) {
  return (
    <button
      type="button"
      class={`btn btn-secondary cards-btn ${extra}`.trim()}
      title="Cards: look through the decks"
      aria-label="Cards"
      onClick={onClick}
    >
      🂠<span class="btn-label"> Cards</span>
    </button>
  );
}

/** One card as a full tile: cost coin, name, colour band, effects with how they work. */
export function GalleryCard({
  cardId,
  count,
  note,
  large,
  zoom,
  fixed,
}: {
  cardId: string;
  count?: number;
  /** A line under the card, e.g. where an equip card lies */
  note?: string;
  /** The enlarged card of the zoom */
  large?: boolean;
  /** Hover / "i" zoom (gallery thumbnails) */
  zoom?: CardZoomHandlers;
  /** Keeps the base size and only shrinks the font (the card bar's large cards, owner 2026-12-18) */
  fixed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCardFit(ref, `${cardId}|${count}|${note}`, fixed);
  const def = cardDef(cardId);
  if (!def) return null;
  const colour = CARD_COLOURS[def.colour];
  return (
    <div
      ref={ref}
      class={`gallery-card${large ? " gallery-card-large" : ""}`}
      data-card={cardId}
      style={{ "--c": colour.colour } as Record<string, string>}
      onPointerEnter={zoom ? (e) => e.pointerType === "mouse" && zoom.hover(cardId, e.currentTarget as Element, "gallery") : undefined}
      onPointerLeave={zoom ? () => zoom.unhover() : undefined}
    >
      <CardArt cardId={cardId} class="gallery-card-art" />
      <CardInfoButton cardId={cardId} source="gallery" zoom={zoom} />
      <div class="gallery-card-top">
        <span class="gallery-card-cost" title={`Costs ${def.cost} Credits`}>
          {def.cost}
        </span>
        <span class="gallery-card-name">{def.name}</span>
        {count !== undefined && <span class="gallery-card-count">×{count}</span>}
      </div>
      <ul class="gallery-card-fx">
        {cardEffectLines(cardId).map((l) => (
          <li key={l.keyword}>
            <b>
              {KEYWORD_ICON[l.keyword] ?? "•"} {l.title}
            </b>
            <span class="gallery-card-how">{l.how}</span>
          </li>
        ))}
      </ul>
      <div class="gallery-card-kind">{colour.name}</div>
      {note && <div class="gallery-card-note">{note}</div>}
    </div>
  );
}

/**
 * Scrollable card gallery dialog (DDR-004), with tabs. Rendered at the app root like How to play;
 * closes on ✕, a tap outside or Esc.
 */
export function CardGallery({ tabs, onClose, zoom }: { tabs: GalleryTab[]; onClose: () => void; zoom?: CardZoomHandlers }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const closeRef = useRef<HTMLButtonElement>(null);
  const tab = tabs.find((t) => t.id === active) ?? tabs[0];

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return (
    <div class="howto-backdrop" onClick={onClose}>
      <div
        class="howto-card gallery-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="howto-head">
          <h2 id="gallery-title" class="howto-title">
            Cards
          </h2>
          <button ref={closeRef} type="button" class="btn btn-secondary howto-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div class="gallery-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === tab?.id}
              class={`gallery-tab${t.id === tab?.id ? " gallery-tab-active" : ""}`}
              data-tab={t.id}
              onClick={() => setActive(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div class="howto-body gallery-body" role="tabpanel">
          {tab?.sections.map((s, i) => (
            <section key={`${tab.id}-${i}`} class="gallery-section">
              {s.title && <h3 class="howto-section-title">{s.title}</h3>}
              {s.entries.length === 0 ? (
                <p class="card-empty">{s.empty ?? "No cards"}</p>
              ) : (
                <div class="gallery-grid">
                  {s.entries.map((e, i) => (
                    <GalleryCard key={`${e.cardId}-${i}`} cardId={e.cardId} count={e.count} note={e.note} zoom={zoom} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
