import { CLASSIC_RULES, NEW_RULES } from "../../config.js";
import { describe, it, expect } from "vitest";
import { configToFormData, syncFormDataWithConfig } from "./AdminPanel.js";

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
