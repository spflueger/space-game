/**
 * Input type of the device (SPEC §3.9), independent of the screen layout (`layout.ts`): the layout
 * follows the screen size (`wide`, `sheet`, `side`), the input type follows how the player points.
 * A tablet is the wide layout with touch input; a small laptop window is a compact layout with
 * mouse input. Published as `html[data-input]`; touch styles and touch gestures (long-press zoom,
 * finger-sized targets) key on it, mouse-only behaviour (hover zoom) on `mouse`.
 */

export type InputMode = "mouse" | "touch";

/** Media query of a precise pointer that can hover: a mouse or a trackpad. */
export const MOUSE_QUERY = "(hover: hover) and (pointer: fine)";

/**
 * The input type from the device's primary pointer: `mouse` when it can hover precisely, else
 * `touch` (phones, tablets, styluses without hover).
 */
export function inputModeFrom(primaryHoversPrecisely: boolean): InputMode {
  return primaryHoversPrecisely ? "mouse" : "touch";
}

/** The input type of this browser now (mouse when the query cannot be asked, e.g. in tests). */
export function readInputMode(win: Pick<Window, "matchMedia"> | undefined = typeof window === "undefined" ? undefined : window): InputMode {
  if (!win || typeof win.matchMedia !== "function") return "mouse";
  return inputModeFrom(win.matchMedia(MOUSE_QUERY).matches);
}

/**
 * Whether the page runs with touch input: the published `html[data-input]` if set, else asked
 * now. For code outside components (pointer handlers, sizing helpers).
 */
export function isTouchInput(): boolean {
  const published = typeof document === "undefined" ? undefined : document.documentElement?.dataset?.input;
  if (published === "touch" || published === "mouse") return published === "touch";
  return readInputMode() === "touch";
}
