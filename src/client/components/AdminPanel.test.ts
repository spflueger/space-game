import { CLASSIC_RULES, NEW_RULES } from "../../config.js";
import { describe, it, expect } from "vitest";
import {
  applyPlanetEdit,
  configToFormData,
  experimentalFormDefaults,
  formatSteps,
  parseSteps,
  planetsPerPlayerError,
  syncFormDataWithConfig,
  withPlanetsPerPlayer,
} from "./AdminPanel.js";
import { DEFAULT_CONFIG } from "../../config.js";
import { BUILT_IN_PRESETS, exportPresets, importPresets, loadCustomPresets, matchingPreset, saveCustomPreset } from "../presets.js";

describe("AdminPanel planets per player (owner 2026-12-16)", () => {
  it("shows the planets per player of a saved total", () => {
    expect(configToFormData({ playerCount: 3, planetCount: 18 }).planetsPerPlayer).toBe(6);
    expect(configToFormData({}).planetsPerPlayer).toBe(6);
  });

  it("sets the total from the planets per player", () => {
    const form = applyPlanetEdit(configToFormData({ playerCount: 3, planetCount: 18 }), "planetsPerPlayer", 7);
    expect(form).toMatchObject({ planetsPerPlayer: 7, planetCount: 21 });
  });

  it("keeps the planets per player when the players change", () => {
    const form = applyPlanetEdit(configToFormData({ playerCount: 3, planetCount: 18 }), "playerCount", 4);
    expect(form).toMatchObject({ playerCount: 4, planetsPerPlayer: 6, planetCount: 24 });
    // While a field is empty (typing) the total stays
    expect(applyPlanetEdit(form, "planetsPerPlayer", "").planetCount).toBe(24);
  });

  it("an old preset with a total gets its planets per player", () => {
    expect(withPlanetsPerPlayer({ playerCount: 2, planetCount: 16 }).planetsPerPlayer).toBe(8);
  });

  it("checks the range", () => {
    expect(planetsPerPlayerError({ planetsPerPlayer: 6 })).toBeNull();
    expect(planetsPerPlayerError({ planetsPerPlayer: 1 })).toContain("2 to 20");
    expect(planetsPerPlayerError({ planetsPerPlayer: 21 })).not.toBeNull();
    expect(planetsPerPlayerError({ planetsPerPlayer: "" })).not.toBeNull();
  });
});

describe("AdminPanel Deep Space display settings", () => {
  it("maps the ruler (off by default) and range hint (on) toggles", () => {
    expect(configToFormData({})).toMatchObject({ showRuler: false, rangeHints: true, maxFlightRounds: 1, contactRadius: 0.2 });
    expect(configToFormData({ showRuler: true }).showRuler).toBe(true);
  });
});

