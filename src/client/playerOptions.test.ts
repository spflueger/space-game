import { describe, it, expect } from "vitest";
import {
  clampIconScale,
  clampVolume,
  DEFAULT_PLAYER_OPTIONS,
  ICON_SCALE_MAX,
  ICON_SCALE_MIN,
  loadPlayerOptions,
  normalizePlayerOptions,
  PLAYER_OPTIONS_STORAGE_KEY,
  savePlayerOptions,
  type OptionsStorage,
} from "./playerOptions.js";

function memoryStorage(initial: Record<string, string> = {}): OptionsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("player options (T93)", () => {
  it("clamps the icon scale to 50%..200% and rounds to whole percent", () => {
    expect(clampIconScale(0.1)).toBe(ICON_SCALE_MIN);
    expect(clampIconScale(5)).toBe(ICON_SCALE_MAX);
    expect(clampIconScale(1.234)).toBe(1.23);
    expect(clampIconScale("1.5")).toBe(1.5);
    expect(clampIconScale("abc")).toBe(0.7);
    expect(clampIconScale(Number.NaN)).toBe(0.7);
    expect(clampIconScale(undefined)).toBe(0.7);
  });

  it("defaults missing or broken storage", () => {
    expect(loadPlayerOptions(null)).toEqual(DEFAULT_PLAYER_OPTIONS);
    expect(loadPlayerOptions(memoryStorage())).toEqual(DEFAULT_PLAYER_OPTIONS);
    expect(loadPlayerOptions(memoryStorage({ [PLAYER_OPTIONS_STORAGE_KEY]: "{not json" }))).toEqual(
      DEFAULT_PLAYER_OPTIONS
    );
    expect(normalizePlayerOptions({ iconScale: 9, junk: true })).toEqual({ ...DEFAULT_PLAYER_OPTIONS, iconScale: 2 });
    expect(normalizePlayerOptions(null)).toEqual(DEFAULT_PLAYER_OPTIONS);
  });

  it("saves clamped values and loads them back", () => {
    const storage = memoryStorage();
    const small = { ...DEFAULT_PLAYER_OPTIONS, iconScale: 0.5 };
    expect(savePlayerOptions(storage, { ...DEFAULT_PLAYER_OPTIONS, iconScale: 0.2 })).toEqual(small);
    expect(loadPlayerOptions(storage)).toEqual(small);
    savePlayerOptions(storage, { ...DEFAULT_PLAYER_OPTIONS, iconScale: 1.4 });
    expect(JSON.parse(storage.data[PLAYER_OPTIONS_STORAGE_KEY]!)).toEqual({ ...DEFAULT_PLAYER_OPTIONS, iconScale: 1.4 });
  });

  it("keeps working when storage throws", () => {
    const broken: OptionsStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadPlayerOptions(broken)).toEqual(DEFAULT_PLAYER_OPTIONS);
    expect(savePlayerOptions(broken, { ...DEFAULT_PLAYER_OPTIONS, iconScale: 1.5 })).toEqual({
      ...DEFAULT_PLAYER_OPTIONS,
      iconScale: 1.5,
    });
  });

  it("clamps the sound options (T101) and keeps old saves without them working", () => {
    expect(clampVolume(150, 80)).toBe(100);
    expect(clampVolume(-5, 80)).toBe(0);
    expect(clampVolume(33.6, 80)).toBe(34);
    expect(clampVolume("40", 80)).toBe(40);
    expect(clampVolume("", 80)).toBe(80);
    expect(clampVolume(null, 50)).toBe(50);
    // A save from before the sound options: icon size kept, sound defaults filled in
    expect(normalizePlayerOptions({ iconScale: 1.5 })).toEqual({ ...DEFAULT_PLAYER_OPTIONS, iconScale: 1.5 });
    expect(normalizePlayerOptions({ soundMuted: "yes", masterVolume: 999 })).toEqual({
      ...DEFAULT_PLAYER_OPTIONS,
      masterVolume: 100,
    });
    expect(normalizePlayerOptions({ music: "B", musicVolume: 120 })).toMatchObject({ music: "B", musicVolume: 100 });
    expect(normalizePlayerOptions({ music: "C" }).music).toBe("off");
    expect(DEFAULT_PLAYER_OPTIONS).toMatchObject({ music: "off", musicVolume: 15 });
    expect(DEFAULT_PLAYER_OPTIONS).toMatchObject({ soundMuted: false, masterVolume: 80, effectsVolume: 65, interfaceVolume: 80 });
  });

  it("keeps the card zoom delay to its choices, default 300 ms", () => {
    expect(DEFAULT_PLAYER_OPTIONS.cardZoomDelayMs).toBe(300);
    expect(normalizePlayerOptions({ cardZoomDelayMs: 0 }).cardZoomDelayMs).toBe(0);
    expect(normalizePlayerOptions({ cardZoomDelayMs: 600 }).cardZoomDelayMs).toBe(600);
    expect(normalizePlayerOptions({ cardZoomDelayMs: 250 }).cardZoomDelayMs).toBe(300);
    expect(normalizePlayerOptions({ cardZoomDelayMs: "150" }).cardZoomDelayMs).toBe(300);
  });
});
