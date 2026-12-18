import type { PlayerView } from "../../engine/view.js";
import type { CardPlayMode, Order } from "../../types.js";
import {
  CARD_CATEGORY_HELP,
  CARD_CATEGORY_NAMES,
  CARD_COLOUR_NAMES,
  RESOURCE_NAME,
  cardCategory,
  cardDef,
  cardText,
  cardActionCost,
  modeLabel,
  modeText,
  type CardColour,
} from "../../engine/cards.js";
import { DEFAULT_COMBOS, comboText } from "../../engine/combos.js";
import { keywordHandler } from "../../engine/keywords.js";
import { TARGET_PROMPT, comboHint, creditsLeft, handLeft, isInstantPlay, nextCardTarget, offersLeft, type CardTargeting } from "../cards.js";
import { queuedCardOrders } from "../cardDrag.js";
import { CardArt, CardInfoButton, type CardZoomHandlers, type ZoomSource } from "./CardZoom.js";
import { CARD_BACK_SVG } from "../cardArt.js";
import { drawStaggerMs } from "../cardMotion.js";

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
  /** The player picked the effect of a two-effect card (DDR-009 §1) */
  onChooseMode?: (mode: CardPlayMode) => void;
  /** Confirms a Draw play picked by click: it resolves at once and locks (DDR-010 §3) */
  onConfirmInstant?: () => void;
  /** Reroll the market offers now (DDR-009 §10) */
  onReroll?: () => void;
  onCancelTargeting: () => void;
  readOnly?: boolean;
  /** A press on a hand card: may become a drag to the map (SPEC §3.8.1) */
  onCardPointerDown?: (cardId: string, evt: PointerEvent) => void;
  /** Takes a queued play or buy back (index in the draft) */
  onUndo?: (index: number) => void;
  /** Orders are locked (Ready): no undo */
  locked?: boolean;
  /** Hover / "i" card zoom */
  zoom?: CardZoomHandlers;
  /** This round's refill animation: the last `drawn` hand cards fly in from the draw pile */
  motion?: { key: number; drawn: number; reshuffled: boolean } | null;
}

function CardTile({
  cardId,
  onClick,
  active,
  disabled,
  title,
  showCost,
  onPointerDown,
  zoom,
  source = "hand",
  drawDelayMs,
  comboReady,
}: {
  /** Playing this card now triggers (or adds to) its colour's combo (DDR-007 §4) */
  comboReady?: boolean;
  /** Set: the card flies in from the draw pile after this delay (refill animation) */
  drawDelayMs?: number;
  cardId: string;
  zoom?: CardZoomHandlers;
  source?: ZoomSource;
  onPointerDown?: (evt: PointerEvent) => void;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  title?: string;
  showCost?: boolean;
}) {
  const def = cardDef(cardId);
  if (!def) return null;
  const category = cardCategory(cardId);
  return (
    <span
      class={`card-tile-wrap${drawDelayMs !== undefined ? " card-anim-draw" : ""}`}
      style={drawDelayMs !== undefined ? { animationDelay: `${drawDelayMs}ms` } : undefined}
    >
      <button
        type="button"
        class={`card-tile${active ? " card-active" : ""}`}
        data-card={cardId}
        disabled={disabled}
        onClick={onClick}
        onPointerDown={(e) => {
          zoom?.unhover();
          onPointerDown?.(e);
        }}
        onPointerEnter={zoom ? (e) => e.pointerType === "mouse" && zoom.hover(cardId, e.currentTarget as Element, source) : undefined}
        onPointerLeave={zoom ? () => zoom.unhover() : undefined}
        title={
          zoom
            ? undefined
            : (title ?? `${def.name}: ${cardText(cardId)}${comboText(cardId) ? `. ${comboText(cardId)}` : ""}. ${CARD_CATEGORY_HELP[category]}`)
        }
        aria-label={title ?? `${def.name}: ${cardText(cardId)}${comboReady ? ". Triggers a combo" : ""}`}
        style={{ borderColor: COLOUR[def.colour], touchAction: onPointerDown ? "none" : undefined }}
      >
        <CardArt cardId={cardId} class="card-tile-art" />
        <span class="card-name">{def.name}</span>
        <span class="card-actions" title={`Uses ${cardActionCost(cardId)} action${cardActionCost(cardId) === 1 ? "" : "s"} when played`}>
          ⚡{cardActionCost(cardId)}
        </span>
        <span class={`card-category card-category-${category}`} title={CARD_CATEGORY_HELP[category]}>
          {CARD_CATEGORY_NAMES[category]}
        </span>
        <span class="card-effects">{cardText(cardId)}</span>
        {comboText(cardId) && <span class="card-combo">{comboText(cardId)}</span>}
        {comboReady && (
          <span class="card-combo-ready" title="Play it: 2+ cards of this colour this round trigger their combo">
            ✚
          </span>
        )}
        {showCost && <span class="card-cost">◈ {def.cost}</span>}
      </button>
      <CardInfoButton cardId={cardId} source={source} zoom={zoom} />
    </span>
  );
}

