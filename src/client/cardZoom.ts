/**
 * The enlarged card next to a hovered (mouse) or "i"-tapped (touch) card: where it goes. Pure, so
 * it is tested without a browser. The zoom goes to the right of the card if it fits, else to the
 * left, else above or below; it always stays inside the viewport.
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Default hover delay before the zoom opens (ms). */
export const DEFAULT_CARD_ZOOM_DELAY_MS = 300;

export function zoomPosition(
  anchor: Box,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 10,
  margin = 8
): { left: number; top: number } {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)));
  const midY = (anchor.top + anchor.bottom) / 2;
  const top = clamp(midY - size.height / 2, margin, viewport.height - size.height - margin);
  if (anchor.right + gap + size.width + margin <= viewport.width) return { left: anchor.right + gap, top };
  if (anchor.left - gap - size.width >= margin) return { left: anchor.left - gap - size.width, top };
  // Neither side fits (narrow phone): above the card if it fits, else below, centred horizontally
  const left = clamp((anchor.left + anchor.right) / 2 - size.width / 2, margin, viewport.width - size.width - margin);
  if (anchor.top - gap - size.height >= margin) return { left, top: anchor.top - gap - size.height };
  return { left, top: clamp(anchor.bottom + gap, margin, viewport.height - size.height - margin) };
}

/**
 * The leader line from a zoom note to the bubble it explains, in zoom-box coordinates. The bubbles
 * sit along the top of the card and the notes to its right, so the line never crosses the card
 * face (owner feedback 2026-12-19): from the bubble straight up into a lane above the card, right
 * into the gap between card and notes, down to the note and into the tip of its arrow (`tip` px
 * left of the note). Line `slot` of `count` (bubbles and notes both in order from left to right,
 * top to bottom) nests outside the lines after it: the leftmost bubble takes the highest lane and
 * the gap column nearest the notes, so the lines never cross.
 */
export function noteLeader(
  note: Box,
  bubble: Box,
  card: Box,
  slot: number,
  count: number,
  tip = 5,
  lane = 4
): { d: string; end: { x: number; y: number } } {
  const outer = count - 1 - slot;
  const x = (bubble.left + bubble.right) / 2;
  const laneY = card.top - lane * (outer + 1);
  const gap = note.left - tip - card.right;
  const step = Math.min(lane, gap / (count + 1));
  const gapX = card.right + step * (count - slot);
  const y = (note.top + note.bottom) / 2;
  const r = (v: number) => Math.round(v * 10) / 10;
  return {
    d: `M${r(note.left - tip)} ${r(y)}H${r(gapX)}V${r(laneY)}H${r(x)}V${r(bubble.top)}`,
    end: { x: r(x), y: r(bubble.top) },
  };
}

/**
 * The hover lift with a mouse (owner feedback 2026-12-16: "as if you pick up the card to read it"):
 * the enlarged card grows out of the hovered card itself instead of popping up beside it. The card
 * part (`cardWidth` px wide, the notes sit to its right) is centred on the hovered card and raised
 * by `raise` px, then the whole box is clamped inside the viewport (a card in a bottom bar is
 * pushed up from the bottom edge).
 */
export function liftPosition(
  anchor: Box,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  cardWidth = size.width,
  raise = 12,
  margin = 8
): { left: number; top: number } {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)));
  const left = (anchor.left + anchor.right) / 2 - cardWidth / 2;
  const top = (anchor.top + anchor.bottom) / 2 - size.height / 2 - raise;
  return {
    left: clamp(left, margin, viewport.width - size.width - margin),
    top: clamp(top, margin, viewport.height - size.height - margin),
  };
}

/** The touch zoom (long-press): the card with its notes in the middle of the screen. */
export function centrePosition(
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 8
): { left: number; top: number } {
  return {
    left: Math.max(margin, (viewport.width - size.width) / 2),
    top: Math.max(margin, (viewport.height - size.height) / 2),
  };
}

/** How long a finger rests on a card before its zoom opens (ms). */
export const LONG_PRESS_MS = 400;
/** Movement (px) that turns a press into a drag or a scroll, so no long-press. */
export const LONG_PRESS_SLOP_PX = 10;

/** The one-time touch hint "Long-press a card for details" is shown until the first long-press. */
export const LONG_PRESS_HINT_KEY = "space_game_hint_long_press";

export function longPressHintSeen(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(LONG_PRESS_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLongPressHintSeen(storage: Pick<Storage, "setItem"> | null): void {
  try {
    storage?.setItem(LONG_PRESS_HINT_KEY, "1");
  } catch {
    // Storage blocked: the hint shows again next time
  }
}
