/**
 * Personal display options of one player (T93). They live in this browser only (localStorage),
 * never in the room settings: the right icon size depends on the player's own screen.
 * New options are added as new fields with a default and a clamp; the sound options came with T101.
 */

import type { MusicChoice } from "./sound/music.js";

export const PLAYER_OPTIONS_STORAGE_KEY = "space_game_player_options";

/** Smallest and largest map icon size factor (50% .. 200%). */
export const ICON_SCALE_MIN = 0.5;
export const ICON_SCALE_MAX = 2;

export interface PlayerOptions {
  /** Factor for badges, planned-order arrows and numbers, popup buttons and replay labels */
  iconScale: number;
  /** All game sounds off (T101) */
  soundMuted: boolean;
  /** Volumes in whole percent, 0..100 (T101) */
  masterVolume: number;
  effectsVolume: number;
  interfaceVolume: number;
  /** Background music piece, off by default (T102) */
  music: MusicChoice;
  musicVolume: number;
  /** Hover time before a card's enlarged view opens, in ms; 0 = off (only the "i" button) */
  cardZoomDelayMs: number;
  /** Deep Space: draw the planets' hit circles and the fleets' vision on the map (owner Q23) */
  showRanges: boolean;
}

/** The choices of the card zoom delay (ms); 0 = off. */
export const CARD_ZOOM_DELAYS: readonly number[] = Object.freeze([0, 150, 300, 600, 1000]);

export const DEFAULT_PLAYER_OPTIONS: PlayerOptions = {
  iconScale: 0.7,
  soundMuted: false,
  masterVolume: 80,
  effectsVolume: 65,
  interfaceVolume: 80,
  music: "off",
  musicVolume: 15,
  cardZoomDelayMs: 300,
  showRanges: false,
};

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

/** A volume in whole percent 0..100; junk gives `fallback`. */
export function clampVolume(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(100, n)));
}

/** Every field checked and clamped, unknown fields dropped, missing fields defaulted. */
export function normalizePlayerOptions(raw: unknown): PlayerOptions {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_PLAYER_OPTIONS;
  return {
    iconScale: "iconScale" in obj ? clampIconScale(obj.iconScale) : d.iconScale,
    soundMuted: typeof obj.soundMuted === "boolean" ? obj.soundMuted : d.soundMuted,
    masterVolume: clampVolume(obj.masterVolume, d.masterVolume),
    effectsVolume: clampVolume(obj.effectsVolume, d.effectsVolume),
    interfaceVolume: clampVolume(obj.interfaceVolume, d.interfaceVolume),
    music: obj.music === "A" || obj.music === "B" || obj.music === "off" ? obj.music : d.music,
    musicVolume: clampVolume(obj.musicVolume, d.musicVolume),
    cardZoomDelayMs: CARD_ZOOM_DELAYS.includes(obj.cardZoomDelayMs as number) ? (obj.cardZoomDelayMs as number) : d.cardZoomDelayMs,
    showRanges: typeof obj.showRanges === "boolean" ? obj.showRanges : d.showRanges,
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
