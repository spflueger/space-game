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
 * The leader line from a zoom note to the bubble it explains, in zoom-box coordinates. The note
 * sits right of the card; the line starts at the tip of its arrow (`tip` px left of the note) and
 * runs straight to the bubble when level with it, else across to the bubble's centre and then up
 * (or down) to it. Notes ordered by bubble from right to left give lines that never cross.
 */
export function noteLeader(note: Box, bubble: Box, tip = 5): { d: string; end: { x: number; y: number } } {
  const y = (note.top + note.bottom) / 2;
  const x0 = note.left - tip;
  if (y >= bubble.top && y <= bubble.bottom) {
    return { d: `M${x0} ${y}H${bubble.right}`, end: { x: bubble.right, y } };
  }
  const x = (bubble.left + bubble.right) / 2;
  const endY = y > bubble.bottom ? bubble.bottom : bubble.top;
  return { d: `M${x0} ${y}H${x}V${endY}`, end: { x, y: endY } };
}
