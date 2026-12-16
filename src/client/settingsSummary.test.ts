import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, MODE_PRESETS } from "../config.js";
import { settingsSummary } from "./settingsSummary.js";
import { settingsSections, SETTINGS_SECTIONS } from "./components/AdminPanel.js";

describe("lobby settings layout", () => {
  it("summarises the room's settings for the lobby card", () => {
    expect(settingsSummary(null)).toEqual([]);
    expect(settingsSummary({ ...DEFAULT_CONFIG })).toEqual([
      "Rules: New rules",
      "2 players · 6 planets each (12) · 30 rounds · 60 s per round",
      "Modes: none",
    ]);
    const deckHill = settingsSummary({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Deck + Hill"] });
    expect(deckHill[0]).toBe("Rules: Deck + Hill");
    expect(deckHill[2]).toBe("Modes: Command Deck, King of the Hill (10 points)");
    expect(settingsSummary({ ...DEFAULT_CONFIG, seed: 3, maxRounds: 99, sectorBonus: true, fixedActions: 4, actionBudgetMode: "fixed" })[2]).toBe(
      "Modes: Limited Moves (4 actions), Sector bonuses"
    );
  });

  it("says when experimental rules are on (DDR-008)", () => {
    expect(settingsSummary({ ...DEFAULT_CONFIG, duelMaxRatio: 3 })).toContain("Experimental rules: on");
    expect(settingsSummary({ ...DEFAULT_CONFIG, handSizeSteps: [6, 9] })).toContain("Experimental rules: on");
    expect(settingsSummary({ ...DEFAULT_CONFIG, handSizeSteps: [7, 10, 14, 19, 25] })).not.toContain("Experimental rules: on");
  });

  it("has the sections in order, Dev / advanced only on DEV servers", () => {
    expect(settingsSections(false).map((s) => s.id)).toEqual(["presets", "game", "combat", "economy", "deck", "modes", "experimental"]);
    expect(settingsSections(true).map((s) => s.id)).toEqual(SETTINGS_SECTIONS.map((s) => s.id));
  });
});
