import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { CARD_RATIO } from "../cardFit.js";
import { fanLayout } from "../handFan.js";

/** Width of a hand card when the CSS gives none (`--fan-card-w`), px. */
const DEFAULT_CARD_W = 92;

export interface HandFanItem {
  key: string;
  node: ComponentChildren;
}

/**
 * The hand as a fan (DDR-013 §5): positions from `fanLayout`, measured against the fan's width.
 * The fan shows about the top half of each card; the selected card is lifted out, fully visible.
 */
export function HandFan({
  items,
  selected,
  offset = 0,
  slots,
}: {
  items: readonly HandFanItem[];
  /** Index in `items` of the selected card, or null */
  selected: number | null;
  /** First card of the readable window of a large hand */
  offset?: number;
  /** The room's hand size: the card bar keeps the width of a full hand (owner 2026-12-18) */
  slots?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, cardWidth: DEFAULT_CARD_W });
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
  return (
    <div
      class="hand-fan"
      ref={ref}
      id="hand-fan"
      style={slots ? ({ "--hand-slots": String(Math.max(1, slots)) } as Record<string, string>) : undefined}
    >
      {items.map((item, i) => {
        const c = layout.cards[i];
        if (!c) return null;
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
          >
            {item.node}
          </span>
        );
      })}
    </div>
  );
}
