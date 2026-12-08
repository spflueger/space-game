import { describe, it, expect } from "vitest";
import { formatTacticalFeedback, getNewEliminationAnnouncements } from "./toast.js";

describe("formatTacticalFeedback", () => {
  it("detects and normalizes action budget exhausted errors", () => {
    const res = formatTacticalFeedback("Action budget reached");
    expect(res.isBudgetExhausted).toBe(true);
    expect(res.message).toBe("Action budget reached for this round.");

    const res2 = formatTacticalFeedback("Action budget limit reached");
    expect(res2.isBudgetExhausted).toBe(true);
  });

  it("passes through other error messages cleanly", () => {
    const res = formatTacticalFeedback("No forces available to move from this planet.");
    expect(res.isBudgetExhausted).toBe(false);
    expect(res.message).toBe("No forces available to move from this planet.");
  });
});

describe("getNewEliminationAnnouncements", () => {
  it("extracts new PLAYER_ELIMINATED events with commander names", () => {
    const events = [
      { type: "FLEET_DEPARTED", playerId: "player-1" },
      { type: "PLAYER_ELIMINATED", playerId: "player-2" },
    ];
    const announced = new Set<string>();
    const players = {
      "player-1": { id: "player-1", name: "Alpha" },
      "player-2": { id: "player-2", name: "Bravo" },
    };

    const res = getNewEliminationAnnouncements(events, announced, players);
    expect(res).toHaveLength(1);
    expect(res[0]!.playerId).toBe("player-2");
    expect(res[0]!.message).toBe("💀 Commander Bravo has been eliminated!");
  });

  it("does not announce players that were already announced", () => {
    const events = [{ type: "PLAYER_ELIMINATED", playerId: "player-2" }];
    const announced = new Set(["player-2"]);
    const players = { "player-2": { id: "player-2", name: "Bravo" } };

    const res = getNewEliminationAnnouncements(events, announced, players);
    expect(res).toHaveLength(0);
  });
});

