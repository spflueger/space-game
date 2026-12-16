import { describe, it, expect } from "vitest";
import {
  HIT_RADIUS_SHARE,
  attritionLoss,
  distanceToSegment,
  flightRounds,
  planetAtPoint,
  planetsNearSegment,
  settleSupply,
  spaceGeometry,
  visibleRoutes,
} from "./deepSpace.js";
import { resolveTurn } from "./index.js";
import { validateOrders } from "./orders.js";
import { getPlayerView } from "./view.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import type { Fleet, GameState, Order, Planet } from "../types.js";

/** Deep Space mode (DDR-010). */
const config: GameConfig = {
  ...DEFAULT_CONFIG,
  combatModel: "risk",
  exchangesPerRound: 0,
  conquestProductionDelayRounds: 0,
  productionTiming: "afterBattles",
  autoGenerate: "off",
  crossingFleets: "pass",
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

/** A line of planets: a(0.3) – b(0.4) – c(0.5) – d(0.7); unit 0.1 (median route), d is far away. */
function state(): GameState {
  const planets = {
    a: planet("a", 0.3, "player-1", 20),
    b: planet("b", 0.4, null, 2),
    c: planet("c", 0.5, null, 2),
    d: planet("d", 0.7, "player-2", 5),
  };
  const routes = [
    { from: "a", to: "b", distance: 1 },
    { from: "b", to: "a", distance: 1 },
    { from: "b", to: "c", distance: 1 },
    { from: "c", to: "b", distance: 1 },
    { from: "c", to: "d", distance: 1 },
    { from: "d", to: "c", distance: 1 },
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
    discovered: { "player-1": ["a"], "player-2": ["d"] },
  };
}

const send = (to: string, forces: number, toPoint?: { x: number; y: number }): Order => ({
  type: "SEND_FORCES",
  playerId: "player-1",
  planetId: "a",
  toPlanetId: to,
  forces,
  ...(toPoint ? { toPoint } : {}),
});

describe("Deep Space distances (DDR-010 §2)", () => {
  it("uses the median route length as unit and 1.1 × the drawn own-planet size as hit radius", () => {
    const g = state().space!;
    expect(g.unit).toBeCloseTo(0.1);
    expect(g.mapRadius).toBeCloseTo(0.2);
    expect(HIT_RADIUS_SHARE).toBeCloseTo((1.1 * 24) / 340, 12);
    expect(g.hitRadius).toBeCloseTo(0.2 * HIT_RADIUS_SHARE, 12);
  });

  it("a point just beside the drawn planet is a hit; the nearest planet wins", () => {
    const s = state();
    const g = s.space!;
    // The drawn own planet is 24 of 340: a point 1.05 × that far from b still hits b, 1.15 × not
    const drawn = g.mapRadius * (24 / 340);
    expect(planetAtPoint(s.planets, { x: 0.4, y: 0.5 + 1.05 * drawn }, g)).toBe("b");
    expect(planetAtPoint(s.planets, { x: 0.4, y: 0.5 + 1.15 * drawn }, g)).toBeNull();
    const twin = { ...s.planets, e: planet("e", 0.4 + g.hitRadius, null, 1) };
    expect(planetAtPoint(twin, { x: 0.4 + 0.6 * g.hitRadius, y: 0.5 }, g)).toBe("e");
  });

  it("measures the distance to a flight segment", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1, y: 0 };
    expect(distanceToSegment({ x: 0.5, y: 0.3 }, a, b)).toBeCloseTo(0.3);
    expect(distanceToSegment({ x: -0.3, y: 0.4 }, a, b)).toBeCloseTo(0.5);
    expect(distanceToSegment({ x: 1.3, y: 0.4 }, a, b)).toBeCloseTo(0.5);
    expect(distanceToSegment({ x: 0.3, y: 0.4 }, a, a)).toBeCloseTo(0.5);
    const planets = { p: planet("p", 0.5, null, 1), q: planet("q", 0.9, null, 1) };
    expect(planetsNearSegment(planets, { x: 0.3, y: 0.52 }, { x: 0.7, y: 0.52 }, 0.03)).toEqual(["p"]);
  });

  it("reaches a planet 1.1 units away in one round, 1.5 units in two", () => {
    const g = { unit: 1, hitRadius: 0.15, mapRadius: 5 };
    expect(flightRounds(1.1, g, true)).toBe(1);
    expect(flightRounds(1.5, g, true)).toBe(2);
    expect(flightRounds(1.1, g, false)).toBe(2);
    expect(flightRounds(0.2, g, false)).toBe(1);
  });

  it("loses units without supplies: 50 % takes 5 → 2 → 1 → 0, 0 % never", () => {
    expect([5, 2, 1].map((n) => n - attritionLoss(n, 50))).toEqual([2, 1, 0]);
    expect(attritionLoss(5, 100)).toBe(5);
    expect(attritionLoss(5, 0)).toBe(0);
    expect(attritionLoss(10, 10)).toBe(1);
    const f: Fleet = { id: "f", ownerId: "p", from: "", to: "", forces: 5, remainingDistance: 0, stranded: true, supply: 1 };
    expect(settleSupply(f, { spaceAttrition: 50 })).toEqual({ fleet: { ...f, supply: 0 }, lost: 0 });
    expect(settleSupply({ ...f, supply: 0 }, { spaceAttrition: 50 })).toEqual({ fleet: { ...f, supply: 0, forces: 2 }, lost: 3 });
  });
});

