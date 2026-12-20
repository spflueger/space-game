import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { PlayerView } from "../../engine/view.js";
import type { Order } from "../../types.js";
import { RESOURCE_NAME, cardDef, cardText } from "../../engine/cards.js";
import { creditsLeft } from "../cards.js";
import { queuedCardOrders } from "../cardDrag.js";
import { marketFit, type MarketFit } from "../cardFit.js";
import { marketOffers } from "../marketView.js";
import type { CardZoomHandlers } from "./CardZoom.js";
import { GalleryCard } from "./CardGallery.js";
import { CardTile, TradeRowMarket } from "./CardPanel.js";

export interface MarketViewProps {
  view: PlayerView;
  orders: readonly Order[];
  onBuy: (cardId: string, slot?: number) => void;
  onBidChange?: (slot: number, delta: number) => void;
  onReroll?: () => void;
  readOnly?: boolean;
  /** Orders locked (Ready): no buys, no reroll */
  locked?: boolean;
  zoom?: CardZoomHandlers;
  /**
   * `drawer`: wide screens, full cards in the drawer on the map's right edge (with ✕);
   * `shelf`: phones, small cards in a row that scrolls sideways (the sheet's Market tab).
   */
  look: "drawer" | "shelf";
  onClose?: () => void;
  /** Takes a queued buy back (index in the draft); the market phase lists the buys here (DDR-013 §5) */
  onUndo?: (index: number) => void;
  /** Phones in the market phase: switch to the map (DDR-013 §5) */
  onShowMap?: () => void;
}

/**
 * The market (SPEC §3.8.1, owner 2026-12-19): one component, two looks. The header shows the
 * Credits left and the reroll; a click on an offer buys it (it goes to the discard pile). In trade
 * row mode (DDR-010 §7) both looks show the trade row with its bids and the supplies.
 */
