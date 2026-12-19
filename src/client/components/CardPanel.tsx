import { useRef, useState } from "preact/hooks";
import type { PlayerView } from "../../engine/view.js";
import type { CardPlayMode, Order } from "../../types.js";
import {
  CARD_CATEGORY_HELP,
  RESOURCE_NAME,
  cardCategory,
  cardDef,
  cardText,
  modeLabel,
  modeText,
  type CardColour,
} from "../../engine/cards.js";
import { allyText } from "../../engine/ally.js";
import {
  cardFaceText,
  creditsLeft,
  handLeftSlots,
  selectedHandSlot,
  offersLeft,
  bidOn,
  type CardTargeting,
} from "../cards.js";
import { queuedCardOrders } from "../cardDrag.js";
import { CardArt, CardInfoButton, type CardZoomHandlers, type ZoomSource } from "./CardZoom.js";
import { CardBubbles } from "./CardBubbles.js";
import { useCardFit } from "../useCardFit.js";
import { startLongPress } from "../longPress.js";
import { CARD_BACK_SVG } from "../cardArt.js";
import { drawStaggerMs } from "../cardMotion.js";
import { marketSummary, type SheetCardTab } from "../marketView.js";
import { MarketView } from "./MarketView.js";

/** Colour of a card's edge by its colour group (DDR-004 card data). */
const COLOUR: Readonly<Record<CardColour, string>> = {
  industry: "#22c55e",
  military: "#ef4444",
  commerce: "#eab308",
  intel: "#38bdf8",
};

export interface CardPanelProps {
  view: PlayerView;
  orders: readonly Order[];
  targeting: CardTargeting | null;
  /** A card of the hand was clicked (play it, or pick it as a Scrap target); `slot`: its index in the hand */
  onHandCard: (cardId: string, slot: number) => void;
  /** Buy an offer; in the trade row a `slot` starts a bid on that row card (DDR-010 §7) */
  onBuy: (cardId: string, slot?: number) => void;
  /** Trade row: raise (+1) or lower (−1) the drafted bid on a slot */
  onBidChange?: (slot: number, delta: number) => void;
  /** The player picked the effect of a two-effect card (DDR-009 §1) */
  onChooseMode?: (mode: CardPlayMode) => void;
  /** Confirms a Draw play picked by click: it resolves at once and locks (DDR-010 §3) */
  onConfirmInstant?: () => void;
  /** Reroll the market offers now (DDR-009 §10) */
  onReroll?: () => void;
  onCancelTargeting: () => void;
  readOnly?: boolean;
  /** A press on a hand card: may become a drag to the map (SPEC §3.8.1) */
  onCardPointerDown?: (cardId: string, evt: PointerEvent, slot: number) => void;
  /** Takes a queued play or buy back (index in the draft) */
  onUndo?: (index: number) => void;
  /** Orders are locked (Ready): no undo */
  locked?: boolean;
  /** Hover / "i" card zoom */
  zoom?: CardZoomHandlers;
  /**
   * Which part to show (SPEC §3.8.1): `all` in the phone sheet (Hand | Market tabs); on wide
   * screens the hand and its piles float in the card bar over the map (`hand`), and the market
   * opens from the bar's Market pile in a drawer (`MarketView`).
   */
  part?: "all" | "hand";
  /** The card bar's Market pile: opens or closes the market drawer */
  market?: { open: boolean; onToggle: () => void };
  /** One-time touch hint above the hand ("Long-press a card for details"), with its ✕ */
  hint?: { text: string; onDismiss: () => void } | null;
  /** This round's refill animation: the last `drawn` hand cards fly in from the draw pile */
  motion?: { key: number; drawn: number; reshuffled: boolean } | null;
}