describe("Deep Space knowledge (DDR-010 §3)", () => {
  it("starts with only the own planets known and hides the rest of the map", () => {
    const initial = createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 3 } as GameConfig);
    expect(initial.discovered!["player-1"]).toEqual(["p-0-0"]);
    const v = getPlayerView(initial, "player-1", { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"] } as GameConfig);
    expect(Object.keys(v.planets)).toEqual(["p-0-0"]);
    expect(v.routes).toEqual([]);
    expect(v.deepSpace?.supplyRounds).toBe(2);
    // The DEV and spectator views see the whole map
    const all = getPlayerView(initial, "player-1", { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"] } as GameConfig, { revealMap: true });
    expect(Object.keys(all.planets).length).toBe(Object.keys(initial.planets).length);
  });

  it("a Survey finds the planets in range; their owners stay unknown; lanes need an own end", () => {
    const s = state();
    const r = resolveTurn(s, { "player-1": [{ type: "SURVEY", playerId: "player-1", planetId: "a" }] }, config, 1);
    // surveyRange 2 units = 0.2: b (0.1) and c (0.2) but not d (0.4)
    expect(r.nextState.discovered!["player-1"]).toEqual(["a", "b", "c"]);
    const v = getPlayerView(r.nextState, "player-1", config);
    expect(Object.keys(v.planets).sort()).toEqual(["a", "b", "c"]);
    expect(v.planets.b!.ownerUnknown).toBe(true);
    expect(v.planets.b!.forces).toBeNull();
    expect(visibleRoutes(r.nextState, "player-1").map((x) => `${x.from}-${x.to}`)).toEqual(["a-b", "b-a"]);
    expect(r.events.find((e) => e.type === "SURVEY")?.data?.found).toBe(2);
  });

  it("a Scan shows units but no owners, unless the Decoder card is played or the room says so", () => {
    const s = state();
    s.discovered!["player-1"] = ["a", "b", "c", "d"];
    s.planets.c!.ownerId = "player-2";
    const scan: Order = { type: "SCAN", playerId: "player-1", planetId: "a" };
    // scanRange 2.5 units = 0.25 reaches c (0.2) and not d (0.4)
    const scanConfig = { ...config, scanRange: 2.5 } as GameConfig;
    const plain = resolveTurn(s, { "player-1": [scan] }, scanConfig, 1).nextState;
    const v = getPlayerView(plain, "player-1", config);
    expect(v.planets.c!.forces).not.toBeNull();
    expect(v.planets.c!.ownerId).toBeNull();
    expect(v.planets.c!.ownerUnknown).toBe(true);
    const shown = resolveTurn(s, { "player-1": [scan] }, { ...scanConfig, scanShowsOwner: true }, 1).nextState;
    expect(getPlayerView(shown, "player-1", config).planets.c!.ownerId).toBe("player-2");
    // Decoder (DDR-010 §5)
    const cardConfig = { ...scanConfig, cardMode: "commandDeck" } as GameConfig;
    s.cards = {
      "player-1": { draw: [], hand: ["decoder"], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 },
      "player-2": { draw: [], hand: [], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 },
    };
    const decoder: Order = { type: "PLAY_CARD", playerId: "player-1", planetId: "a", cardId: "decoder", targets: { decoder: "a" } };
    const decoded = resolveTurn(s, { "player-1": [scan, decoder] }, cardConfig, 1).nextState;
    expect(getPlayerView(decoded, "player-1", cardConfig).planets.c!.ownerId).toBe("player-2");
  });
});

describe("Deep Space flights (DDR-010 §4)", () => {
  it("only known planets or points on the map are targets; Survey and Fly only in the mode", () => {
    const s = state();
    expect(validateOrders(s, "player-1", [send("d", 3)], config).rejectedOrders).toHaveLength(1);
    expect(validateOrders(s, "player-1", [send("", 3, { x: 0.6, y: 0.5 })], config).rejectedOrders).toEqual([]);
    expect(validateOrders(s, "player-1", [send("", 3, { x: 1.6, y: 0.5 })], config).rejectedOrders).toHaveLength(1);
    const survey: Order = { type: "SURVEY", playerId: "player-1", planetId: "a" };
    expect(validateOrders(s, "player-1", [survey], { ...config, deepSpace: false }).rejectedOrders).toHaveLength(1);
  });

  it("a flight to a point over a planet lands there and finds it", () => {
    const s = state();
    // A point is timed by its full distance (the hit is unknown at the start): 0.099 = 1 round
    const r = resolveTurn(s, { "player-1": [send("", 15, { x: 0.399, y: 0.5 })] }, config, 1);
    expect(r.nextState.planets.b!.ownerId).toBe("player-1");
    expect(r.nextState.discovered!["player-1"]).toContain("b");
    expect(r.nextState.fleets).toEqual([]);
  });

  it("a flight into empty space strands; supplies last 2 rounds, then the fleet is lost (100 %)", () => {
    let s = state();
    let r = resolveTurn(s, { "player-1": [send("", 4, { x: 0.33, y: 0.57 })] }, config, 1);
    expect(r.events.some((e) => e.type === "FLEET_STRANDED")).toBe(true);
    let fleet = r.nextState.fleets[0]!;
    expect(fleet).toMatchObject({ stranded: true, forces: 4, supply: 1 });
    // The own view shows the fleet at its point
    expect(getPlayerView(r.nextState, "player-1", config).fleets[0]?.toPos).toEqual({ x: 0.33, y: 0.57 });
    r = resolveTurn(r.nextState, {}, config, 2);
    fleet = r.nextState.fleets[0]!;
    expect(fleet.supply).toBe(0);
    r = resolveTurn(r.nextState, {}, config, 3);
    expect(r.nextState.fleets).toEqual([]);
    expect(r.events.some((e) => e.type === "FLEET_LOST_IN_SPACE")).toBe(true);
    s = r.nextState;
    expect(s.planets.a!.forces).toBeGreaterThan(0);
  });

  it("a stranded fleet flies on with a free Fly order and lands back home", () => {
    const s = state();
    const out = resolveTurn(s, { "player-1": [send("", 4, { x: 0.33, y: 0.57 })] }, config, 1).nextState;
    const fleet = out.fleets[0]!;
    const fly: Order = { type: "FLY", playerId: "player-1", planetId: "", fleetId: fleet.id, toPlanetId: "a" };
    // Free by default: with no action left (one planet, one action used by a Survey) it still goes
    const survey: Order = { type: "SURVEY", playerId: "player-1", planetId: "a" };
    expect(validateOrders(out, "player-1", [survey, fly], config).rejectedOrders).toEqual([]);
    expect(validateOrders(out, "player-1", [survey, fly], { ...config, strandedOrderCostsAction: true }).rejectedOrders).toHaveLength(1);
    const back = resolveTurn(out, { "player-1": [fly] }, config, 2).nextState;
    expect(back.fleets).toEqual([]);
    expect(back.planets.a!.forces).toBe(out.planets.a!.forces + 4 + 1);
  });

  it("a flight along an own lane uses no supplies", () => {
    const s = state();
    s.discovered!["player-1"] = ["a", "b", "c", "d"];
    s.planets.b!.ownerId = "player-1";
    s.planets.b!.forces = 10;
    // b → d: 0.3 away (3 rounds) in open space; b → c on the lane b–c
    const far: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "b", toPlanetId: "d", forces: 3 };
    const r = resolveTurn(s, { "player-1": [far] }, config, 1);
    expect(r.nextState.fleets[0]).toMatchObject({ remainingDistance: 2, supply: 1 });
    const lane: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "b", toPlanetId: "c", forces: 8 };
    const launched = resolveTurn(s, { "player-1": [lane] }, config, 1);
    expect(launched.nextState.planets.c!.ownerId).toBe("player-1");
  });

  it("spots enemy fleets in open space: Scan with units, Survey without (Q20)", () => {
    const s = state();
    s.discovered!["player-1"] = ["a", "b", "c", "d"];
    // An enemy fleet stranded at 0.45 (1.5 units from a), one far away at 0.9
    s.fleets = [
      { id: "e1", ownerId: "player-2", from: "d", to: "", forces: 6, remainingDistance: 0, fromPos: { x: 0.7, y: 0.5 }, toPos: { x: 0.45, y: 0.5 }, totalRounds: 3, supply: 2, stranded: true },
      { id: "e2", ownerId: "player-2", from: "d", to: "", forces: 2, remainingDistance: 0, fromPos: { x: 0.7, y: 0.5 }, toPos: { x: 0.9, y: 0.9 }, totalRounds: 3, supply: 2, stranded: true },
    ];
    const scan = resolveTurn(s, { "player-1": [{ type: "SCAN", playerId: "player-1", planetId: "a" }] }, config, 1).nextState;
    expect(scan.spottedFleets!["player-1"]).toEqual([{ id: "e1", ownerId: null, at: { x: 0.45, y: 0.5 }, forces: 6, stranded: true }]);
    expect(getPlayerView(scan, "player-1", config).spottedFleets).toHaveLength(1);
    const survey = resolveTurn(s, { "player-1": [{ type: "SURVEY", playerId: "player-1", planetId: "a" }] }, config, 1).nextState;
    expect(survey.spottedFleets!["player-1"]![0]).toMatchObject({ id: "e1", forces: null, ownerId: null });
    const owners = resolveTurn(s, { "player-1": [{ type: "SCAN", playerId: "player-1", planetId: "a" }] }, { ...config, scanShowsOwner: true }, 1).nextState;
    expect(owners.spottedFleets!["player-1"]![0]!.ownerId).toBe("player-2");
    // Nothing ordered: nothing spotted
    expect(resolveTurn(s, {}, config, 1).nextState.spottedFleets!["player-1"]).toBeUndefined();
  });

  it("a fleet sees planets and enemy fleets along its whole path this round, with units and owners", () => {
    const s = state();
    // e lies beside the first round's path (a 0.3 → 0.3875), but far from both of its ends
    s.planets.e = planet("e", 0.35, "player-2", 7);
    s.planets.e.position = { x: 0.35, y: 0.53 };
    s.fleets = [
      { id: "e1", ownerId: "player-2", from: "d", to: "", forces: 6, remainingDistance: 0, fromPos: { x: 0.7, y: 0.5 }, toPos: { x: 0.34, y: 0.485 }, totalRounds: 4, supply: 2, stranded: true },
      { id: "e2", ownerId: "player-2", from: "d", to: "", forces: 2, remainingDistance: 0, fromPos: { x: 0.7, y: 0.5 }, toPos: { x: 0.34, y: 0.45 }, totalRounds: 4, supply: 2, stranded: true },
    ];
    // A Scan in the same round sees e without its owner; the fleet's vision adds the owner
    const scan: Order = { type: "SCAN", playerId: "player-1", planetId: "a" };
    const r = resolveTurn(s, { "player-1": [send("", 5, { x: 0.65, y: 0.5 }), scan] }, config, 1).nextState;
    expect(r.fleets.find((f) => f.ownerId === "player-1")).toMatchObject({ remainingDistance: 3 });
    expect(r.discovered!["player-1"]).toContain("e");
    expect(r.scanIntel["player-1"]!.planets!.e).toEqual({ round: 1, forces: 8, ownerId: "player-2", source: "scan" });
    const v = getPlayerView(r, "player-1", config);
    expect(v.planets.e!.ownerId).toBe("player-2");
    expect(v.planets.e!.forces).toBe(8);
    // e1 (0.015 off the path) is spotted with units and owner; e2 (0.05 off) is not
    expect(r.spottedFleets!["player-1"]).toEqual([{ id: "e1", ownerId: "player-2", at: { x: 0.34, y: 0.485 }, forces: 6, stranded: true }]);
    // Without the Scan the path alone finds e (its end point would not)
    const alone = resolveTurn(s, { "player-1": [send("", 5, { x: 0.65, y: 0.5 })] }, config, 1).nextState;
    expect(alone.discovered!["player-1"]).toEqual(["a", "b", "e"]);
    expect(alone.spottedFleets!["player-1"]!.map((f) => f.id)).toEqual(["e1"]);
  });
});
