import { describe, it, expect } from "vitest";
import {
  BUILT_IN_PRESETS,
  deleteCustomPreset,
  exportPresets,
  importPresets,
  loadCustomPresets,
  matchingPreset,
  saveCustomPreset,
  type PresetStorage,
} from "./presets.js";
import { CLASSIC_RULES, NEW_RULES } from "../config.js";
import { DEFAULT_MARKET_DECK } from "../engine/cards.js";

function memoryStorage(): PresetStorage & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("game mode presets and deck settings (DDR-004, DDR-005)", () => {
  it("matches each mode preset only with its own modes", () => {
    for (const p of BUILT_IN_PRESETS) {
      expect(matchingPreset({ ...p.values, seed: 3 }, BUILT_IN_PRESETS)).toBe(p.name);
    }
    expect(
      matchingPreset({ ...NEW_RULES, cardMode: "commandDeck", actionBudgetMode: "deck", creditsExpire: true, marketDeck: DEFAULT_MARKET_DECK }, BUILT_IN_PRESETS)
    ).toBe(
      "Command Deck"
    );
    // The default market has the equip cards by their price (DDR-010 §8)
    expect(DEFAULT_MARKET_DECK).toMatchObject({ longRangeScanner: 2, autoFactory: 2, laserTower: 2, courier: 3 });
  });

  it("saves the deck count tables with a custom preset and compares them by content", () => {
    const storage = memoryStorage();
    const values = { ...NEW_RULES, startingDeck: { supply: 8, trade: 4 }, marketDeck: { courier: 2 }, junk: { a: "x" } };
    saveCustomPreset(storage, "My deck", values);
    const [p] = loadCustomPresets(storage);
    expect(p!.values.startingDeck).toEqual({ supply: 8, trade: 4 });
    expect((p!.values as Record<string, unknown>).junk).toBeUndefined();
    expect(matchingPreset({ ...values, startingDeck: { trade: 4, supply: 8 } }, [p!])).toBe("My deck");
    expect(matchingPreset({ ...values, startingDeck: { supply: 9, trade: 4 } }, [p!])).toBeNull();
  });
});

describe("settings presets (DDR-003 §1)", () => {
  it("has the built-in New rules and Classic presets", () => {
    expect(BUILT_IN_PRESETS.map((p) => p.name)).toEqual([
      "New rules",
      "Classic",
      "Command Deck",
      "King of the Hill",
      "Limited Moves",
      "Deck + Hill",
      "Sectors",
      "Deep Space",
    ]);
    expect(matchingPreset({ ...NEW_RULES, seed: 4 }, BUILT_IN_PRESETS)).toBe("New rules");
    expect(matchingPreset({ ...CLASSIC_RULES }, BUILT_IN_PRESETS)).toBe("Classic");
    expect(matchingPreset({ ...CLASSIC_RULES, dieSides: 2 }, BUILT_IN_PRESETS)).toBeNull();
  });

  it("saves, overwrites and deletes custom presets without the seed", () => {
    const storage = memoryStorage();
    expect(saveCustomPreset(storage, "Option 1", { seed: 9, dieSides: 2, maxRounds: 40 }).ok).toBe(true);
    expect(loadCustomPresets(storage)).toEqual([{ name: "Option 1", values: { dieSides: 2, maxRounds: 40 } }]);
    saveCustomPreset(storage, "Option 1", { dieSides: 10 });
    expect(loadCustomPresets(storage)).toEqual([{ name: "Option 1", values: { dieSides: 10 } }]);
    expect(saveCustomPreset(storage, "classic", {}).ok).toBe(false);
    expect(saveCustomPreset(storage, "  ", {}).ok).toBe(false);
    expect(deleteCustomPreset(storage, "Option 1")).toEqual([]);
  });

  it("exports and imports presets, ignoring junk and built-in names", () => {
    const a = memoryStorage();
    saveCustomPreset(a, "Option 1", { dieSides: 2 });
    saveCustomPreset(a, "Option 2", { exchangesPerRound: 3 });
    const json = exportPresets(loadCustomPresets(a));

    const b = memoryStorage();
    saveCustomPreset(b, "Option 2", { exchangesPerRound: 1 });
    const res = importPresets(b, json);
    expect(res.ok).toBe(true);
    expect(res.imported).toBe(2);
    expect(loadCustomPresets(b)).toEqual([
      { name: "Option 1", values: { dieSides: 2 } },
      { name: "Option 2", values: { exchangesPerRound: 3 } },
    ]);

    expect(importPresets(b, "not json").ok).toBe(false);
    expect(importPresets(b, JSON.stringify({ presets: [{ name: "Classic", values: {} }, 7] })).imported).toBe(0);
  });

  it("survives broken storage content", () => {
    const storage = memoryStorage();
    storage.setItem("space_game_settings_presets", "{broken");
    expect(loadCustomPresets(storage)).toEqual([]);
    expect(loadCustomPresets(null)).toEqual([]);
  });
});
