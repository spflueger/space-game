import { LONG_PRESS_MS, LONG_PRESS_SLOP_PX } from "./cardZoom.js";

/**
 * A long-press on touch (SPEC §3.8.1): call from a `pointerdown`. When the finger rests for
 * LONG_PRESS_MS without moving more than LONG_PRESS_SLOP_PX, `onLongPress` runs and the click that
 * the release would cause is swallowed, so a long-press on a market card never buys it. A move,
 * a release or a cancel before that ends it. Mouse presses are ignored (they hover instead).
 */
export function startLongPress(evt: PointerEvent, onLongPress: (el: Element) => void): void {
  if (evt.pointerType === "mouse" || evt.button > 0) return;
  const el = evt.currentTarget as Element | null;
  if (!el) return;
  const { pointerId, clientX: x0, clientY: y0 } = evt;
  let timer: number | null = window.setTimeout(() => {
    timer = null;
    stop();
    // The release after a long-press must not click the card
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 600);
    onLongPress(el);
  }, LONG_PRESS_MS);
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === pointerId && Math.hypot(e.clientX - x0, e.clientY - y0) > LONG_PRESS_SLOP_PX) stop();
  };
  const onEnd = (e: PointerEvent) => {
    if (e.pointerId === pointerId) stop();
  };
  function stop() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onEnd);
    window.removeEventListener("pointercancel", onEnd);
  }
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onEnd);
  window.addEventListener("pointercancel", onEnd);
}
