import { describe, it, expect } from "vitest";
import { planetQuickActions } from "./PlanetActionPanel.js";

describe("planet quick actions", () => {
  it("has no Generate button in the Command Deck mode, where GENERATE is rejected (DDR-004 §1)", () => {
    // DDR-009 §6: Muster replaces Generate in the Command Deck
    expect(planetQuickActions({ cardMode: "commandDeck" })).toEqual(["muster", "scan"]);
    expect(planetQuickActions({ cardMode: "off" })).toEqual(["generate", "scan"]);
    expect(planetQuickActions({})).toEqual(["generate", "scan"]);
  });
});
