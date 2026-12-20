import { describe, it, expect } from "vitest";
import { phaseScreen, roundPhase, sheetOpenOnPhaseChange } from "./phaseView.js";
import { readyButtonState } from "./readyState.js";

describe("phase screens (DDR-013 §5)", () => {
  it("reads the phase from the round info, command by default", () => {
    expect(roundPhase({ phase: "market" })).toBe("market");
    expect(roundPhase({})).toBe("command");
    expect(roundPhase(undefined)).toBe("command");
  });

  it("shows the hand and map input in the command phase, the market alone in the market phase", () => {
    expect(phaseScreen("command", true)).toEqual({ hand: true, market: false, mapInput: true, label: "Command" });
    expect(phaseScreen("market", true)).toEqual({ hand: false, market: true, mapInput: false, label: "Market" });
  });

  it("has no phases without cards", () => {
    expect(phaseScreen("command", false)).toEqual({ hand: false, market: false, mapInput: true, label: "" });
  });

  it("opens the phone sheet when the market phase starts and leaves it alone otherwise", () => {
    expect(sheetOpenOnPhaseChange("command", "market", false)).toBe(true);
    expect(sheetOpenOnPhaseChange("market", "market", false)).toBe(false);
    expect(sheetOpenOnPhaseChange("market", "command", true)).toBe(true);
    expect(sheetOpenOnPhaseChange("market", "command", false)).toBe(false);
    expect(sheetOpenOnPhaseChange(null, "market", false)).toBe(false);
  });

  it("names the Ready button after the phase", () => {
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false, phase: "market" }).label).toBe("✓ Done buying");
    expect(readyButtonState({ isReady: true, isGameOver: false, spectator: false, phase: "market" }).label).toBe("✎ Change buys");
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false, phase: "command" }).label).toBe("✓ Mark ready");
    expect(readyButtonState({ isReady: false, isGameOver: true, spectator: false, phase: "market" }).label).toBe("Game over");
  });
});
