import { cardBubbles } from "../cards.js";
import { cardCategory, cardDef } from "../../engine/cards.js";

export function CardBubbles({
  cardId,
  large,
}: {
  cardId: string;
  large?: boolean;
}) {
  const bubbles = cardBubbles(cardId);
  const category = cardCategory(cardId);
  const def = cardDef(cardId);
  const colour = def?.colour ?? "industry";

  const leftBubbles = bubbles.filter((b) => b.kind === "actions");
  const rightBubbles = bubbles.filter((b) => b.kind !== "actions");

  const renderBubble = (b: (typeof bubbles)[number]) => (
    <span
      key={b.kind}
      class={`card-bubble card-bubble-${b.kind}${b.kind === "category" ? ` card-category-${category}` : ""}${b.kind === "role" ? ` card-role-${colour}` : ""}${large ? " card-bubble-lg" : ""}`}
    >
      <span class="card-bubble-icon">{b.icon}</span>
      {b.label && <span class="card-bubble-label">{b.label}</span>}
    </span>
  );

  return (
    <div class={`card-bubbles${large ? " card-bubbles-large" : ""}`}>
      <span class="card-bubbles-group card-bubbles-left">
        {leftBubbles.map(renderBubble)}
      </span>
      <span class="card-bubbles-group card-bubbles-right">
        {rightBubbles.map(renderBubble)}
      </span>
    </div>
  );
}
