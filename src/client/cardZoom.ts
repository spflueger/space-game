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
