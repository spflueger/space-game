import { useEffect, useRef, useState } from "preact/hooks";
import { cardDef } from "../../engine/cards.js";
import { CARD_COLOURS, cardEffectLines, type GalleryTab } from "../cardGallery.js";
import { CardArt, CardInfoButton, type CardZoomHandlers } from "./CardZoom.js";
import { CardBubbles } from "./CardBubbles.js";
import { useCardFit } from "../useCardFit.js";
import { startLongPress } from "../longPress.js";

/** Keyword icons of the card tiles. */
const KEYWORD_ICON: Readonly<Record<string, string>> = {
  produce: "⚙",
  assault: "✦",
  credits: "◈",
  draw: "🂠",
  scrap: "♻",
  equip: "🛡",
  gainActions: "⚡",
  ally: "✚",
  reveal: "👁",
  scout: "👁",
  stealth: "🌑",
  hire: "⚔",
  pay: "◈",
  action: "⚡",
  beacon: "📡",
  outpost: "📡",
  category: "▣",
  mode: "➜",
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
      🂠 Cards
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
}: {
  cardId: string;
  count?: number;
  /** A line under the card, e.g. where an equip card lies */
  note?: string;
  /** The enlarged card of the zoom */
  large?: boolean;
  /** Hover / "i" zoom (gallery thumbnails) */
  zoom?: CardZoomHandlers;
}) {
  // One card shape (63:88): the font shrinks, then the card grows, until the text fits
  const ref = useRef<HTMLDivElement>(null);
  useCardFit(ref, `${cardId}|${count}|${note}|${large}`);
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
      onPointerDown={zoom ? (e) => startLongPress(e, (el) => zoom.info(cardId, el, "gallery")) : undefined}
      onContextMenu={zoom ? (e) => e.preventDefault() : undefined}
      onPointerLeave={zoom ? () => zoom.unhover() : undefined}
    >
      <div class="card-art-wrap gallery-art-wrap">
        <CardArt cardId={cardId} class="gallery-card-art" />
        <CardBubbles cardId={cardId} large={large} />
      </div>
      <CardInfoButton cardId={cardId} source="gallery" zoom={zoom} />
      <div class="gallery-card-top">
        <span class="gallery-card-cost" title={`Costs ${def.cost} Credits`}>
          {def.cost}
        </span>
        <span class="gallery-card-name">{def.name}</span>
        {count !== undefined && <span class="gallery-card-count">×{count}</span>}
      </div>
      <ul class="gallery-card-fx">
        {cardEffectLines(cardId).map((l, i) => (
          <li key={`${l.keyword}-${i}`} class={`gallery-card-line-${l.keyword}`}>
            <b>
              {KEYWORD_ICON[l.keyword] ?? "•"} {l.title}
            </b>
            <span class="gallery-card-how">{l.how}</span>
          </li>
        ))}
      </ul>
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
