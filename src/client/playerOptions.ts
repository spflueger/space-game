/**
 * Personal display options of one player (T93). They live in this browser only (localStorage),
 * never in the room settings: the right icon size depends on the player's own screen.
 * New options (for example sound volumes) are added as new fields with a default and a clamp.
 */

export const PLAYER_OPTIONS_STORAGE_KEY = "space_game_player_options";

/** Smallest and largest map icon size factor (50% .. 200%). */
export const ICON_SCALE_MIN = 0.5;
export const ICON_SCALE_MAX = 2;

export interface PlayerOptions {
  /** Factor for badges, planned-order arrows and numbers, popup buttons and replay labels */
  iconScale: number;
}

export const DEFAULT_PLAYER_OPTIONS: PlayerOptions = { iconScale: 1 };

/** Minimal storage interface (localStorage in the browser, a stub in tests). */
export interface OptionsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Icon scale in [ICON_SCALE_MIN, ICON_SCALE_MAX], rounded to whole percent; junk gives the default. */
export function clampIconScale(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_PLAYER_OPTIONS.iconScale;
  const clamped = Math.max(ICON_SCALE_MIN, Math.min(ICON_SCALE_MAX, n));
  return Math.round(clamped * 100) / 100;
}

/** Every field checked and clamped, unknown fields dropped, missing fields defaulted. */
export function normalizePlayerOptions(raw: unknown): PlayerOptions {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    iconScale: "iconScale" in obj ? clampIconScale(obj.iconScale) : DEFAULT_PLAYER_OPTIONS.iconScale,
  };
}

export function loadPlayerOptions(storage: OptionsStorage | null): PlayerOptions {
  if (!storage) return { ...DEFAULT_PLAYER_OPTIONS };
  try {
    const raw = storage.getItem(PLAYER_OPTIONS_STORAGE_KEY);
    return raw ? normalizePlayerOptions(JSON.parse(raw)) : { ...DEFAULT_PLAYER_OPTIONS };
  } catch {
    return { ...DEFAULT_PLAYER_OPTIONS };
  }
}

export function savePlayerOptions(storage: OptionsStorage | null, options: PlayerOptions): PlayerOptions {
  const normalized = normalizePlayerOptions(options);
  try {
    storage?.setItem(PLAYER_OPTIONS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Storage full or blocked (private mode): the options still apply for this session
  }
  return normalized;
}

/** The browser's localStorage, or null where it is not available. */
export function browserOptionsStorage(): OptionsStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
