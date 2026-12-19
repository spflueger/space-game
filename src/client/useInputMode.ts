import { useLayoutEffect, useState } from "preact/hooks";
import { MOUSE_QUERY, readInputMode, type InputMode } from "./inputMode.js";

/**
 * Tracks the input type (inputMode.ts) and publishes it as `document.documentElement.dataset.input`
 * (`mouse` or `touch`), next to the layout's `data-layout`. It changes when the device does (e.g.
 * a tablet with a keyboard dock and trackpad attached).
 */
export function useInputMode(): InputMode {
  const [mode, setMode] = useState<InputMode>(() => readInputMode());

  useLayoutEffect(() => {
    document.documentElement.dataset.input = mode;
  }, [mode]);

  useLayoutEffect(() => {
    const query = typeof window.matchMedia === "function" ? window.matchMedia(MOUSE_QUERY) : null;
    const update = () => setMode(readInputMode());
    query?.addEventListener("change", update);
    update();
    return () => query?.removeEventListener("change", update);
  }, []);

  return mode;
}
