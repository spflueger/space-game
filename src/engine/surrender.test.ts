import { describe, it, expect } from "vitest";
import { applySurrender } from "./surrender.js";
import { resolveTurn } from "./index.js";
import { filterEventsForPlayer } from "./log.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState } from "../types.js";

const config: GameConfig = { ...DEFAULT_CONFIG, playerCount: 3, planetCount: 9, seed: 5 };

/** A 3-player board where player-2 owns two planets, has a fleet in transit and besieges a planet. */
function board(): GameState {
  const state = createInitialState(config);
  const ids = Object.keys(state.planets);
  const p2Home = ids.find((id) => state.planets[id]!.ownerId === "player-2")!;
  const extra = ids.find((id) => state.planets[id]!.ownerId === null)!;
  const p1Home = ids.find((id) => state.planets[id]!.ownerId === "player-1")!;
  return {
    ...state,
    planets: {
      ...state.planets,
      [p2Home]: { ...state.planets[p2Home]!, forces: 13 },
      [extra]: { ...state.planets[extra]!, ownerId: "player-2", forces: 4, productionBlockedUntilRound: 3 },
    },
    fleets: [
      { id: "f1", ownerId: "player-2", from: p2Home, to: extra, forces: 3, remainingDistance: 1 },
      { id: "f2", ownerId: "player-1", from: p1Home, to: extra, forces: 2, remainingDistance: 1 },
    ],
    sieges: {
      [p1Home]: { landed: { "player-2": 2, "player-3": 1 }, rotation: ["player-2", "player-3"], nextStart: 1 },
      [extra]: { landed: { "player-2": 5 }, rotation: ["player-2"], nextStart: 0 },
    },
    equipment: {
      [p2Home]: { cardId: "laserTower", ownerId: "player-2", lives: 2, roundsLeft: 3 },
      [p1Home]: { cardId: "laserTower", ownerId: "player-1", lives: 2, roundsLeft: 3 },
    },
  };
}

describe("applySurrender (SPEC §3.5)", () => {
  it("turns the player's planets neutral and keeps their surviving units", () => {
    const before = board();
    const { nextState } = applySurrender(before, "player-2");
    for (const [id, planet] of Object.entries(before.planets)) {
      const after = nextState.planets[id]!;
      if (planet.ownerId === "player-2") {
        expect(after.ownerId).toBeNull();
        expect(after.forces).toBe(planet.forces);
        expect(after.productionBlockedUntilRound).toBe(planet.productionBlockedUntilRound);
      } else {
        expect(after).toEqual(planet);
      }
    }
    expect(Object.values(nextState.planets).some((p) => p.ownerId === "player-2")).toBe(false);
  });

  it("withdraws fleets and besiegers, ends empty sieges and removes the player's equipment", () => {
    const before = board();
    const { nextState } = applySurrender(before, "player-2");
    expect(nextState.fleets.map((f) => f.id)).toEqual(["f2"]);
    const sieges = Object.values(nextState.sieges ?? {});
    expect(sieges).toHaveLength(1);
    expect(sieges[0]!.landed).toEqual({ "player-3": 1 });
    expect(sieges[0]!.rotation).toEqual(["player-3"]);
    expect(sieges[0]!.nextStart).toBe(0);
    expect(Object.values(nextState.equipment ?? {}).map((e) => e.ownerId)).toEqual(["player-1"]);
  });

  it("marks the player out and surrendered with one public event that hides the planet count", () => {
    const { nextState, events } = applySurrender(board(), "player-2");
    expect(nextState.players["player-2"]).toMatchObject({ isAlive: false, surrendered: true });
    expect(nextState.players["player-1"]!.isAlive).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "PLAYER_SURRENDERED", playerId: "player-2" });
    const seenByOther = filterEventsForPlayer(events, "player-1");
    expect(seenByOther).toHaveLength(1);
    expect(seenByOther[0]!.data).toBeUndefined();
    expect(seenByOther[0]!.description).toBe("Player 2 surrendered; their planets turned neutral");
  });

  it("is pure and deterministic", () => {
    const before = board();
    const snapshot = structuredClone(before);
    const a = applySurrender(before, "player-2");
    const b = applySurrender(before, "player-2");
    expect(before).toEqual(snapshot);
    expect(a).toEqual(b);
  });

  it("leaves a player who is already out or unknown unchanged", () => {
    const once = applySurrender(board(), "player-2").nextState;
    expect(applySurrender(once, "player-2")).toEqual({ nextState: once, events: [] });
    expect(applySurrender(once, "nobody")).toEqual({ nextState: once, events: [] });
  });

  it("lets the next resolution end the game without reporting an elimination as well", () => {
    const twoPlayer: GameConfig = { ...DEFAULT_CONFIG, playerCount: 2, planetCount: 6 };
    const start = createInitialState(twoPlayer);
    const { nextState } = applySurrender(start, "player-2");
    const { nextState: after, events } = resolveTurn(nextState, {}, twoPlayer);
    expect(after.isGameOver).toBe(true);
    expect(after.winnerId).toBe("player-1");
    expect(events.some((e) => e.type === "PLAYER_ELIMINATED")).toBe(false);
    expect(after.players["player-2"]).toMatchObject({ isAlive: false, surrendered: true });
  });

  it("keeps a 3-player game running and the neutral planets attackable like any neutral", () => {
    const start = createInitialState(config);
    const { nextState } = applySurrender(start, "player-3");
    const { nextState: after } = resolveTurn(nextState, {}, config);
    expect(after.isGameOver).toBe(false);
    expect(after.players["player-3"]!.isAlive).toBe(false);
    expect(Object.values(after.planets).some((p) => p.ownerId === "player-3")).toBe(false);
  });
});