export function CardTile({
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
  footer,
  slot,
}: {
  /** The card's index in the hand (`data-slot`), for hand cards */
  slot?: number;
  /** Shown under the card, e.g. the bid controls of the trade row */
  footer?: preact.ComponentChildren;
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
  // One card shape (63:88): a tile keeps its size, only its font shrinks to fit
  const tileRef = useRef<HTMLButtonElement>(null);
  useCardFit(tileRef, cardId, { grow: false, minFontPx: 7 });
  const def = cardDef(cardId);
  if (!def) return null;
  const category = cardCategory(cardId);
  return (
    <span
      class={`card-tile-wrap${drawDelayMs !== undefined ? " card-anim-draw" : ""}`}
      style={drawDelayMs !== undefined ? { animationDelay: `${drawDelayMs}ms` } : undefined}
    >
      <button
        ref={tileRef}
        type="button"
        class={`card-tile${active ? " card-active" : ""}`}
        data-card={cardId}
        data-slot={slot}
        disabled={disabled}
        onClick={onClick}
        onPointerDown={(e) => {
          zoom?.unhover();
          if (onPointerDown) onPointerDown(e);
          // Cards that cannot be dragged (market, trade row) open their zoom by a long-press on touch
          else if (zoom) startLongPress(e, (el) => zoom.info(cardId, el, source));
        }}
        onContextMenu={zoom ? (e) => e.preventDefault() : undefined}
        onPointerEnter={zoom ? (e) => e.pointerType === "mouse" && zoom.hover(cardId, e.currentTarget as Element, source) : undefined}
        onPointerLeave={zoom ? () => zoom.unhover() : undefined}
        title={
          zoom
            ? undefined
            : (title ?? `${def.name}: ${cardText(cardId)}${allyText(cardId) ? `. ${allyText(cardId)}` : ""}. ${CARD_CATEGORY_HELP[category]}`)
        }
        aria-label={title ?? `${def.name}: ${cardText(cardId)}`}
        style={{ borderColor: COLOUR[def.colour], touchAction: onPointerDown ? "none" : undefined }}
      >
        <div class="card-art-wrap">
          <CardArt cardId={cardId} class="card-tile-art" />
          <CardBubbles cardId={cardId} />
        </div>
        <span class="card-name">{def.name}</span>
        <span class="card-effects">{cardFaceText(cardId)}</span>
        {allyText(cardId) && <span class="card-ally">{allyText(cardId)}</span>}
        {showCost && <span class="card-cost">◈ {def.cost}</span>}
      </button>
      <CardInfoButton cardId={cardId} source={source} zoom={zoom} />
      {footer}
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
  onBidChange,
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
  hint,
  part = "all",
  market,
}: CardPanelProps) {
  const [sheetTab, setSheetTab] = useState<SheetCardTab>("hand");
  const cards = view.cards;
  if (!cards) return null;
  const handSlots = handLeftSlots(view, orders);
  const hand = handSlots.map((c) => c.id);
  const activeSlot = selectedHandSlot(handSlots, targeting);
  const offers = offersLeft(view, orders);
  const credits = creditsLeft(view, orders);
  const targetingName = targeting ? (cardDef(targeting.cardId)?.name ?? targeting.cardId) : "";
  const queued = queuedCardOrders(view, orders);
  const drawn = motion && orders.length === 0 ? Math.min(motion.drawn, hand.length) : 0;
  const equipped = cards.equipped ?? [];
  const tradeRow = view.tradeRow;
  const reroll = tradeRow ? undefined : cards.reroll;

  const hasPlayed = (cards.locked ?? []).length > 0 || queued.length > 0;
  const played = (
    <>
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
    </>
  );
  const handPart = (
    <>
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
      {/* The prompt for a target is a banner over the map (TargetBanner.tsx) */}
      {hint && (
        <div class="card-hint" id="card-hint" role="note">
          <span>{hint.text}</span>
          <button type="button" class="card-hint-close" aria-label="Got it" onClick={hint.onDismiss}>
            ✕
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
        <span class="card-hand-cards" style={{ "--hand-slots": String(Math.max(1, cards.handSize)) } as Record<string, string>}>
        {hand.length === 0 && <span class="card-empty">No cards left this round</span>}
        {handSlots.map(({ id, slot }, i) => (
          <CardTile
            key={i >= hand.length - drawn ? `${id}-${slot}-${motion?.key}` : `${id}-${slot}`}
            drawDelayMs={i >= hand.length - drawn ? drawStaggerMs(i - (hand.length - drawn), drawn) : undefined}
            cardId={id}
            slot={slot}
            active={activeSlot === slot}
            disabled={readOnly}
            onClick={() => onHandCard(id, slot)}
            onPointerDown={readOnly || !onCardPointerDown ? undefined : (evt) => onCardPointerDown(id, evt, slot)}
            zoom={zoom}
          />
        ))}
        </span>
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
        {market && (
          <button
            type="button"
            class={`card-pile card-pile-market${market.open ? " is-open" : ""}`}
            id="card-market-pile"
            aria-pressed={market.open}
            title={`${market.open ? "Close" : "Open"} the ${view.tradeRow ? "trade row" : "market"} (M): ${marketSummary(view, orders).affordable} of ${marketSummary(view, orders).offers} offers within your ◈ ${creditsLeft(view, orders)} ${RESOURCE_NAME}`}
            onClick={market.onToggle}
          >
            <span class="card-pile-market-icon" aria-hidden="true">
              ◈
            </span>
            <span class="card-discard-drop-label">{view.tradeRow ? "Trade" : "Market"}</span>
            <span class="card-pile-count">{creditsLeft(view, orders)}</span>
          </button>
        )}
        {part === "hand" && hasPlayed && <div class="card-bar-info">{played}</div>}
      </div>
      {part !== "hand" && played}
    </>
  );
  if (part === "hand") {
    return (
      <div class="card-panel card-panel-bar" id="card-panel">
        {handPart}
      </div>
    );
  }
  const summary = marketSummary(view, orders);
  return (
    <div class="card-panel" id="card-panel">
      <div class="sheet-card-tabs" role="tablist" aria-label="Cards">
        {(["hand", "market"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`sheet-tab-${t}`}
            class={`sheet-card-tab${sheetTab === t ? " is-active" : ""}`}
            aria-selected={sheetTab === t}
            onClick={() => setSheetTab(t)}
          >
            {t === "hand" ? (
              <>
                Hand <span class="sheet-card-tab-meta">{hand.length}</span>
              </>
            ) : (
              <>
                {view.tradeRow ? "Trade row" : "Market"} <span class="sheet-card-tab-meta">◈ {summary.credits}</span>
              </>
            )}
          </button>
        ))}
      </div>
      {sheetTab === "hand" && (
        <>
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
          {handPart}
        </>
      )}
      {part === "all" && sheetTab === "market" && (
        <MarketView
          view={view}
          orders={orders}
          onBuy={onBuy}
          onBidChange={onBidChange}
          onReroll={onReroll}
          readOnly={readOnly}
          locked={locked}
          zoom={zoom}
          look="shelf"
        />
      )}
    </div>
  );
}

/**
 * The shared trade row (DDR-010 §7): face-up cards everyone sees, a blind bid per card (the
 * printed cost by default, +/- to change it), and the consumables always on sale at their price.
 */
export function TradeRowMarket({
  view,
  orders,
  credits,
  readOnly,
  onBuy,
  onBidChange,
  zoom,
}: {
  view: PlayerView;
  orders: readonly Order[];
  credits: number;
  readOnly?: boolean;
  onBuy: (cardId: string, slot?: number) => void;
  onBidChange?: (slot: number, delta: number) => void;
  zoom?: CardZoomHandlers;
}) {
  const row = view.tradeRow!;
  return (
    <>
      <div class="card-shelf" id="card-market">
        {row.row.length === 0 && <span class="card-empty">The trade row is empty</span>}
        {row.row.map((id, slot) => {
          const def = cardDef(id);
          if (!def) return null;
          const bid = bidOn(orders, slot);
          const amount = bid?.bid ?? def.cost;
          return (
            <CardTile
              key={`${id}-${slot}`}
              cardId={id}
              showCost
              active={!!bid}
              disabled={readOnly || (!bid && def.cost > credits)}
              title={`Bid on ${def.name} (at least ${def.cost} ${RESOURCE_NAME}): ${cardText(id)}. Highest bid wins at the end of the round and pays its bid; the others pay nothing.`}
              onClick={bid ? undefined : () => onBuy(id, slot)}
              zoom={zoom}
              source="market"
              footer={
                bid && (
                  <span class="card-bid" data-slot={slot}>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm card-bid-btn"
                      aria-label={`Lower the bid on ${def.name}`}
                      disabled={readOnly || amount <= def.cost || !onBidChange}
                      onClick={() => onBidChange?.(slot, -1)}
                    >
                      −
                    </button>
                    <span class="card-bid-amount">◈ {amount}</span>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm card-bid-btn"
                      aria-label={`Raise the bid on ${def.name}`}
                      disabled={readOnly || credits <= 0 || !onBidChange}
                      onClick={() => onBidChange?.(slot, 1)}
                    >
                      +
                    </button>
                  </span>
                )
              }
            />
          );
        })}
      </div>
      {row.consumables.length > 0 && (
        <div class="card-shelf-sub">
          <div class="card-shelf-title">
            Supplies <span class="card-shelf-submeta">Fixed price · always available</span>
          </div>
          <div class="card-shelf" id="card-consumables">
            {row.consumables.map((id) => {
              const cost = cardDef(id)?.cost ?? 0;
              return (
                <CardTile
                  key={id}
                  cardId={id}
                  showCost
                  disabled={readOnly || cost > credits}
                  title={`Buy ${cardDef(id)?.name} for ${cost} ${RESOURCE_NAME}: ${cardText(id)}. Always on sale, no bids. Goes to your discard pile.`}
                  onClick={() => onBuy(id)}
                  zoom={zoom}
                  source="market"
                />
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