describe("AdminPanel config synchronization", () => {
  it("converts raw config to complete form data with defaults", () => {
    const raw = {
      seed: 42,
      playerCount: 3,
      planetCount: 16,
    };
    const form = configToFormData(raw);
    expect(form.seed).toBe(42);
    expect(form.playerCount).toBe(3);
    expect(form.planetCount).toBe(16);
    expect(form.planetsPerPlayer).toBe(5);
    expect(form.distribution).toBe("scatter"); // default
    expect(form.roundDurationSeconds).toBe(60); // default
  });

  it("handles null or undefined config gracefully", () => {
    expect(configToFormData(null)).toEqual({});
  });

  it("automatically updates all fields when user has no dirty edits (clean sync)", () => {
    const initialConfig = { seed: 100, playerCount: 2, roundDurationSeconds: 60 };
    const initialForm = configToFormData(initialConfig);

    const updatedConfig = { seed: 200, playerCount: 4, roundDurationSeconds: 45 };
    const dirtyFields = new Set<string>();

    const nextForm = syncFormDataWithConfig(initialForm, updatedConfig, dirtyFields, false);
    expect(nextForm.seed).toBe(200);
    expect(nextForm.playerCount).toBe(4);
    expect(nextForm.roundDurationSeconds).toBe(45);
  });

  it("preserves actively edited fields while still syncing untouched fields from host", () => {
    const initialConfig = { seed: 100, playerCount: 2, roundDurationSeconds: 60 };
    const currentForm = { ...configToFormData(initialConfig), seed: 999 }; // User is typing 999 into seed
    const dirtyFields = new Set<string>(["seed"]);

    // Host updates roundDurationSeconds to 30 and playerCount to 3
    const updatedConfig = { seed: 100, playerCount: 3, roundDurationSeconds: 30 };

    const nextForm = syncFormDataWithConfig(currentForm, updatedConfig, dirtyFields, false);
    // User's in-progress edit to seed is preserved
    expect(nextForm.seed).toBe(999);
    // Untouched fields receive the host's latest values automatically
    expect(nextForm.playerCount).toBe(3);
    expect(nextForm.roundDurationSeconds).toBe(30);
  });

  it("always enforces server config when readOnly is true (non-host clients)", () => {
    const initialConfig = { seed: 100, playerCount: 2 };
    const currentForm = { ...configToFormData(initialConfig), seed: 999 };
    const dirtyFields = new Set<string>(["seed"]);

    const updatedConfig = { seed: 555, playerCount: 4 };

    // readOnly = true: client cannot hold onto stale or dirty edits, gets exact server values
    const nextForm = syncFormDataWithConfig(currentForm, updatedConfig, dirtyFields, true);
    expect(nextForm.seed).toBe(555);
    expect(nextForm.playerCount).toBe(4);
  });

  it("maps the DDR-003 settings and falls back to the New rules for older configs", () => {
    const data = configToFormData({ seed: 1 });
    expect(data).toMatchObject(NEW_RULES);
    const classic = configToFormData({ seed: 1, ...CLASSIC_RULES });
    expect(classic).toMatchObject(CLASSIC_RULES);
  });
});

describe("experimental settings in the form (DDR-008)", () => {
  it("shows the defaults, keeps the hand size steps as a comma list and parses it back", () => {
    const form = configToFormData({ ...DEFAULT_CONFIG });
    expect(form).toMatchObject({ duelMaxRatio: 2, duelTieRule: "coin", riskAttackerDice: 3, riskDefenderDice: 2, riskDieSides: 6 });
    expect(form).toMatchObject({ riskTieRule: "defender", handSizeSteps: "7, 10, 14, 19, 25", marketOffers: 3 });
    expect(configToFormData({ seed: 1 }).handSizeSteps).toBe("7, 10, 14, 19, 25");
    expect(parseSteps("6,9 12;  20")).toEqual([6, 9, 12, 20]);
    expect(parseSteps("")).toEqual([]);
    expect(parseSteps("5, x")[1]).toBeNaN();
    expect(formatSteps([3, 4])).toBe("3, 4");
    expect(experimentalFormDefaults()).toMatchObject({ duelMaxRatio: 2, handSizeSteps: "7, 10, 14, 19, 25" });
  });

  it("saves, exports and imports them with a custom preset", () => {
    const data: Record<string, string> = {};
    const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
    const form = { ...configToFormData({ ...DEFAULT_CONFIG }), duelMaxRatio: 4, duelTieRule: "both", riskDieSides: 10, handSizeSteps: "6, 8", marketOffers: 5 };
    expect(saveCustomPreset(storage, "Wild", form).ok).toBe(true);
    const [p] = loadCustomPresets(storage);
    expect(p!.values).toMatchObject({ duelMaxRatio: 4, duelTieRule: "both", riskDieSides: 10, handSizeSteps: "6, 8", marketOffers: 5 });
    expect(matchingPreset(form, [p!, ...BUILT_IN_PRESETS])).toBe("Wild");
    const other: Record<string, string> = {};
    const storage2 = { getItem: (k: string) => other[k] ?? null, setItem: (k: string, v: string) => void (other[k] = v) };
    expect(importPresets(storage2, exportPresets([p!])).imported).toBe(1);
    expect(loadCustomPresets(storage2)[0]!.values).toEqual(p!.values);
    expect(parseSteps(p!.values.handSizeSteps)).toEqual([6, 8]);
  });
});
