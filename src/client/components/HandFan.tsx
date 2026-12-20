import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { CARD_RATIO } from "../cardFit.js";
import { decisionPlacement, fanLayout, fanSwipeOffset, isFanSwipe, revealOffset } from "../handFan.js";

/** Width of a hand card when the CSS gives none (`--fan-card-w`), px. */
const DEFAULT_CARD_W = 92;

export interface HandFanItem {
  key: string;
  node: ComponentChildren;
}

/**
 * The hand as a fan (DDR-013 §5): positions from `fanLayout`, measured against the fan's width.
 * The fan shows about the top half of each card; the selected card is lifted out, fully visible.
 * A hand too large to stay readable shows a window of cards: a sideways swipe, the mouse wheel or
 * a tap on a stacked card moves it. `data-swipe` tells the card drag (App.tsx) that a sideways
 * press on this fan is a swipe, not a drag to the map.
 */
export function HandFan({
  items,
  selected,
  slots,
  decision,
}: {
  items: readonly HandFanItem[];
  /** Index in `items` of the selected card, or null */
  selected: number | null;
  /** Cards the card bar makes room for (`fanSlots`): its width does not change as cards are played */
  slots?: number;
  /** A choice or confirm step of the selected card: shown just above it, not covered by it */
  decision?: ComponentChildren;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, cardWidth: DEFAULT_CARD_W });
  const [offset, setOffset] = useState(0);
  /** A swipe just ended: the click that follows it must not select a card */
  const swipedRef = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const cardWidth = parseFloat(getComputedStyle(el).getPropertyValue("--fan-card-w")) || DEFAULT_CARD_W;
      const width = el.clientWidth;
      setSize((prev) => (prev.width === width && prev.cardWidth === cardWidth ? prev : { width, cardWidth }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cardHeight = size.cardWidth * CARD_RATIO;
  const layout = fanLayout({ count: items.length, width: size.width, cardWidth: size.cardWidth, cardHeight, selected, offset });
  const canSwipe = layout.maxOffset > 0;
  const lifted = selected !== null ? layout.cards[selected] : undefined;
  const showDecision = decision !== undefined && decision !== null && lifted !== undefined;
  // The decision bar's size, so it stays inside the fan and the phone sheet makes room for it
  const decisionRef = useRef<HTMLDivElement>(null);
  const [decisionBox, setDecisionBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = decisionRef.current;
    if (!el) return;
    const measure = () =>
      setDecisionBox((prev) =>
        prev.width === el.offsetWidth && prev.height === el.offsetHeight ? prev : { width: el.offsetWidth, height: el.offsetHeight }
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showDecision]);
  const decisionPos = showDecision ? decisionPlacement(lifted.x, lifted.y, size.width, decisionBox) : null;
  const windowSize = layout.cards.filter((c) => c.inWindow && !c.selected).length;

  const onPointerDown = (evt: PointerEvent) => {
    if (!canSwipe || evt.button > 0) return;
    const startX = evt.clientX;
    const startY = evt.clientY;
    const startOffset = layout.offset;
    const { step, maxOffset } = layout;
    const pointerId = evt.pointerId;
    let swiping = false;
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      if (!swiping && !isFanSwipe(dx, e.clientY - startY, true)) return;
      swiping = true;
      setOffset(fanSwipeOffset(startOffset, dx, step, maxOffset));
    };
    const onEnd = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (swiping) {
        swipedRef.current = true;
        window.setTimeout(() => (swipedRef.current = false), 0);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };

  const onWheel = (evt: WheelEvent) => {
    if (!canSwipe) return;
    const delta = Math.abs(evt.deltaX) > Math.abs(evt.deltaY) ? evt.deltaX : evt.deltaY;
    if (delta === 0) return;
    evt.preventDefault();
    setOffset(Math.min(layout.maxOffset, Math.max(0, layout.offset + Math.sign(delta))));
  };

  return (
    <div
      class={`hand-fan${canSwipe ? " can-swipe" : ""}`}
      ref={ref}
      id="hand-fan"
      data-swipe={canSwipe ? "" : undefined}
      style={
        {
          ...(slots ? { "--hand-slots": String(Math.max(1, slots)) } : {}),
          ...(decisionPos ? { "--fan-reserve": `${decisionPos.reserve}px` } : {}),
        } as Record<string, string>
      }
      onPointerDown={onPointerDown}
      onWheel={onWheel}
      onClickCapture={(evt) => {
        if (!swipedRef.current) return;
        evt.stopPropagation();
        evt.preventDefault();
      }}
    >
      {items.map((item, i) => {
        const c = layout.cards[i];
        if (!c) return null;
        // Position among the fanned cards (the selected one is not in the fan)
        const pos = selected !== null && i > selected ? i - 1 : i;
        return (
          <span
            key={item.key}
            class={`fan-slot${c.selected ? " is-selected" : ""}${c.inWindow ? "" : " is-stacked"}`}
            style={
              {
                "--fx": `${c.x - size.cardWidth / 2}px`,
                "--fy": `${c.y}px`,
                "--fr": `${c.rotate}deg`,
                zIndex: c.z,
              } as Record<string, string | number>
            }
            onClickCapture={
              c.inWindow
                ? undefined
                : (evt) => {
                    // A stacked card is brought into view first, not selected
                    evt.stopPropagation();
                    evt.preventDefault();
                    setOffset(revealOffset(pos, layout.offset, windowSize, layout.maxOffset));
                  }
            }
          >
            {item.node}
          </span>
        );
      })}
      {decisionPos && (
        <div
          class="fan-decision"
          ref={decisionRef}
          style={{ left: `${decisionPos.left}px`, top: `${decisionPos.top}px` }}
        >
          {decision}
        </div>
      )}
      {canSwipe && (
        <span class="hand-fan-more" aria-hidden="true">
          {layout.offset > 0 ? "‹" : ""} {layout.offset + 1}–{layout.offset + windowSize} / {items.length - (selected !== null ? 1 : 0)}{" "}
          {layout.offset < layout.maxOffset ? "›" : ""}
        </span>
      )}
    </div>
  );
}
