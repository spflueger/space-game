import type { PlayerView } from "../../engine/view.js";
import type { Order } from "../../types.js";
import { CARD_COLOUR_NAMES, RESOURCE_NAME, cardDef, cardText, type CardColour } from "../../engine/cards.js";
import { DEFAULT_COMBOS, comboText } from "../../engine/combos.js";
import { keywordHandler } from "../../engine/keywords.js";
import { TARGET_PROMPT, comboHint, creditsLeft, handLeftSlots, nextCardTarget, selectedHandSlot, nextTargetKind, offersLeft, type CardTargeting } from "../cards.js";
import { queuedCardOrders } from "../cardDrag.js";
import { CardArt, CardInfoButton, type CardZoomHandlers, type ZoomSource } from "./CardZoom.js";
import { GalleryCard, equalizeCardRow } from "./CardGallery.js";
import { CARD_BACK_SVG } from "../cardArt.js";
import { drawStaggerMs } from "../cardMotion.js";
import { marketFit, type MarketFit } from "../cardFit.js";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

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
  /** A card of the hand was clicked (play it, or pick it as a Scrap target); `slot`: its index in the hand */
  onHandCard: (cardId: string, slot: number) => void;
  onBuy: (cardId: string) => void;
  onCancelTargeting: () => void;
  /** The discard pile was clicked while a hand card is selected: discard that card */
  onDiscardSelected?: () => void;
  readOnly?: boolean;
  /** A press on a hand card: may become a drag to the map (SPEC §3.8.1) */
  onCardPointerDown?: (cardId: string, slot: number, evt: PointerEvent) => void;
  /** Takes a queued play or buy back (index in the draft) */
  onUndo?: (index: number) => void;
  /** Orders are locked (Ready): no undo */
  locked?: boolean;
  /** Hover / "i" card zoom */
  zoom?: CardZoomHandlers;
  /** This round's refill animation: the last `drawn` hand cards fly in from the draw pile */
  motion?: { key: number; drawn: number; reshuffled: boolean } | null;
  /**
   * Which part to show (SPEC §3.8.1): the card bar under the map shows the hand with its piles,
   * the sidebar the market; "all" (phones) shows both in the sidebar.
   */
  part?: "all" | "hand" | "market";
  /**
   * The card bar on the map (owner Q31, feedback 2026-12-17): piles | hand | played cards and
   * combos; the market is the right side panel (`MarketPanel`). `tall`: compact (hover lifts a
   * card) or full cards.
   */
  bar?: { tall: boolean; onToggleTall: () => void };
}

/**
 * The scrap pile (SPEC §3.8.1): cards that left the game by Scrap. When its count grows, a card
 * burns into it (not on the first render, so rejoining a game shows no animation).
 */
function ScrapPile({ ids }: { ids: readonly string[] }) {
  const count = ids.length;
  const seen = useRef<number | null>(null);
  const [burn, setBurn] = useState<{ key: number; cardId: string } | null>(null);
  useEffect(() => {
    if (seen.current !== null && count > seen.current) setBurn({ key: Date.now(), cardId: ids[ids.length - 1] ?? "" });
    seen.current = count;
  }, [count]);
  const names = ids.map((id) => cardDef(id)?.name ?? id);
  return (
    <span
      class="card-pile card-pile-scrap"
      id="card-scrap-pile"
      title={count === 0 ? "Scrap pile: cards scrapped with a Scrap card leave the game here" : `Scrap pile (out of the game): ${names.join(", ")}`}
    >
      <span class="card-pile-scrap-icon" aria-hidden="true">
        ♻
      </span>
      <span class="card-discard-drop-label">Scrap</span>
      <span class="card-pile-count">{count}</span>
      {burn && (
        <span key={burn.key} class="card-scrap-burn" aria-hidden="true" onAnimationEnd={() => setBurn(null)}>
          {cardDef(burn.cardId)?.name ?? ""}
        </span>
      )}
    </span>
  );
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
  full,
  lift,
  slot,
}: {
  /** The card's index in the hand (`data-slot`), to find this very copy among identical ones */
  slot?: number;
  /** Playing this card now triggers (or adds to) its colour's combo (DDR-007 §4) */
  comboReady?: boolean;
  /** The full card with every rule (the card bar's large size), no hover zoom needed */
  full?: boolean;
  /** A full card shown shrunk (the market panel): hovering lifts it to full size anyway */
  lift?: boolean;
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
  const hoverZoom = zoom && (!full || lift);
  return (
    <span
      class={`card-tile-wrap${drawDelayMs !== undefined ? " card-anim-draw" : ""}`}
      style={drawDelayMs !== undefined ? { animationDelay: `${drawDelayMs}ms` } : undefined}
    >
      <button
        type="button"
        class={`card-tile${full ? " card-tile-full" : ""}${active ? " card-active" : ""}`}
        data-card={cardId}
        data-slot={slot}
        disabled={disabled}
        onClick={onClick}
        onPointerDown={(e) => {
          zoom?.unhover();
          onPointerDown?.(e);
        }}
        onPointerEnter={hoverZoom ? (e) => e.pointerType === "mouse" && zoom.hover(cardId, e.currentTarget as Element, source) : undefined}
        onPointerLeave={hoverZoom ? () => zoom.unhover() : undefined}
        title={zoom || full ? undefined : (title ?? `${def.name}: ${cardText(cardId)}${comboText(cardId) ? `. ${comboText(cardId)}` : ""}`)}
        aria-label={title ?? `${def.name}: ${cardText(cardId)}${comboReady ? ". Triggers a combo" : ""}`}
        style={{ borderColor: COLOUR[def.colour], touchAction: onPointerDown ? "none" : undefined }}
      >
        {full ? (
          <GalleryCard cardId={cardId} fixed />
        ) : (
          <>
            <CardArt cardId={cardId} class="card-tile-art" />
            <span class="card-name">{def.name}</span>
            <span class="card-effects">{cardText(cardId)}</span>
            {comboText(cardId) && <span class="card-combo">{comboText(cardId)}</span>}
          </>
        )}
        {comboReady && (
          <span class="card-combo-ready" title="Play it: 2+ cards of this colour this round trigger their combo">
            ✚
          </span>
        )}
        {showCost && <span class="card-cost">◈ {def.cost}</span>}
      </button>
      {(!full || lift) && <CardInfoButton cardId={cardId} source={source} zoom={zoom} />}
    </span>
  );
}

