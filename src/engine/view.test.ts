import { describe, it, expect } from "vitest";
import { getPlayerView } from "./view.js";
import type { GameState } from "../types.js";

describe("getPlayerView (light fog)", () => {
  const state: GameState = {
    round: 2,
    planets: {
      "p-0": { id: "p-0", name: "Home 1", ownerId: "player-1", forces: 12, productionRate: 1 },
      "p-1": { id: "p-1", name: "Neutral 1", ownerId: null, forces: 5, productionRate: 1 },
      "p-2": { id: "p-2", name: "Neutral 2", ownerId: null, forces: 4, productionRate: 1 },
      "p-3": { id: "p-3", name: "Home 2", ownerId: "player-2", forces: 15, productionRate: 1 },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
      { from: "p-1", to: "p-2", distance: 1 },
      { from: "p-2", to: "p-1", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "Player 1", isAlive: true },
      "player-2": { id: "player-2", name: "Player 2", isAlive: true },
    },
    fleets: [
      { id: "f1", ownerId: "player-1", from: "p-0", to: "p-1", forces: 5, remainingDistance: 1 },
      { id: "f2", ownerId: "player-2", from: "p-3", to: "p-2", forces: 4, remainingDistance: 1 },
    ],
    scanIntel: {
      "player-1": {
        round: 1,
        planetForces: {
          "p-1": 5, // player-1 scanned p-1 in round 1
        },
      },
    },
    isGameOver: false,
    winnerId: null,
  };

  it("shows forces for own planets and scanned planets, hides enemy and unscanned neutrals", () => {
    const view1 = getPlayerView(state, "player-1");

    // Own planet p-0 shows forces
    expect(view1.planets["p-0"]!.forces).toBe(12);

    // Scanned neutral p-1 shows forces
    expect(view1.planets["p-1"]!.forces).toBe(5);

    // Unscanned neutral p-2 has forces hidden (null)
    expect(view1.planets["p-2"]!.forces).toBeNull();

    // Enemy planet p-3 has forces hidden (null)
    expect(view1.planets["p-3"]!.forces).toBeNull();

    // Planet owners are always visible when fogHidesOwnership is false (classic mode)
    expect(view1.planets["p-0"]!.ownerId).toBe("player-1");
    expect(view1.planets["p-3"]!.ownerId).toBe("player-2");
    expect(view1.planets["p-1"]!.ownerId).toBeNull();
  });

  it("hides enemy planet owner under fog when fogHidesOwnership is true unless scanned or owned", () => {
    // Unscanned enemy p-3 has owner masked as null
    const hiddenView = getPlayerView(state, "player-1", { fogHidesOwnership: true });
    expect(hiddenView.planets["p-0"]!.ownerId).toBe("player-1");
    expect(hiddenView.planets["p-3"]!.ownerId).toBeNull();
    expect(hiddenView.planets["p-3"]!.forces).toBeNull();

    // Now test with scanned enemy planet
    const stateWithScannedEnemy: GameState = {
      ...state,
      scanIntel: {
        "player-1": {
          round: 1,
          planetForces: { "p-3": 15 },
          planets: {
            "p-3": { round: 1, forces: 15, ownerId: "player-2" },
          },
        },
      },
    };
    const revealedView = getPlayerView(stateWithScannedEnemy, "player-1", { fogHidesOwnership: true });
    expect(revealedView.planets["p-3"]!.ownerId).toBe("player-2");
    expect(revealedView.planets["p-3"]!.forces).toBe(15);
  });

  it("includes only own fleets in transit, never enemy fleets", () => {
    const view1 = getPlayerView(state, "player-1");
    expect(view1.fleets).toHaveLength(1);
    expect(view1.fleets[0]!.id).toBe("f1");
    expect(view1.fleets[0]!.ownerId).toBe("player-1");

    const view2 = getPlayerView(state, "player-2");
    expect(view2.fleets).toHaveLength(1);
    expect(view2.fleets[0]!.id).toBe("f2");
    expect(view2.fleets[0]!.ownerId).toBe("player-2");
  });

  it("computes the action budget as actionsPerPlanet x owned planets", () => {
    const owned = Object.values(state.planets).filter((p) => p.ownerId === "player-1").length;
    expect(getPlayerView(state, "player-1").actionBudget).toBe(owned);
    expect(getPlayerView(state, "player-1", { actionsPerPlanet: 1 }).actionBudget).toBe(owned);
    expect(getPlayerView(state, "player-1", { fogHidesOwnership: true, actionsPerPlanet: 2 }).actionBudget).toBe(
      owned * 2
    );
  });

  it("shows the last known owner under fog, without forces", () => {
    const withLastKnown: GameState = {
      ...state,
      scanIntel: {
        "player-1": {
          round: 1,
          planetForces: {},
          planets: {},
          lastKnownOwners: { "p-2": { round: 1, ownerId: "player-2" } },
        },
      },
    };
    const fogged = getPlayerView(withLastKnown, "player-1", { fogHidesOwnership: true }).planets["p-2"]!;
    expect(fogged.ownerId).toBe("player-2"); // stale on purpose: p-2 is neutral by now
    expect(fogged.forces).toBeNull();

    // Without ownership fog the true owner is public
    const open = getPlayerView(withLastKnown, "player-1", { fogHidesOwnership: false }).planets["p-2"]!;
    expect(open.ownerId).toBeNull();
    expect(open.forces).toBeNull();
  });

  it("shows live values for an active scan and stored values for combat intel", () => {
    const withIntel: GameState = {
      ...state,
      scanIntel: {
        "player-1": {
          round: 1,
          planetForces: { "p-2": 1, "p-3": 9 },
          planets: {
            "p-2": { round: 1, forces: 1, ownerId: "player-2", source: "scan" },
            "p-3": { round: 1, forces: 9, ownerId: "player-2", source: "combat" },
          },
        },
      },
    };
    const view = getPlayerView(withIntel, "player-1", { fogHidesOwnership: true });
    expect(view.planets["p-2"]).toMatchObject({ ownerId: null, forces: 4 }); // live: neutral with 4
    expect(view.planets["p-3"]).toMatchObject({ ownerId: "player-2", forces: 9 }); // snapshot
  });

  it("serializes without any hidden fields or state leak", () => {
    const view1 = getPlayerView(state, "player-1");
    const json = JSON.stringify(view1);
    const parsed = JSON.parse(json);

    // Enemy forces (15) and enemy fleet id (f2) are nowhere in JSON
    expect(json).not.toContain("15");
    expect(json).not.toContain("f2");
    expect(parsed.planets["p-3"].forces).toBeNull();
  });
});
