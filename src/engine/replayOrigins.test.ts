import { describe, it, expect } from "vitest";
import { spaceGeometry } from "./deepSpace.js";
import { resolveTurn } from "./index.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Planet } from "../types.js";

/**
 * Deep Space replay data (owner feedback 2026-12-16): a battle after a multi-round flight names the
 * point the fleet came from on its last leg, never the planet it started from.
 */
const config = {
  ...DEFAULT_CONFIG,
  combatModel: "risk",
  exchangesPerRound: 0,
  conquestProductionDelayRounds: 0,
  autoGenerate: "off",
  deepSpace: true,
} as GameConfig;

const planet = (id: string, x: number, ownerId: string | null, forces: number): Planet => ({
  id,
  name: id.toUpperCase(),
  ownerId,
  forces,
  productionRate: 1,
  position: { x, y: 0.5 },
});

function state(): GameState {
  const planets = { a: planet("a", 0.3, "player-1", 30), b: planet("b", 0.4, null, 1), d: planet("d", 0.55, "player-2", 1) };
  const routes = [
    { from: "a", to: "b", distance: 1 },
    { from: "b", to: "a", distance: 1 },
  ];
  return {
    round: 1,
    turn: 1,
    planets,
    routes,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    space: spaceGeometry(planets, routes),
    discovered: { "player-1": ["a", "b", "d"], "player-2": ["d"] },
  };
}

describe("Deep Space replay origins", () => {
  it("departs to the point reached this round and fights from the last leg's start", () => {
    // a → d is 0.25 = 2.5 units: 3 rounds (hit radius counted)
    const send = { type: "SEND_FORCES" as const, playerId: "player-1", planetId: "a", toPlanetId: "d", forces: 20 };
    let r = resolveTurn(state(), { "player-1": [send] }, config, 1);
    const dep = r.events.find((e) => e.type === "FLEET_DEPARTED")!;
    expect(dep.planetId).toBe("a");
    expect(String(dep.data?.reach)).toMatch(/^@0\.3\d+,0\.5000$/);
    r = resolveTurn(r.nextState, {}, config, 2);
    r = resolveTurn(r.nextState, {}, config, 3);
    const fight = r.events.find((e) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "d")!;
    const origins = Object.keys(fight.data?.origins as Record<string, number>);
    expect(origins).toHaveLength(1);
    expect(origins[0]).toMatch(/^@0\.4\d+,0\.5000$/);
    expect(origins).not.toContain("a");
  });

  it("keeps the planet as origin for a one-round flight", () => {
    const send = { type: "SEND_FORCES" as const, playerId: "player-1", planetId: "a", toPlanetId: "b", forces: 10 };
    const r = resolveTurn(state(), { "player-1": [send] }, config, 1);
    const fight = r.events.find((e) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "b")!;
    expect(Object.keys(fight.data?.origins as Record<string, number>)).toEqual(["a"]);
    expect(r.events.find((e) => e.type === "FLEET_DEPARTED")!.data?.reach).toBe("b");
  });
});