/**
 * Command Deck hand bar and market (DDR-004): click a card, then its target(s) on the map; buy
 * offers with the credits left. Plays and buys cost no action and show in the pending orders.
 */
export function CardPanel({
  view,
  orders,
  targeting,
  onHandCard,
  onBuy,
  onChooseMode,
  onConfirmInstant,
  onReroll,
  onCancelTargeting,
  readOnly,
  onCardPointerDown,
  onUndo,
  locked,
  zoom,
  motion,
}: CardPanelProps) {
  const cards = view.cards;
  if (!cards) return null;
  const hand = handLeft(view, orders);
  const offers = offersLeft(view, orders);
  const credits = creditsLeft(view, orders);
  const need = targeting ? nextCardTarget(targeting) : null;
  const targetingName = targeting ? (cardDef(targeting.cardId)?.name ?? targeting.cardId) : "";
  const queued = queuedCardOrders(view, orders);
  const drawn = motion && orders.length === 0 ? Math.min(motion.drawn, hand.length) : 0;
  // Colour combos (DDR-007 §4): which colours trigger already, which need one more card
  const combos = comboHint(orders);
  const comboColours = new Set<CardColour>([...combos.active, ...combos.oneMore]);
  const comboLine = (c: CardColour) =>
    Object.entries(DEFAULT_COMBOS[c])
      .map(([k, n]) => `+${n} ${k === "credits" ? RESOURCE_NAME : (keywordHandler(k)?.label ?? k)}`)
      .join(", ");
  const equipped = cards.equipped ?? [];
  const reroll = cards.reroll;

  return (
    <div class="card-panel" id="card-panel">
      <h3 class="card-panel-title">
        Hand{" "}
        <span class="card-panel-meta">
          {hand.length} cards · draw {cards.drawCount} · discard {cards.discardCount}
          {equipped.length > 0 ? ` · equipped ${equipped.length}` : ""}
          {cards.beacon ? ` · Beacon ${cards.beacon.roundsLeft} round${cards.beacon.roundsLeft === 1 ? "" : "s"}` : ""}
        </span>
      </h3>
      <div class="card-next-round" id="card-next-round">
        Unplayed cards go to the discard pile at the end of the round; next round: {cards.handSize} new cards
        {cards.extraDraw > 0 ? ` + ${cards.extraDraw} extra` : ""}.
      </div>
      {targeting?.choosing && onChooseMode && (
        <div class="card-targeting card-mode-choice" id="card-mode-choice">
          {targetingName}: choose one effect
          {(["primary", "secondary"] as const).map((m) => (
            <button
              key={m}
              type="button"
              class="btn btn-secondary card-mode-btn"
              id={`card-mode-${m}`}
              onClick={() => onChooseMode(m)}
            >
              {modeLabel(targeting.cardId, m)}: {modeText(targeting.cardId, m)}
            </button>
          ))}
          <button type="button" class="btn btn-secondary card-cancel" onClick={onCancelTargeting}>
            Cancel
          </button>
        </div>
      )}
      {targeting?.confirming && onConfirmInstant && (
        <div class="card-targeting" id="card-instant-confirm">
          {targetingName}: draws at once, cannot be undone
          <button type="button" class="btn btn-primary btn-sm" id="card-instant-play" onClick={onConfirmInstant}>
            Draw now
          </button>
          <button type="button" class="btn btn-secondary card-cancel" onClick={onCancelTargeting}>
            Cancel
          </button>
        </div>
      )}
      {targeting && need && (
        <div class="card-targeting" id="card-targeting">
          {targetingName}: {need.label}, {TARGET_PROMPT[need.target!]}
          {isInstantPlay(targeting.cardId, targeting.mode) ? " · draws at once, cannot be undone" : ""}
          <button type="button" class="btn btn-secondary card-cancel" onClick={onCancelTargeting}>
            Cancel
          </button>
        </div>
      )}
      <div class="card-row" id="card-hand">
        <span
          key={`draw-${motion?.reshuffled ? motion.key : 0}`}
          class={`card-pile card-pile-draw${motion?.reshuffled ? " card-pile-reshuffle" : ""}`}
          id="card-draw-pile"
          title={`Draw pile: ${cards.drawCount} cards (order secret)`}
        >
          <span class="card-pile-layer" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CARD_BACK_SVG }} />
          <span class="card-pile-layer" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CARD_BACK_SVG }} />
          <span class="card-pile-count">{cards.drawCount}</span>
        </span>
        {hand.length === 0 && <span class="card-empty">No cards left this round</span>}
        {hand.map((id, i) => (
          <CardTile
            key={i >= hand.length - drawn ? `${id}-${i}-${motion?.key}` : `${id}-${i}`}
            drawDelayMs={i >= hand.length - drawn ? drawStaggerMs(i - (hand.length - drawn), drawn) : undefined}
            cardId={id}
            active={targeting?.cardId === id && i === hand.indexOf(id)}
            disabled={readOnly}
            onClick={() => onHandCard(id)}
            onPointerDown={readOnly || !onCardPointerDown ? undefined : (evt) => onCardPointerDown(id, evt)}
            zoom={zoom}
            comboReady={!readOnly && comboColours.has(cardDef(id)!.colour) && comboText(id) !== ""}
          />
        ))}
        {(
          <span
            class="card-discard-drop card-pile card-pile-discard"
            id="card-discard-drop"
            title={`Discard pile: ${cards.discardCount} cards`}
          >
            🗑<span class="card-discard-drop-label">Discard</span>
            <span class="card-pile-count">{cards.discardCount}</span>
          </span>
        )}
      </div>
      {(combos.active.length > 0 || combos.oneMore.length > 0) && (
        <div class="card-combo-hint" id="card-combo-hint">
          {combos.active.map((c) => (
            <span key={c} class="card-combo-on">
              ✚ {CARD_COLOUR_NAMES[c]} combo on: each {CARD_COLOUR_NAMES[c]} card played adds {comboLine(c)}
            </span>
          ))}
          {combos.oneMore.map((c) => (
            <span key={c} class="card-combo-next">
              ✚ One more {CARD_COLOUR_NAMES[c]} card: each {CARD_COLOUR_NAMES[c]} card played adds {comboLine(c)}
            </span>
          ))}
        </div>
      )}
      {(cards.locked ?? []).length > 0 && (
        <div class="card-queued-row" id="card-locked">
          {(cards.locked ?? []).map((o, i) => (
            <span
              key={`locked-${i}`}
              class="card-queued card-queued-play card-queued-locked"
              data-card={o.cardId}
              title="Played at once (Draw): it cannot be undone"
            >
              <span class="card-queued-name">🔒 {cardDef(o.cardId)?.name ?? o.cardId}</span>
              <span class="card-queued-detail">locked</span>
            </span>
          ))}
        </div>
      )}
      {queued.length > 0 && (
        <div class="card-queued-row" id="card-queued">
          {queued.map((q) => (
            <span
              key={q.index}
              class={`card-queued card-queued-${q.type === "BUY_CARD" ? "buy" : "play"}`}
              data-card={q.cardId}
            >
              <span class="card-queued-name">{q.name}</span>
              <span class="card-queued-detail">{q.detail}</span>
              {onUndo && (
                <button
                  type="button"
                  class="card-queued-undo"
                  disabled={readOnly || locked}
                  title={locked ? "Orders are locked (Ready)" : q.type === "BUY_CARD" ? "Cancel the buy" : "Take the card back into the hand"}
                  aria-label={`Undo ${q.name}`}
                  onClick={() => onUndo(q.index)}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <h3 class="card-panel-title">
        Market{" "}
        <span class="card-panel-meta">
          {RESOURCE_NAME}: {credits}
          {cards.extraDraw > 0 ? ` · +${cards.extraDraw} cards next round` : ""}
        </span>
        {reroll && onReroll && (
          <button
            type="button"
            class="btn btn-secondary btn-sm card-reroll"
            id="card-reroll"
            disabled={readOnly || locked || (cards.bank ?? 0) < reroll.nextCost}
            title={
              (reroll.freeLeft > 0
                ? "One free reroll this round (rounds 1–5). "
                : `Next reroll costs ${reroll.nextCost} ${RESOURCE_NAME} from your bank (prices rise each reroll this round and reset next round). `) +
              "New offers at once; queued buys are cancelled."
            }
            onClick={onReroll}
          >
            🎲 Reroll {reroll.nextCost === 0 ? "(free)" : `(◈ ${reroll.nextCost})`}
          </button>
        )}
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
              title={`Buy ${cardDef(id)?.name} for ${cost} ${RESOURCE_NAME}: ${cardText(id)}. Goes to your discard pile.`}
              onClick={() => onBuy(id)}
              zoom={zoom}
              source="market"
            />
          );
        })}
      </div>
    </div>
  );
}
