import { useState } from "preact/hooks";
import { cardBubbles, type CardBubble } from "../cards.js";
import { cardCategory } from "../../engine/cards.js";

export function CardBubbles({
  cardId,
  large,
  onExplain,
}: {
  cardId: string;
  large?: boolean;
  onExplain?: (bubble: CardBubble | null) => void;
}) {
  const [activeBubble, setActiveBubble] = useState<CardBubble | null>(null);
  const bubbles = cardBubbles(cardId);
  const category = cardCategory(cardId);

  const handleEnter = (b: CardBubble) => {
    setActiveBubble(b);
    onExplain?.(b);
  };

  const handleLeave = () => {
    setActiveBubble(null);
    onExplain?.(null);
  };

  const handleClick = (e: MouseEvent, b: CardBubble) => {
    e.stopPropagation();
    const next = activeBubble?.kind === b.kind ? null : b;
    setActiveBubble(next);
    onExplain?.(next);
  };

  return (
    <span class={`card-bubbles${large ? " card-bubbles-large" : ""}`}>
      {bubbles.map((b) => (
        <span
          key={b.kind}
          class={`card-bubble card-bubble-${b.kind}${b.kind === "category" ? ` card-category-${category}` : ""}${large ? " card-bubble-lg" : ""}`}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") handleEnter(b);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") handleLeave();
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse") e.stopPropagation();
          }}
          onClick={(e) => handleClick(e, b)}
        >
          <span class="card-bubble-icon">{b.icon}</span>
          {b.label && <span class="card-bubble-label">{b.label}</span>}
          {activeBubble?.kind === b.kind && (
            <span class="card-bubble-tooltip" role="tooltip">
              <span class="card-bubble-tooltip-how">{b.how}</span>
            </span>
          )}
        </span>
      ))}
    </span>
  );
}
