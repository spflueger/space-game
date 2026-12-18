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

  return (
    <span class={`card-bubbles${large ? " card-bubbles-large" : ""}`}>
      {bubbles.map((b) => (
        <span
          key={b.kind}
          class={`card-bubble card-bubble-${b.kind}${b.kind === "category" ? ` card-category-${category}` : ""}${b.kind === "role" ? ` card-role-${colour}` : ""}${large ? " card-bubble-lg" : ""}`}
        >
          <span class="card-bubble-icon">{b.icon}</span>
          {b.label && <span class="card-bubble-label">{b.label}</span>}
        </span>
      ))}
    </span>
  );
}
