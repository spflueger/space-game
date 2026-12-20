/**
 * The fanned hand (DDR-013 §5): cards on a slight arc at the bottom, overlapping, the top
 * FAN_VISIBLE share visible. The selected card slides up out of the fan, fully visible, and the others close
 * the gap. When the hand is too large to stay readable, only a window of cards is spread out and
 * the player swipes along the fan; the rest wait stacked at the edges. Pure: positions only.
 */

export interface FanInput {
  /** Cards in the hand */
  count: number;
  /** Width the fan may use, px */
  width: number;
  cardWidth: number;
  cardHeight: number;
  /** Index of the selected card, or null */
  selected: number | null;
  /** First card of the readable window (large hands), clamped */
  offset?: number;
}

export interface FanCard {
  /** Centre of the card, px from the fan's left edge */
  x: number;
  /** Downward shift, px: 0 at the middle of the arc, more at the ends; negative when lifted */
  y: number;
  /** Degrees, clockwise */
  rotate: number;
  /** Stacking order: later cards on top, the selected card above all */
  z: number;
  /** Spread out and readable (false: stacked at an edge, outside the window) */
  inWindow: boolean;
  selected: boolean;
}

export interface FanLayout {
  cards: FanCard[];
  /** Distance between the centres of neighbouring cards in the window, px */
  step: number;
  /** First card of the window, after clamping */
  offset: number;
  /** Largest valid offset (0: the whole hand fits) */
  maxOffset: number;
}

/** Neighbours overlap a little even when there is room: like cards held in a hand. */
export const FAN_NATURAL_STEP = 0.82;
/** Least visible part of a covered card (its left side: cost, name, colour, action cost). */
export const FAN_MIN_STEP = 0.5;
/** Rotation of the outermost card of a full window, degrees. */
export const FAN_MAX_ROTATE = 12;
/** How far the outermost card sits lower than the middle one, as a share of the card height. */
export const FAN_ARC_DEPTH = 0.08;
/** Share of a card's height the fan shows; `--fan-visible` in style.css must match. */
export const FAN_VISIBLE = 0.7;
/** Stacked cards outside the window: px between them. */
export const FAN_STACK_STEP = 4;

export function fanLayout(input: FanInput): FanLayout {
  const { count, width, cardWidth, cardHeight } = input;
  if (count <= 0) return { cards: [], step: 0, offset: 0, maxOffset: 0 };
  const selected = input.selected !== null && input.selected >= 0 && input.selected < count ? input.selected : null;
  // The selected card leaves the fan; the others close the gap
  const fanned = selected === null ? count : count - 1;

  const room = Math.max(0, width - cardWidth);
  const natural = cardWidth * FAN_NATURAL_STEP;
  const min = cardWidth * FAN_MIN_STEP;
  // Cards that fit at the smallest readable step (at least one)
  const fit = Math.max(1, Math.floor(room / min) + 1);
  const windowSize = Math.min(fanned, fit);
  const maxOffset = Math.max(0, fanned - windowSize);
  const offset = Math.min(maxOffset, Math.max(0, Math.round(input.offset ?? 0)));
  const step = windowSize <= 1 ? 0 : Math.min(natural, room / (windowSize - 1));
  const span = step * (windowSize - 1);
  const left = (width - span) / 2;
  const half = (windowSize - 1) / 2;

  const cards: FanCard[] = [];
  let pos = 0; // position among the fanned cards
  for (let i = 0; i < count; i++) {
    if (i === selected) {
      // Placed after the loop, centred over the gap it left
      cards.push({ x: 0, y: 0, rotate: 0, z: count + 1, inWindow: true, selected: true });
      continue;
    }
    const w = pos - offset; // position in the window
    if (w < 0) {
      // Before the window: a thin stack at the left edge
      cards.push({ x: left - (offset - pos) * FAN_STACK_STEP, y: arcY(-1, cardHeight), rotate: -FAN_MAX_ROTATE, z: pos, inWindow: false, selected: false });
    } else if (w >= windowSize) {
      cards.push({ x: left + span + (w - windowSize + 1) * FAN_STACK_STEP, y: arcY(1, cardHeight), rotate: FAN_MAX_ROTATE, z: count - pos, inWindow: false, selected: false });
    } else {
      // −1 … 1 across the window; a full window bends to FAN_MAX_ROTATE, a small hand less
      const t = half === 0 ? 0 : (w - half) / half;
      const bend = Math.min(1, (windowSize - 1) / 4);
      cards.push({ x: left + w * step, y: arcY(t * bend, cardHeight), rotate: t * bend * FAN_MAX_ROTATE, z: count + w - windowSize, inWindow: true, selected: false });
    }
    pos++;
  }

  if (selected !== null) {
    // Over the gap between its old neighbours, kept inside the fan's width
    const before = cards.slice(0, selected).filter((c) => c.inWindow).at(-1);
    const after = cards.slice(selected + 1).find((c) => c.inWindow);
    const x = before && after ? (before.x + after.x) / 2 : before ? before.x + step / 2 : after ? after.x - step / 2 : width / 2;
    const half = cardWidth / 2;
    cards[selected] = {
      ...cards[selected]!,
      x: Math.min(width - half, Math.max(half, x)),
      // Only the top FAN_VISIBLE shows in the fan: lifting by the rest shows all of it
      y: -cardHeight * (1 - FAN_VISIBLE),
    };
  }
  return { cards, step, offset, maxOffset };
}

