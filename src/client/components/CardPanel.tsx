import type { PlayerView } from "../../engine/view.js";
import type { Order } from "../../types.js";
import { RESOURCE_NAME, cardDef, effectText, type CardColour } from "../../engine/cards.js";
import { TARGET_PROMPT, creditsLeft, handLeft, nextCardTarget, offersLeft, type CardTargeting } from "../cards.js";

/** Colour of a card's edge by its colour group (DDR-004 card data). */
const COLOUR: Readonly<Record<CardColour, string>> = {
  industry: "#22c55e",
  military: "#ef4444",
  commerce: "#eab308",
  intel: "#38bdf8",
};

interface CardPanelProps {
  view: PlayerView;
  orders: readonly Order[];
  targeting: CardTargeting | null;
  /** A card of the hand was clicked (play it, or pick it as a Scrap target) */
  onHandCard: (cardId: string) => void;
  onBuy: (cardId: string) => void;
  onCancelTargeting: () => void;
  readOnly?: boolean;
}

function CardTile({
  cardId,
  onClick,
  active,
  disabled,
  title,
  showCost,
}: {
  cardId: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  title?: string;
  showCost?: boolean;
}) {
  const def = cardDef(cardId);
  if (!def) return null;
  return (
    <button
      type="button"
      class={`card-tile${active ? " card-active" : ""}`}
      data-card={cardId}
      disabled={disabled}
      onClick={onClick}
      title={title ?? `${def.name}: ${effectText(def.effects)}`}
      style={{ borderColor: COLOUR[def.colour] }}
    >
      <span class="card-name">{def.name}</span>
      <span class="card-effects">{effectText(def.effects)}</span>
      {showCost && <span class="card-cost">◈ {def.cost}</span>}
    </button>
  );
}

/**
 * Command Deck hand bar and market (DDR-004): click a card, then its target(s) on the map; buy
 * offers with the credits left. Plays and buys cost no action and show in the pending orders.
 */
export function CardPanel({ view, orders, targeting, onHandCard, onBuy, onCancelTargeting, readOnly }: CardPanelProps) {
  const cards = view.cards;
  if (!cards) return null;
  const hand = handLeft(view, orders);
  const offers = offersLeft(view, orders);
  const credits = creditsLeft(view, orders);
  const need = targeting ? nextCardTarget(targeting) : null;
  const targetingName = targeting ? (cardDef(targeting.cardId)?.name ?? targeting.cardId) : "";

  return (
    <div class="card-panel" id="card-panel">
      <h3 class="card-panel-title">
        Hand <span class="card-panel-meta">{hand.length} cards · draw {cards.drawCount} · discard {cards.discardCount}</span>
      </h3>
      {targeting && need && (
        <div class="card-targeting" id="card-targeting">
          {targetingName}: {need.label}, {TARGET_PROMPT[need.target!]}
          <button type="button" class="btn btn-secondary card-cancel" onClick={onCancelTargeting}>
            Cancel
          </button>
        </div>
      )}
      <div class="card-row" id="card-hand">
        {hand.length === 0 && <span class="card-empty">No cards left this round</span>}
        {hand.map((id, i) => (
          <CardTile
            key={`${id}-${i}`}
            cardId={id}
            active={targeting?.cardId === id && i === hand.indexOf(id)}
            disabled={readOnly}
            onClick={() => onHandCard(id)}
          />
        ))}
      </div>
      <h3 class="card-panel-title">
        Market{" "}
        <span class="card-panel-meta">
          {RESOURCE_NAME}: {credits}
          {cards.extraDraw > 0 ? ` · +${cards.extraDraw} cards next round` : ""}
        </span>
      </h3>
      <div class="card-row" id="card-market">
        {offers.length === 0 && <span class="card-empty">Nothing left on offer</span>}
        {offers.map((id, i) => {
          const cost = cardDef(id)?.cost ?? 0;
          return (
            <CardTile
              key={`${id}-${i}`}
              cardId={id}
              showCost
              disabled={readOnly || cost > credits}
              title={`Buy ${cardDef(id)?.name} for ${cost} ${RESOURCE_NAME}: ${effectText(cardDef(id)?.effects ?? {})}. Goes to your discard pile.`}
              onClick={() => onBuy(id)}
            />
          );
        })}
      </div>
    </div>
  );
}