export function MarketView({ view, orders, onBuy, onBidChange, onReroll, readOnly, locked, zoom, look, onClose, onUndo, onShowMap }: MarketViewProps) {
  const cards = view.cards;
  if (!cards) return null;
  const tradeRow = view.tradeRow;
  const credits = creditsLeft(view, orders);
  const reroll = tradeRow ? undefined : cards.reroll;
  const offers = marketOffers(view, orders);
  const buys = onUndo ? queuedCardOrders(view, orders).filter((q) => q.type === "BUY_CARD") : [];
  return (
    <div class={`market-view market-view-${look}`} id="market-view">
      <h3 class="card-panel-title market-view-title">
        <span>
          {tradeRow ? "Trade row" : "Market"}{" "}
          <span class="card-panel-meta">
            ◈ {credits}{look === "shelf" ? ` ${RESOURCE_NAME}` : ""}
            {tradeRow ? ` · deck ${tradeRow.deckCount}` : ""}
            {cards.extraDraw > 0 ? ` · +${cards.extraDraw} cards next round` : ""}
          </span>
        </span>
        <span class="market-view-actions">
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
          {onShowMap && (
            <button type="button" class="btn btn-secondary btn-sm market-view-map" id="market-show-map" title="Look at the map; the market stays open below" onClick={onShowMap}>
              🗺 Map
            </button>
          )}
          {onClose && (
            <button type="button" class="btn btn-secondary btn-sm market-view-close" id="market-close" aria-label="Close the market (M)" title="Close the market (M)" onClick={onClose}>
              ✕
            </button>
          )}
        </span>
      </h3>
      {buys.length > 0 && (
        <div class="card-queued-row" id="market-buys">
          {buys.map((q) => (
            <span key={q.index} class="card-queued card-queued-buy" data-card={q.cardId}>
              <span class="card-queued-name">{q.name}</span>
              <span class="card-queued-detail">{q.detail}</span>
              <button
                type="button"
                class="card-queued-undo"
                disabled={readOnly || locked}
                title={locked ? "Buys are locked (Done buying)" : "Cancel the buy"}
                aria-label={`Undo ${q.name}`}
                onClick={() => onUndo!(q.index)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {look === "drawer" && !tradeRow && <div class="market-view-hint">Click a card to buy it: it goes to your discard pile.</div>}
      {tradeRow ? (
        <TradeRowMarket view={view} orders={orders} credits={credits} readOnly={readOnly || locked} onBuy={onBuy} onBidChange={onBidChange} zoom={zoom} />
      ) : look === "drawer" ? (
        <MarketCards offers={offers} slots={Math.max(offers.length, cards.offers.length)} disabled={readOnly || locked} onBuy={onBuy} />
      ) : (
        <div class="card-shelf market-shelf" id="card-market">
          {offers.length === 0 && <span class="card-empty">Nothing left on offer</span>}
          {offers.map(({ cardId, cost, affordable }, i) => (
            <CardTile
              key={`${cardId}-${i}`}
              cardId={cardId}
              showCost
              disabled={readOnly || locked || !affordable}
              title={`Buy ${cardDef(cardId)?.name} for ${cost} ${RESOURCE_NAME}: ${cardText(cardId)}. Goes to your discard pile.`}
              onClick={() => onBuy(cardId)}
              zoom={zoom}
              source="market"
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Gap between the drawer's cards (px), the same as `.market-cards` in the CSS. */
const MARKET_GAP_PX = 10;

/**
 * The drawer's offers as full cards with every rule, stacked; when they do not fit, all shrink
 * together and keep their shape (`marketFit`). Sized for the round's offers, so buying one does
 * not make the others jump.
 */
function MarketCards({
  offers,
  slots,
  disabled,
  onBuy,
}: {
  offers: ReturnType<typeof marketOffers>;
  slots: number;
  disabled?: boolean;
  onBuy: (cardId: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<(MarketFit & { width: number; height: number }) | null>(null);
  const offersKey = offers.map((o) => o.cardId).join("|");
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      // The largest card (a card grows when its text does not fit, cardFit.ts)
      let width = 0;
      let height = 0;
      for (const card of Array.from(list.querySelectorAll<HTMLElement>(".gallery-card"))) {
        width = Math.max(width, card.offsetWidth);
        height = Math.max(height, card.offsetHeight);
      }
      if (width === 0 || height === 0) return;
      const style = getComputedStyle(list);
      const area = {
        width: list.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0"),
        height: list.clientHeight - parseFloat(style.paddingTop || "0") - parseFloat(style.paddingBottom || "0"),
      };
      const next = { ...marketFit(area, { width, height }, slots, MARKET_GAP_PX), width, height };
      setFit((prev) =>
        prev && Math.abs(prev.scale - next.scale) < 0.001 && prev.columns === next.columns && prev.width === next.width && prev.height === next.height
          ? prev
          : next
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [offersKey, slots]);
  const scale = fit?.scale ?? 1;
  // Each card keeps its own height (a card with more text grew, cardFit.ts), shrunk by the scale
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    for (const btn of Array.from(list.querySelectorAll<HTMLElement>(".market-card"))) {
      const card = btn.querySelector<HTMLElement>(".gallery-card");
      if (!card) continue;
      btn.style.width = `${card.offsetWidth * scale}px`;
      btn.style.height = `${card.offsetHeight * scale}px`;
    }
  });
  return (
    <div
      ref={listRef}
      class="market-cards"
      id="card-market"
      style={{ gridTemplateColumns: `repeat(${fit?.columns ?? 1}, max-content)` }}
    >
      {offers.length === 0 && <span class="card-empty">Nothing left on offer</span>}
      {offers.map(({ cardId, cost, affordable }, i) => (
        <button
          key={`${cardId}-${i}`}
          type="button"
          class="market-card"
          data-card={cardId}
          disabled={disabled || !affordable}
          title={`Buy ${cardDef(cardId)?.name} for ${cost} ${RESOURCE_NAME}${affordable ? "" : " (not enough Credits)"}`}
          onClick={() => onBuy(cardId)}
        >
          <span class="market-card-inner" style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}>
            <GalleryCard cardId={cardId} />
          </span>
        </button>
      ))}
    </div>
  );
}
