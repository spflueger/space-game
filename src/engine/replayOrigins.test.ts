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
  // Multi-round flights (the lobby default allows 1 round per order, owner Q30)
  maxFlightRounds: 0,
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

  /** A point order right next to a planet, inside its hit radius (0.015 here) */
  const pointSend = (forces: number, toPoint: { x: number; y: number }) => ({
    type: "SEND_FORCES" as const,
    playerId: "player-1",
    planetId: "a",
    toPlanetId: "",
    toPoint,
    forces,
  });

  it("a one-round point order that lands on a planet departs to that planet, as its battle's origin says", () => {
    const r = resolveTurn(state(), { "player-1": [pointSend(10, { x: 0.39, y: 0.505 })] }, config, 1);
    const dep = r.events.find((e) => e.type === "FLEET_DEPARTED")!;
    expect(dep.data?.reach).toBe("b");
    const fight = r.events.find((e) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "b")!;
    expect(Object.keys(fight.data?.origins as Record<string, number>)).toEqual(["a"]);
  });

  it("a one-round point order next to an own planet reinforces it and departs to it", () => {
    const s = state();
    s.planets.b!.ownerId = "player-1";
    const r = resolveTurn(s, { "player-1": [pointSend(10, { x: 0.39, y: 0.505 })] }, config, 1);
    expect(r.events.find((e) => e.type === "FLEET_DEPARTED")!.data?.reach).toBe("b");
    expect(r.events.some((e) => e.type === "REINFORCEMENTS_ARRIVED" && e.planetId === "b")).toBe(true);
  });

  it("a point that hits no planet stays the reach of a one-round flight", () => {
    const r = resolveTurn(state(), { "player-1": [pointSend(10, { x: 0.33, y: 0.56 })] }, config, 1);
    expect(r.events.find((e) => e.type === "FLEET_DEPARTED")!.data?.reach).toBe("@0.3300,0.5600");
  });

  it("a stranded fleet's one-round Fly to a point beside a planet departs to the planet", () => {
    const s = state();
    s.fleets = [
      { id: "f1", ownerId: "player-1", from: "", to: "", forces: 6, remainingDistance: 0, fromPos: { x: 0.3, y: 0.5 }, toPos: { x: 0.35, y: 0.55 }, totalRounds: 1, supply: 2, stranded: true },
    ];
    const fly = { type: "FLY" as const, playerId: "player-1", planetId: "", fleetId: "f1", toPlanetId: "", toPoint: { x: 0.39, y: 0.505 } };
    const r = resolveTurn(s, { "player-1": [fly] }, config, 1);
    const dep = r.events.find((e) => e.type === "FLEET_DEPARTED")!;
    expect(dep.data?.reach).toBe("b");
    const fight = r.events.find((e) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "b")!;
    expect(Object.keys(fight.data?.origins as Record<string, number>)).toEqual([dep.data?.fromPoint]);
  });

  it("a multi-round point order beside a planet attacks from its last leg's start, with no second flight", () => {
    let r = resolveTurn(state(), { "player-1": [pointSend(20, { x: 0.545, y: 0.505 })] }, config, 1);
    let round = 1;
    const isFight = (e: { type: string; planetId?: string }) => (e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.planetId === "d";
    while (!r.events.some(isFight) && round < 5) r = resolveTurn(r.nextState, {}, config, ++round);
    expect(round).toBeGreaterThan(1);
    const origins = Object.keys(r.events.find(isFight)!.data?.origins as Record<string, number>);
    expect(origins).toHaveLength(1);
    expect(origins[0]).toMatch(/^@/);
    expect(r.events.some((e) => e.type === "FLEET_DEPARTED")).toBe(false);
  });
});
