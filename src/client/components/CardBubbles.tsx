import { cardBubbles, type CardBubble } from "../cards.js";
import { cardCategory, cardDef } from "../../engine/cards.js";

/** The accent class of a bubble (its colour), shared by the bubble and its zoom note. */
export function bubbleAccentClass(cardId: string, b: CardBubble): string {
  if (b.kind === "role") return `bubble-accent-${cardDef(cardId)?.colour ?? "industry"}`;
  if (b.kind === "category") return `bubble-accent-${cardCategory(cardId)}`;
  return `bubble-accent-${b.kind}`;
}

/**
 * The icon bubbles over the top of the card art: action cost on the left, the rest on the right.
 * On a small card the right ones form one segmented capsule so they never wrap (style.css).
 */
export function CardBubbles({ cardId, large }: { cardId: string; large?: boolean }) {
  const bubbles = cardBubbles(cardId);
  const renderBubble = (b: CardBubble) => (
    <span
      key={b.kind}
      data-bubble={b.kind}
      class={`card-bubble card-bubble-${b.kind} ${bubbleAccentClass(cardId, b)}${large ? " card-bubble-lg" : ""}`}
    >
      <span class="card-bubble-icon">{b.icon}</span>
      {b.label && <span class="card-bubble-label">{b.label}</span>}
    </span>
  );

  return (
    <div class={`card-bubbles${large ? " card-bubbles-large" : ""}`}>
      <span class="card-bubbles-group card-bubbles-left">{bubbles.filter((b) => b.kind === "actions").map(renderBubble)}</span>
      <span class="card-bubbles-group card-bubbles-right">{bubbles.filter((b) => b.kind !== "actions").map(renderBubble)}</span>
    </div>
  );
}
