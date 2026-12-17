import { useState, useLayoutEffect } from "preact/hooks";
import { cardBarTabs, layoutMode, type LayoutMode } from "./layout.js";

const COARSE_QUERY = "(pointer: coarse)";

function readLayoutMode(): LayoutMode {
  const coarse = typeof window.matchMedia === "function" && window.matchMedia(COARSE_QUERY).matches;
  return layoutMode(window.innerWidth, window.innerHeight, coarse);
}

/**
 * Tracks the current layout mode and publishes it as `document.documentElement.dataset.layout`
 * (`wide`, `sheet` or `side`). All compact CSS keys off that attribute. Call it before any early
 * return in `App` so the attribute is also set while the lobby is showing.
 */
export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(readLayoutMode);

  // Set before paint, so the first frame already has the right layout.
  useLayoutEffect(() => {
    document.documentElement.dataset.layout = mode;
  }, [mode]);

  useLayoutEffect(() => {
    const update = () => setMode(readLayoutMode());
    const pointerQuery =
      typeof window.matchMedia === "function" ? window.matchMedia(COARSE_QUERY) : null;
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    pointerQuery?.addEventListener("change", update);
    update();
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      pointerQuery?.removeEventListener("change", update);
    };
  }, []);

  return mode;
}

/** Whether the card bar uses tabs for played cards and market (layout.ts `cardBarTabs`). */
export function useCardBarTabs(): boolean {
  const [tabs, setTabs] = useState(() => cardBarTabs(window.innerWidth));
  useLayoutEffect(() => {
    const update = () => setTabs(cardBarTabs(window.innerWidth));
    window.addEventListener("resize", update);
    update();
    return () => window.removeEventListener("resize", update);
  }, []);
  return tabs;
}
