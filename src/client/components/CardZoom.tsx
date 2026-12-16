import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { cardArt } from "../cardArt.js";
import { liftPosition, zoomPosition, type Box } from "../cardZoom.js";
import { GalleryCard } from "./CardGallery.js";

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

/** The small "i" button that opens the zoom on touch screens (hidden where a mouse can hover). */
export function CardInfoButton({ cardId, source, zoom }: { cardId: string; source: ZoomSource; zoom?: CardZoomHandlers }) {
  if (!zoom) return null;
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
  /** Opened by "i" (touch): stays until ✕ or a tap outside; else it follows the hover */
  pinned: boolean;
  source: ZoomSource;
  /** The hand copy it was opened from (its index in the hand), for Discard */
  slot?: number;
}

/**
 * The enlarged card with all details, inside the viewport. A hover zoom lifts the card in place
 * (it grows out of the hovered card, owner feedback 2026-12-16) and ignores the pointer; a pinned
 * one ("i", touch) sits next to its card, has ✕ and closes on a tap outside. From the hand it
 * offers Discard (DDR-004 §3) while the orders are open.
 */
export function CardZoom({
  zoom,
  onClose,
  onDiscard,
}: {
  zoom: CardZoomState;
  onClose: () => void;
  onDiscard?: (cardId: string, slot?: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; from: string } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = { width: el.offsetWidth, height: el.offsetHeight };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const p = zoom.pinned ? zoomPosition(zoom.anchor, size, viewport) : liftPosition(zoom.anchor, size, viewport);
    // The lift starts as the hovered card (its place and size) and grows to the full card
    const a = zoom.anchor;
    const s = Math.min(1, (a.right - a.left) / Math.max(1, size.width));
    const dx = (a.left + a.right) / 2 - (p.left + size.width / 2);
    const dy = (a.top + a.bottom) / 2 - (p.top + size.height / 2);
    setPos({ ...p, from: `translate(${dx}px, ${dy}px) scale(${s})` });
  }, [zoom.cardId, zoom.anchor.left, zoom.anchor.top, zoom.pinned]);

  const card = (
    <div
      ref={ref}
      class={`card-zoom${zoom.pinned ? " card-zoom-pinned" : pos ? " card-zoom-lift" : ""}`}
      style={{ left: `${pos?.left ?? -9999}px`, top: `${pos?.top ?? -9999}px`, "--lift-from": pos?.from ?? "none" } as Record<string, string>}
      role={zoom.pinned ? "dialog" : undefined}
      aria-label="Card details"
      onClick={(e) => e.stopPropagation()}
    >
      <GalleryCard cardId={zoom.cardId} large />
      {zoom.pinned && (
        <div class="card-zoom-actions">
          {zoom.source === "hand" && onDiscard && (
            <button type="button" class="btn btn-secondary btn-sm" onClick={() => onDiscard(zoom.cardId, zoom.slot)}>
              🗑 Discard
            </button>
          )}
          <button type="button" class="btn btn-secondary btn-sm" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
  if (!zoom.pinned) return card;
  return (
    <div class="card-zoom-backdrop" onClick={onClose}>
      {card}
    </div>
  );
}
