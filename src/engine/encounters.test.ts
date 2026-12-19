import { describe, it, expect } from "vitest";
import { spaceGeometry } from "./deepSpace.js";
import { resolveTurn } from "./index.js";
import { firstContact } from "./space.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { Fleet, GameState, Planet } from "../types.js";

/** Deep Space: enemy fleets that meet in open space fight (DDR-012 §4.6, owner 2026-12-16). */
const config = {
  ...DEFAULT_CONFIG,
  combatModel: "risk",
  exchangesPerRound: 0,
  autoGenerate: "off",
  deepSpace: true,
  crossingFleets: "skirmish",
  contactRadius: 0.2,
} as GameConfig;

const planet = (id: string, x: number, ownerId: string | null): Planet => ({
  id,
  name: id.toUpperCase(),
  ownerId,
  forces: 5,
  productionRate: 1,
  position: { x, y: 0.2 },
});

/** Unit 0.1 (median route), so the contact radius 0.2 units is 0.02 on the map. */
function state(fleets: Fleet[]): GameState {
  const planets = { a: planet("a", 0.1, "player-1"), b: planet("b", 0.2, null), c: planet("c", 0.3, null), d: planet("d", 0.9, "player-2") };
  const routes = [
    { from: "a", to: "b", distance: 1 },
    { from: "b", to: "c", distance: 1 },
    { from: "c", to: "d", distance: 6 },
  ];
  return {
    round: 3,
    turn: 3,
    planets,
    routes,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets,
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    space: spaceGeometry(planets, routes),
    discovered: { "player-1": ["a"], "player-2": ["d"] },
  };
}

const flying = (id: string, ownerId: string, forces: number, from: [number, number], to: [number, number], remaining = 2): Fleet => ({
  id,
  ownerId,
  from: "",
  to: "",
  forces,
  remainingDistance: remaining,
  fromPos: { x: from[0], y: from[1] },
  toPos: { x: to[0], y: to[1] },
  totalRounds: 2,
  supply: 3,
});

const skirmishes = (r: ReturnType<typeof resolveTurn>) => r.events.filter((e) => e.type === "SPACE_SKIRMISH");

describe("Deep Space encounters in open space (DDR-012 §4.6)", () => {
  it("finds the first contact of two moving points", () => {
    const head = firstContact({ from: { x: 0.4, y: 0.5 }, to: { x: 0.5, y: 0.5 } }, { from: { x: 0.6, y: 0.5 }, to: { x: 0.5, y: 0.5 } }, 0.02);
    expect(head).toBeCloseTo(0.9);
    expect(firstContact({ from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }, { from: { x: 0.01, y: 0 }, to: { x: 0.01, y: 0 } }, 0.02)).toBe(0);
    expect(firstContact({ from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }, { from: { x: 0.5, y: 0 }, to: { x: 0.5, y: 0 } }, 0.02)).toBeNull();
  });

  it("two enemy fleets flying head-on fight where they meet; the survivors fly on", () => {
    const s = state([flying("f1", "player-1", 10, [0.4, 0.5], [0.6, 0.5]), flying("f2", "player-2", 2, [0.6, 0.5], [0.4, 0.5])]);
    const r = resolveTurn(s, {}, config, 3);
    const [sk] = skirmishes(r);
    expect(sk).toBeDefined();
    expect(sk!.data?.at).toBe("@0.5000,0.5000");
    expect(sk!.data?.visibleTo).toEqual(["player-1", "player-2"]);
    // Each side names the start and end of this round's leg, never a home planet
    expect(sk!.data?.a).toMatchObject({ playerId: "player-1", from: "@0.4000,0.5000", to: "@0.5000,0.5000", forces: 10 });
    expect(sk!.data?.b).toMatchObject({ playerId: "player-2", from: "@0.6000,0.5000", to: "@0.5000,0.5000", forces: 2 });
    // Until one side is gone (exchangesPerRound 0)
    const left = r.nextState.fleets;
    expect(left).toHaveLength(1);
    const a = sk!.data?.a as { losses: number };
    const b = sk!.data?.b as { losses: number };
    expect(left[0]!.forces).toBe(left[0]!.ownerId === "player-1" ? 10 - a.losses : 2 - b.losses);
  });

  it("paths that cross at different times do not fight", () => {
    // f1 passes (0.35, 0.5) halfway through the round, f2 only at its end
    const s = state([flying("f1", "player-1", 5, [0.3, 0.5], [0.5, 0.5]), flying("f2", "player-2", 5, [0.35, 0.4], [0.35, 0.6])]);
    const r = resolveTurn(s, {}, config, 3);
    expect(skirmishes(r)).toEqual([]);
    expect(r.nextState.fleets.map((f) => f.forces)).toEqual([5, 5]);
  });

  it("a passing fleet hits a stranded one", () => {
    const stranded: Fleet = { ...flying("f2", "player-2", 4, [0.7, 0.5], [0.5, 0.5], 0), stranded: true };
    const s = state([flying("f1", "player-1", 6, [0.45, 0.5], [0.65, 0.5]), stranded]);
    const r = resolveTurn(s, {}, config, 3);
    const [sk] = skirmishes(r);
    expect(sk).toBeDefined();
    expect(sk!.data?.b).toMatchObject({ playerId: "player-2", from: "@0.5000,0.5000", to: "@0.5000,0.5000" });
    expect(r.nextState.fleets).toHaveLength(1);
  });

  it("fleets of one player never fight each other", () => {
    const s = state([flying("f1", "player-1", 5, [0.4, 0.5], [0.6, 0.5]), flying("f2", "player-1", 5, [0.6, 0.5], [0.4, 0.5])]);
    expect(skirmishes(resolveTurn(s, {}, config, 3))).toEqual([]);
  });

  it("with crossing fleets passing, nothing changes", () => {
    const s = state([flying("f1", "player-1", 10, [0.4, 0.5], [0.6, 0.5]), flying("f2", "player-2", 2, [0.6, 0.5], [0.4, 0.5])]);
    const r = resolveTurn(s, {}, { ...config, crossingFleets: "pass" } as GameConfig, 3);
    expect(skirmishes(r)).toEqual([]);
    expect(r.nextState.fleets.map((f) => f.forces)).toEqual([10, 2]);
  });

  it("a fleet launched this round names its planet as the start of its leg", () => {
    const s = state([flying("f2", "player-2", 1, [0.12, 0.25], [0.12, 0.15], 1)]);
    s.planets.a!.forces = 20;
    const send = { type: "SEND_FORCES" as const, playerId: "player-1", planetId: "a", toPlanetId: "", toPoint: { x: 0.1, y: 0.28 }, forces: 10 };
    const r = resolveTurn(s, { "player-1": [send] }, { ...config, maxFlightRounds: 0 } as GameConfig, 3);
    const sk = skirmishes(r).find((e) => (e.data?.a as { playerId: string }).playerId === "player-1" || (e.data?.b as { playerId: string }).playerId === "player-1");
    expect(sk).toBeDefined();
    const mine = [sk!.data?.a, sk!.data?.b].find((x) => (x as { playerId: string }).playerId === "player-1") as { from: string; to: string };
    expect(mine.from).toBe("a");
    // The same key as its departure, so the replay plays one flight
    expect(r.events.find((e) => e.type === "FLEET_DEPARTED")?.data?.reach).toBe(mine.to);
  });
});
