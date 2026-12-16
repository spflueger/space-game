import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { cardArt } from "../cardArt.js";
import { zoomPosition, type Box } from "../cardZoom.js";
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
 * The enlarged card with all details, next to its card and inside the viewport. A hover zoom
 * ignores the pointer; a pinned one has ✕ and closes on a tap outside. From the hand it offers
 * Discard (DDR-004 §3) while the orders are open.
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
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos(
      zoomPosition(zoom.anchor, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight })
    );
  }, [zoom.cardId, zoom.anchor.left, zoom.anchor.top]);

  const card = (
    <div
      ref={ref}
      class={`card-zoom${zoom.pinned ? " card-zoom-pinned" : ""}`}
      style={{ left: `${pos?.left ?? -9999}px`, top: `${pos?.top ?? -9999}px` }}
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
