import { describe, it, expect } from "vitest";
import {
  toRenderModel,
  PLAYER_COLORS,
  calculateForcePresets,
  getReachablePlanetIds,
  getPlanetDisplayName,
  formatOrderDisplay,
} from "./render.js";
import type { PlayerView } from "../engine/view.js";

describe("toRenderModel", () => {
  const mockView: PlayerView = {
    round: 1,
    playerId: "player-1",
    actionBudget: 1,
    isGameOver: false,
    winnerId: null,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    planets: {
      "p-0": {
        id: "p-0",
        name: "Home 1",
        ownerId: "player-1",
        forces: 10,
        productionRate: 1,
        position: { x: 0.2, y: 0.2 },
      },
      "p-1": {
        id: "p-1",
        name: "Neutral 1",
        ownerId: null,
        forces: null, // fog hidden
        productionRate: 1,
        position: { x: 0.8, y: 0.8 },
      },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
    ],
  };

  it("converts normalized coordinates to pixel dimensions", () => {
    const model = toRenderModel(mockView, 500, 500);
    expect(model.width).toBe(500);
    expect(model.height).toBe(500);
    expect(model.planets).toHaveLength(2);

    const p0 = model.planets.find((p) => p.id === "p-0")!;
    expect(p0.isOwned).toBe(true);
    expect(p0.forcesDisplay).toBe("10");
    expect(p0.color).toBe(PLAYER_COLORS["player-1"]);

    const p1 = model.planets.find((p) => p.id === "p-1")!;
    expect(p1.isOwned).toBe(false);
    expect(p1.forcesDisplay).toBe("?");
    expect(p1.color).toBe(PLAYER_COLORS.neutral);
  });

  it("deduplicates bidirectional routes into single render routes", () => {
    const model = toRenderModel(mockView, 500, 500);
    expect(model.routes).toHaveLength(1);
    expect(model.routes[0]!.fromId).toBe("p-0");
    expect(model.routes[0]!.toId).toBe("p-1");
  });

  it("calculates force presets properly", () => {
    expect(calculateForcePresets(10)).toEqual({
      quarter: 2,
      half: 5,
      allMinusOne: 9,
      all: 10,
    });

    expect(calculateForcePresets(1)).toEqual({
      quarter: 1,
      half: 1,
      allMinusOne: 1,
      all: 1,
    });

    expect(calculateForcePresets(0)).toEqual({
      quarter: 1,
      half: 1,
      allMinusOne: 1,
      all: 0,
    });
  });

  it("resolves reachable planet ids correctly", () => {
    expect(getReachablePlanetIds(mockView, "p-0")).toEqual(["p-1"]);
    expect(getReachablePlanetIds(mockView, "p-1")).toEqual(["p-0"]);
    expect(getReachablePlanetIds(mockView, "unknown")).toEqual([]);
  });

  it("formats order display with planet names consistently", () => {
    expect(getPlanetDisplayName(mockView, "p-0")).toBe("Home 1");
    expect(getPlanetDisplayName(mockView, "p-1")).toBe("Neutral 1");
    expect(getPlanetDisplayName(mockView, "unknown")).toBe("unknown");

    expect(
      formatOrderDisplay(mockView, {
        type: "SEND_FORCES",
        planetId: "p-0",
        toPlanetId: "p-1",
        forces: 5,
      })
    ).toBe("SEND 5 from Home 1 → Neutral 1");

    expect(
      formatOrderDisplay(mockView, {
        type: "GENERATE",
        planetId: "p-0",
      })
    ).toBe("GENERATE on Home 1");

    expect(
      formatOrderDisplay(mockView, {
        type: "SCAN",
        planetId: "p-0",
      })
    ).toBe("SCAN from Home 1");
  });
});