/**
 * The prompt of a card play waiting for its target ("Supply: Produce, click one of your planets")
 * with Cancel. With the card bar it is a banner at the bottom of the map, just above the bar, laid
 * over the map so the bar never changes height (owner feedback 2026-12-16); only its button takes
 * clicks. On phones it stays at the top of the hand in the sidebar.
 */
export function CardTargetingPrompt({
  view,
  targeting,
  onCancel,
  banner,
}: {
  view: PlayerView;
  targeting: CardTargeting | null;
  onCancel: () => void;
  /** Shown as the banner on the map */
  banner?: boolean;
}) {
  const need = targeting ? nextCardTarget(targeting) : null;
  if (!targeting || !need) return null;
  const name = cardDef(targeting.cardId)?.name ?? targeting.cardId;
  return (
    <div class={`card-targeting${banner ? " card-targeting-banner" : ""}`} id="card-targeting" role="status">
      <span class="card-targeting-text">
        {name}: {need.label}, {TARGET_PROMPT[nextTargetKind(view, targeting) ?? need.target!]}
        <span class="card-targeting-alt"> · or click 🗑 to discard it</span>
      </span>
      <button type="button" class="btn btn-secondary card-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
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
  onCancelTargeting,
  onDiscardSelected,
  readOnly,
  onCardPointerDown,
  onUndo,
  locked,
  zoom,
  motion,
  part = "all",
  bar,
}: CardPanelProps) {
  // The bar's large cards share one size (one card shape, cardFit.ts)
  const handRowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (bar?.tall) equalizeCardRow(handRowRef.current);
  });
  const cards = view.cards;
  if (!cards) return null;
  const showHand = part !== "market";
  const showMarket = part !== "hand";
  const handSlots = handLeftSlots(view, orders);
  const hand = handSlots.map((c) => c.id);
  const activeSlot = selectedHandSlot(handSlots, targeting);
  const offers = offersLeft(view, orders);
  const credits = creditsLeft(view, orders);
  const queued = queuedCardOrders(view, orders);
  const queuedDiscards = queued.filter((q) => q.type === "DISCARD_CARD").length;
  const drawn = motion && orders.length === 0 ? Math.min(motion.drawn, hand.length) : 0;
  // Colour combos (DDR-007 §4): which colours trigger already, which need one more card
  const combos = comboHint(orders);
  const comboColours = new Set<CardColour>([...combos.active, ...combos.oneMore]);
  const comboLine = (c: CardColour) =>
    Object.entries(DEFAULT_COMBOS[c])
      .map(([k, n]) => `+${n} ${k === "credits" ? RESOURCE_NAME : (keywordHandler(k)?.label ?? k)}`)
      .join(", ");
  const equipped = cards.equipped ?? [];

  const drawPile = (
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
  );
  // The hand scrolls on its own, the piles stay in view (owner feedback 2026-12-16)
  const handCards = (
        // The bar keeps the width of a full hand, so it does not jump as cards are played (owner 2026-12-18)
        <div class="card-hand-cards" ref={handRowRef} style={{ "--hand-slots": Math.max(1, cards.handSize) }}>
        {hand.length === 0 && <span class="card-empty">No cards left this round</span>}
        {handSlots.map(({ id, slot }, i) => (
          <CardTile
            key={i >= hand.length - drawn ? `${id}-${slot}-${motion?.key}` : `${id}-${slot}`}
            drawDelayMs={i >= hand.length - drawn ? drawStaggerMs(i - (hand.length - drawn), drawn) : undefined}
            cardId={id}
            slot={slot}
            active={slot === activeSlot}
            disabled={readOnly}
            onClick={() => onHandCard(id, slot)}
            onPointerDown={readOnly || !onCardPointerDown ? undefined : (evt) => onCardPointerDown(id, slot, evt)}
            zoom={zoom}
            full={bar?.tall === true}
            comboReady={!readOnly && comboColours.has(cardDef(id)!.colour) && comboText(id) !== ""}
          />
        ))}
        </div>
  );
  // Click a card, then the discard pile: the same as dropping it there (owner feedback 2026-12-16)
  const discardTarget = !!targeting && !readOnly && !!onDiscardSelected;
  const discardPile = (
          <span
            class={`card-discard-drop card-pile card-pile-discard${discardTarget ? " card-pile-target" : ""}`}
            id="card-discard-drop"
            title={
              discardTarget
                ? `Click to discard ${cardDef(targeting!.cardId)?.name ?? "the selected card"} for free: the refill draws a replacement`
                : `Discard pile: ${cards.discardCount} cards. Drag a hand card here, or click a hand card and then this pile, to discard it for free: the refill draws a replacement`
            }
            role={discardTarget ? "button" : undefined}
            tabIndex={discardTarget ? 0 : undefined}
            onClick={discardTarget ? () => onDiscardSelected!() : undefined}
            onKeyDown={
              discardTarget
                ? (e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onDiscardSelected!();
                  }
                : undefined
            }
          >
            🗑<span class="card-discard-drop-label">Discard</span>
            <span class="card-pile-count">
              {cards.discardCount}
              {queuedDiscards > 0 ? `+${queuedDiscards}` : ""}
            </span>
          </span>
  );
  const scrapPile = <ScrapPile ids={cards.scrapSorted ?? []} />;
  const comboBlock = (combos.active.length > 0 || combos.oneMore.length > 0) ? (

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
      
  ) : null;
  const queuedBlock = queued.length > 0 ? (

        <div class="card-queued-row" id="card-queued">
          {queued.map((q) => (
            <span
              key={q.index}
              class={`card-queued card-queued-${q.type === "BUY_CARD" ? "buy" : q.type === "DISCARD_CARD" ? "discard" : "play"}`}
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
      
  ) : null;

  const marketMeta = (
    <span class="card-panel-meta">
      {RESOURCE_NAME}: {credits}
      {cards.extraDraw > 0 ? ` · +${cards.extraDraw} cards next round` : ""}
    </span>
  );
  const marketOffers = (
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
  );
  const handPart = (
    <>
      <h3 class="card-panel-title">
        Hand{" "}
        <span class="card-panel-meta">
          {hand.length} cards · draw {cards.drawCount} · discard {cards.discardCount}
          {(cards.scrapSorted?.length ?? 0) > 0 ? ` · scrapped ${cards.scrapSorted!.length}` : ""}
          {equipped.length > 0 ? ` · equipped ${equipped.length}` : ""}
        </span>
        {bar && (
          <button
            type="button"
            class="card-bar-toggle"
            id="btn-card-bar-size"
            aria-pressed={bar.tall}
            title={bar.tall ? "Smaller cards (hover a card to enlarge it)" : "Full-size cards with every rule, readable without hovering"}
            onClick={bar.onToggleTall}
          >
            {bar.tall ? "▾ Smaller" : "▴ Larger"}
          </button>
        )}
      </h3>
      {/* With the card bar the prompt is a banner on the map (CardTargetingPrompt in App) */}
      {!bar && <CardTargetingPrompt view={view} targeting={targeting} onCancel={onCancelTargeting} />}
      {bar ? (
        // Card bar (owner Q31): the piles stacked on the left, the hand (scrolls sideways), played
        // cards and combos (scroll, never taller)
        <div class="card-row card-bar-row" id="card-hand">
          <div class="card-piles">
            {drawPile}
            {discardPile}
            {scrapPile}
          </div>
          {handCards}
          <div class="card-bar-info">
            <div class="card-bar-info-inner">
              {comboBlock}
              {queuedBlock}
              {!comboBlock && !queuedBlock && <span class="card-bar-info-empty">Played cards and combos show here</span>}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div class="card-row" id="card-hand">
            {drawPile}
            {handCards}
            {discardPile}
            {scrapPile}
          </div>
          {comboBlock}
          {queuedBlock}
        </>
      )}
    </>
  );

  const marketPart = (
    <>
      <h3 class="card-panel-title">Market {marketMeta}</h3>
      {marketOffers}
    </>
  );

  return (
    <div
      class={`card-panel card-panel-${part}${bar?.tall ? " card-bar-tall" : ""}`}
      id={part === "market" ? "card-market-panel" : "card-panel"}
    >
      {showHand && handPart}
      {showMarket && marketPart}
    </div>
  );
}

/** Gap between the market cards (px), the same as `.market-cards` in the CSS. */
const MARKET_GAP_PX = 10;
/** Below this shrink a market card lifts to full size on hover. */
const MARKET_LIFT_BELOW = 0.97;

/**
 * The market as the right side panel on wide screens (owner feedback 2026-12-17): credits on
 * top, the offers as full cards with every rule, stacked vertically; click a card to buy it.
 * When they do not fit, all cards shrink together and keep their shape (`marketFit`), and
 * hovering lifts a shrunk card to full size in place (the card zoom).
 */
export function MarketPanel({
  view,
  orders,
  onBuy,
  readOnly,
  zoom,
}: {
  view: PlayerView;
  orders: readonly Order[];
  onBuy: (cardId: string) => void;
  readOnly?: boolean;
  zoom?: CardZoomHandlers;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<(MarketFit & { width: number; height: number }) | null>(null);
  const cards = view.cards;
  const offers = cards ? offersLeft(view, orders) : [];
  // Sized for the round's offers, so buying one does not make the others jump in size
  const slots = Math.max(offers.length, cards?.offers.length ?? 0);
  const offersKey = offers.join("|");
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      // The cards share one size (the largest growth any of them needed, cardFit.ts)
      equalizeCardRow(list);
      const card = list.querySelector<HTMLElement>(".gallery-card");
      if (!card) return;
      const size = { width: card.offsetWidth, height: card.offsetHeight };
      const style = getComputedStyle(list);
      const area = {
        width: list.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0"),
        height: list.clientHeight - parseFloat(style.paddingTop || "0") - parseFloat(style.paddingBottom || "0"),
      };
      const next = { ...marketFit(area, size, slots, MARKET_GAP_PX), ...size };
      setFit((prev) =>
        prev &&
        Math.abs(prev.scale - next.scale) < 0.001 &&
        prev.columns === next.columns &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [offersKey, slots]);
  if (!cards) return null;
  const credits = creditsLeft(view, orders);
  const scale = fit?.scale ?? 1;
  return (
    <div class="market-panel-inner" id="card-market-panel">
      <div class="market-panel-head">
        <h3 class="market-panel-title">Market</h3>
        <span class="market-panel-credits" title={`${RESOURCE_NAME} left this round`}>
          ◈ {credits} {RESOURCE_NAME}
        </span>
      </div>
      <div class="market-panel-hint">
        Click a card to buy it: it goes to your discard pile.
        {cards.extraDraw > 0 ? ` +${cards.extraDraw} cards next round.` : ""}
      </div>
      <div
        class="market-cards"
        id="card-market"
        ref={listRef}
        style={fit ? { gridTemplateColumns: `repeat(${fit.columns}, ${fit.width * scale}px)` } : undefined}
      >
        {offers.length === 0 && <span class="card-empty">Nothing left on offer</span>}
        {offers.map((id, i) => {
          const cost = cardDef(id)?.cost ?? 0;
          return (
            <div
              key={`${id}-${i}`}
              class="market-card"
              style={fit ? { width: `${fit.width * scale}px`, height: `${fit.height * scale}px` } : undefined}
            >
              <div class="market-card-scale" style={{ transform: `scale(${scale})` }}>
                <CardTile
                  cardId={id}
                  full
                  lift={scale < MARKET_LIFT_BELOW}
                  disabled={readOnly || cost > credits}
                  title={`Buy ${cardDef(id)?.name} for ${cost} ${RESOURCE_NAME}: ${cardText(id)}. Goes to your discard pile.`}
                  onClick={() => onBuy(id)}
                  zoom={zoom}
                  source="market"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
