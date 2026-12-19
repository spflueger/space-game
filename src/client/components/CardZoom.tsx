import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { cardArt } from "../cardArt.js";
import { cardBubbles } from "../cards.js";
import { centrePosition, liftPosition, noteLeader, zoomPosition, type Box } from "../cardZoom.js";
import { isTouchInput } from "../inputMode.js";
import { GalleryCard } from "./CardGallery.js";
import { bubbleAccentClass } from "./CardBubbles.js";

/** Where a zoomed card comes from: the hand offers a Discard item. */
export type ZoomSource = "hand" | "market" | "gallery";

/** Hover (mouse) and "i" (touch) handlers of the card zoom, passed to every card. */
export interface CardZoomHandlers {
  hover(cardId: string, el: Element, source: ZoomSource): void;
  unhover(): void;
  info(cardId: string, el: Element, source: ZoomSource): void;
  /** Show the "i" button with a mouse too (the hover zoom is off) */
  infoAlways?: boolean;
}

/** A card's illustration (cardArt.ts), inline SVG from the static table. */
export function CardArt({ cardId, class: extra = "" }: { cardId: string; class?: string }) {
  return <span class={`card-art ${extra}`.trim()} aria-hidden="true" dangerouslySetInnerHTML={{ __html: cardArt(cardId) }} />;
}

/**
 * The small "i" button that opens the zoom with a mouse when the hover zoom is switched off (⚙
 * option). Touch input opens the zoom by a long-press instead (owner 2026-12-19: no "i" on cards).
 */
export function CardInfoButton({ cardId, source, zoom }: { cardId: string; source: ZoomSource; zoom?: CardZoomHandlers }) {
  if (!zoom?.infoAlways || isTouchInput()) return null;
  return (
    <button
      type="button"
      class={`card-info-btn${zoom.infoAlways ? " card-info-btn-always" : ""}`}
      aria-label="Card details"
      title="Card details"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        zoom.info(cardId, (e.currentTarget as Element).parentElement ?? (e.currentTarget as Element), source);
      }}
    >
      i
    </button>
  );
}

export interface CardZoomState {
  cardId: string;
  anchor: Box;
  /** Opened by a long-press (touch) or "i" (mouse, hover zoom off): stays until ✕ or a tap; else it follows the hover */
  pinned: boolean;
  source: ZoomSource;
}

interface Leader {
  kind: string;
  accent: string;
  d: string;
  end: { x: number; y: number };
}

/**
 * The enlarged card with all details, next to its card and inside the viewport. Beside it a compact
 * note per icon bubble, joined to its bubble by a leader line in the bubble's colour that runs
 * around the card, never across it. A hover zoom
 * ignores the pointer; a pinned one has ✕ and closes on a tap outside.
 */
export function CardZoom({
  zoom,
  onClose,
}: {
  zoom: CardZoomState;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const touch = isTouchInput();
  const [pos, setPos] = useState<{ left: number; top: number; from: string } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = { width: el.offsetWidth, height: el.offsetHeight };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const cardWidth = el.querySelector<HTMLElement>(".card-zoom-card")?.offsetWidth ?? size.width;
    // Touch: the middle of the screen; mouse: lifted out of the hovered card, or beside it when pinned
    const p = zoom.pinned
      ? touch
        ? centrePosition(size, viewport)
        : zoomPosition(zoom.anchor, size, viewport)
      : liftPosition(zoom.anchor, size, viewport, cardWidth);
    // The lift starts as the hovered card (its place and size) and grows to the full card
    const a = zoom.anchor;
    const s = Math.min(1, (a.right - a.left) / Math.max(1, cardWidth));
    const dx = (a.left + a.right) / 2 - (p.left + cardWidth / 2);
    const dy = (a.top + a.bottom) / 2 - (p.top + size.height / 2);
    setPos({ ...p, from: `translate(${dx}px, ${dy}px) scale(${s})` });
  }, [zoom.cardId, zoom.anchor.left, zoom.anchor.top, zoom.pinned, touch]);

  // Notes in bubble order (left to right, top to bottom), so the leader lines nest without crossing
  const notes = cardBubbles(zoom.cardId);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const origin = el.getBoundingClientRect();
    const rel = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top };
    };
    const face = el.querySelector(".card-zoom-card .gallery-card");
    if (!face) return;
    const card = rel(face);
    const next: Leader[] = [];
    const items = Array.from(el.querySelectorAll<HTMLElement>(".card-zoom-note"));
    items.forEach((note, slot) => {
      const kind = note.dataset.note ?? "";
      const bubble = el.querySelector(`.card-zoom-card [data-bubble="${kind}"]`);
      if (bubble) next.push({ kind, accent: note.dataset.accent ?? "", ...noteLeader(rel(note), rel(bubble), card, slot, items.length) });
    });
    setLeaders(next);
  }, [zoom.cardId]);

  const card = (
    <div
      ref={ref}
      class={`card-zoom${zoom.pinned ? " card-zoom-pinned" : pos ? " card-zoom-lift" : ""}`}
      style={{ left: `${pos?.left ?? -9999}px`, top: `${pos?.top ?? -9999}px`, "--lift-from": pos?.from ?? "none" } as Record<string, string>}
      role={zoom.pinned ? "dialog" : undefined}
      aria-label="Card details"
      onClick={(e) => {
        e.stopPropagation();
        // Touch: a tap anywhere closes the long-press zoom
        if (zoom.pinned && touch) onClose();
      }}
    >
      <div class="card-zoom-card">
        <GalleryCard cardId={zoom.cardId} large />
        {zoom.pinned && (
          <div class="card-zoom-actions">
            <button type="button" class="btn btn-secondary btn-sm" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </div>
        )}
      </div>
      <ul class="card-zoom-notes" aria-label="Card icons">
        {notes.map((b) => {
          const accent = bubbleAccentClass(zoom.cardId, b);
          return (
            <li key={b.kind} class={`card-zoom-note ${accent}`} data-note={b.kind} data-accent={accent}>
              <span class="card-zoom-note-icon" aria-hidden="true">
                {b.icon}
                {b.label}
              </span>
              <span>{b.short}</span>
            </li>
          );
        })}
      </ul>
      <svg class="card-zoom-leaders" aria-hidden="true">
        {leaders.map((l) => (
          <g key={l.kind} class={l.accent}>
            <path class="card-zoom-leader-under" d={l.d} />
            <path class="card-zoom-leader" d={l.d} />
            <circle class="card-zoom-leader-dot" cx={l.end.x} cy={l.end.y} r={2} />
          </g>
        ))}
      </svg>
    </div>
  );
  if (!zoom.pinned) return card;
  return (
    <div class="card-zoom-backdrop" onClick={onClose}>
      {card}
    </div>
  );
}
