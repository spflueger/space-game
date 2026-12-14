import { describe, it, expect } from "vitest";
import {
  clampIconScale,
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
    expect(clampIconScale("abc")).toBe(1);
    expect(clampIconScale(Number.NaN)).toBe(1);
    expect(clampIconScale(undefined)).toBe(1);
  });

  it("defaults missing or broken storage", () => {
    expect(loadPlayerOptions(null)).toEqual(DEFAULT_PLAYER_OPTIONS);
    expect(loadPlayerOptions(memoryStorage())).toEqual(DEFAULT_PLAYER_OPTIONS);
    expect(loadPlayerOptions(memoryStorage({ [PLAYER_OPTIONS_STORAGE_KEY]: "{not json" }))).toEqual(
      DEFAULT_PLAYER_OPTIONS
    );
    expect(normalizePlayerOptions({ iconScale: 9, junk: true })).toEqual({ iconScale: 2 });
    expect(normalizePlayerOptions(null)).toEqual(DEFAULT_PLAYER_OPTIONS);
  });

  it("saves clamped values and loads them back", () => {
    const storage = memoryStorage();
    expect(savePlayerOptions(storage, { iconScale: 0.2 })).toEqual({ iconScale: 0.5 });
    expect(loadPlayerOptions(storage)).toEqual({ iconScale: 0.5 });
    savePlayerOptions(storage, { iconScale: 1.4 });
    expect(JSON.parse(storage.data[PLAYER_OPTIONS_STORAGE_KEY]!)).toEqual({ iconScale: 1.4 });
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
    expect(savePlayerOptions(broken, { iconScale: 1.5 })).toEqual({ iconScale: 1.5 });
  });
});