function arcY(t: number, cardHeight: number): number {
  return t * t * cardHeight * FAN_ARC_DEPTH;
}

/**
 * A tap on a hand card (DDR-013 §5): the first tap selects it (it slides out), a tap on the
 * selected card plays it. `direct`: the hand is where a target is picked (Scrap), so the tap
 * plays at once and the selection stays. `mouse`: hovering already slid the card out, so a click
 * plays it at once and nothing stays selected.
 */
export function fanTap(
  selected: number | null,
  tapped: number,
  direct: boolean,
  mouse = false,
): { selected: number | null; play: boolean } {
  if (direct) return { selected, play: true };
  if (mouse) return { selected: null, play: true };
  if (selected === tapped) return { selected: null, play: true };
  return { selected: tapped, play: false };
}

/** Least horizontal travel before a press on a large fan becomes a swipe, px. */
export const FAN_SWIPE_PX = 14;

/**
 * Whether a press that moved (dx, dy) is a swipe along the fan rather than a drag to the map:
 * only on a fan with a window to move, and mostly sideways.
 */
export function isFanSwipe(dx: number, dy: number, canSwipe: boolean): boolean {
  return canSwipe && Math.abs(dx) >= FAN_SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** The window's offset after a swipe of `dx` px (right shows earlier cards), clamped. */
export function fanSwipeOffset(startOffset: number, dx: number, step: number, maxOffset: number): number {
  const moved = step > 0 ? Math.round(-dx / step) : 0;
  return Math.min(maxOffset, Math.max(0, startOffset + moved));
}

/** The offset that brings the fanned card at position `pos` into a window of `windowSize`. */
export function revealOffset(pos: number, offset: number, windowSize: number, maxOffset: number): number {
  const next = pos < offset ? pos : pos >= offset + windowSize ? pos - windowSize + 1 : offset;
  return Math.min(maxOffset, Math.max(0, next));
}

/** Top of a fan card below the fan's top edge, px (`.fan-slot { top }` in style.css). */
export const FAN_SLOT_TOP = 8;
/** Gap between the lifted card and the decision bar above it, px. */
export const FAN_DECISION_GAP = 8;

/**
 * Where the choice or confirm bar of the lifted card goes (DDR-013 §5): just above the card, so
 * the card does not cover it, centred on it but kept inside the fan's width. `left` and `top` are
 * the bar's top-left corner in the fan; `reserve` is the room it needs above the fan's top edge
 * (the phone sheet scrolls and would cut it off otherwise).
 */
export function decisionPlacement(
  cardX: number,
  cardY: number,
  fanWidth: number,
  bar: { width: number; height: number },
): { left: number; top: number; reserve: number } {
  const bottom = FAN_SLOT_TOP + cardY - FAN_DECISION_GAP;
  const top = bottom - bar.height;
  const left = bar.width >= fanWidth ? (fanWidth - bar.width) / 2 : Math.min(fanWidth - bar.width, Math.max(0, cardX - bar.width / 2));
  return { left, top, reserve: Math.max(0, -top) };
}

/**
 * Cards the desktop card bar makes room for (owner 2026-12-20): at least the room's hand size,
 * more when the hand holds more (extra draws), so the fan stays spread out and swiping is only
 * needed when the screen runs out of width. `held` is the hand the server dealt, with cards
 * played this round still in it, so playing a card does not shrink the bar (owner 2026-12-18).
 */
export function fanSlots(handSize: number, held: number): number {
  return Math.max(1, handSize, held);
}
