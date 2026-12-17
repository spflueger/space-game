import { describe, it, expect } from "vitest";
import {
  buildOrderMarkers,
  compactArrowLabel,
  isArrowExpanded,
  keepExpandedArrow,
  buildRoundReplay,
  latestEventRound,
  shipLaunchDelays,
  touchMinScale,
  REPLAY_TIMING,
  siegeMarkers,
  type PlanetPoint,
} from "./feedback.js";
import type { PlayerView } from "../engine/view.js";
import type { GameState, Order, TurnEvent } from "../types.js";
import { resolveTurn } from "../engine/index.js";
import { spaceGeometry } from "../engine/deepSpace.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";

const view: PlayerView = {
  round: 3,
  playerId: "player-1",
  planets: {
    a: { id: "a", name: "Alpha", ownerId: "player-1", forces: 10, productionRate: 1 },
    b: { id: "b", name: "Beta", ownerId: "player-1", forces: 6, productionRate: 1 },
    c: { id: "c", name: "Gamma", ownerId: null, forces: null, productionRate: 1 },
  },
  routes: [],
  players: {
    "player-1": { id: "player-1", name: "Ann", isAlive: true },
    "player-2": { id: "player-2", name: "Bob", isAlive: true },
  },
  fleets: [],
  isGameOver: false,
  winnerId: null,
  actionBudget: 3,
};

const points: Record<string, PlanetPoint> = {
  a: { x: 100, y: 100, radius: 24 },
  b: { x: 300, y: 100, radius: 24 },
  c: { x: 100, y: 300, radius: 20 },
};

const send = (from: string, to: string, forces: number): Order => ({
  type: "SEND_FORCES",
  playerId: "player-1",
  planetId: from,
  toPlanetId: to,
  forces,
});

describe("buildOrderMarkers", () => {
  it("draws an attack arrow to a foreign planet and a reinforce arrow to an own one", () => {
    const { arrows } = buildOrderMarkers([send("a", "c", 4), send("a", "b", 2)], view, points, 2);
    expect(arrows.map((a) => [a.toId, a.kind, a.forces])).toEqual([
      ["c", "attack", 4],
      ["b", "reinforce", 2],
    ]);
  });

  it("starts and ends the arrow outside the planet circles", () => {
    const [arrow] = buildOrderMarkers([send("a", "b", 3)], view, points, 2).arrows;
    expect(arrow!.x1).toBeGreaterThan(100 + 24);
    expect(arrow!.x2).toBeLessThan(300 - 24);
    expect(arrow!.y1).toBe(100);
    expect(arrow!.labelX).toBeCloseTo((arrow!.x1 + arrow!.x2) / 2);
  });

  it("merges repeated sends on the same route and offsets opposite arrows", () => {
    const { arrows } = buildOrderMarkers([send("a", "b", 3), send("a", "b", 2), send("b", "a", 1)], view, points, 2);
    expect(arrows).toHaveLength(2);
    expect(arrows[0]!.forces).toBe(5);
    // Opposite directions are pushed to different sides of the route
    expect(arrows[0]!.y1).not.toBe(arrows[1]!.y1);
  });

  it("draws a queued retreat as a retreat arrow with all landed units and no −/+ (DDR-003 §6)", () => {
    const siegeView: PlayerView = {
      ...view,
      planets: {
        ...view.planets,
        c: { id: "c", name: "Gamma", ownerId: "player-2", forces: 3, productionRate: 1, contested: true, landed: { "player-1": 4 } },
      },
    };
    const retreat: Order = { type: "RETREAT", playerId: "player-1", planetId: "c", toPlanetId: "a" };
    const { arrows } = buildOrderMarkers([retreat, send("a", "c", 2)], siegeView, points, 2);
    const r = arrows.find((a) => a.kind === "retreat")!;
    expect([r.fromId, r.toId, r.forces, r.canIncrease, r.canDecrease]).toEqual(["c", "a", 4, false, false]);
    // The send the other way is offset to its own side of the route
    const s2 = arrows.find((a) => a.kind === "attack")!;
    expect(s2.x1).not.toBe(r.x2);
  });

  it("adds one generate badge with the total bonus and a scan badge", () => {
    const orders: Order[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "a" },
      { type: "GENERATE", playerId: "player-1", planetId: "a" },
      { type: "SCAN", playerId: "player-1", planetId: "b" },
    ];
    const { badges, arrows } = buildOrderMarkers(orders, view, points, 2);
    expect(arrows).toEqual([]);
    expect(badges.map((b) => [b.planetId, b.kind, b.label])).toEqual([
      ["a", "generate", "+4"],
      ["b", "scan", ""],
    ]);
  });

  it("enables + while the origin has unqueued units and − above 1 unit", () => {
    const [arrow] = buildOrderMarkers([send("a", "b", 1)], view, points, 2).arrows;
    expect(arrow).toMatchObject({ canIncrease: true, canDecrease: false });
    const [full, other] = buildOrderMarkers([send("a", "b", 6), send("a", "c", 4)], view, points, 2).arrows;
    expect(full).toMatchObject({ canIncrease: false, canDecrease: true });
    expect(other).toMatchObject({ canIncrease: false, canDecrease: true });
  });

  it("skips orders on planets without a position", () => {
    expect(buildOrderMarkers([send("a", "zzz", 1)], view, points, 2).arrows).toEqual([]);
  });
});

describe("shipLaunchDelays", () => {
  it("exposes predictable replay timing knobs", () => {
    expect(REPLAY_TIMING.actionMs).toBe(2000);
    expect(REPLAY_TIMING.resultMs).toBe(5000);
    expect(REPLAY_TIMING.flightMs).toBe(500);
  });

  it("sends one ship per unit, slower for few units and faster for many", () => {
    const two = shipLaunchDelays(2);
    const ten = shipLaunchDelays(10);
    expect(two).toHaveLength(2);
    expect(ten).toHaveLength(10);
    expect(two[1]! - two[0]!).toBeGreaterThan(ten[1]! - ten[0]!);
  });

  it("lands the last ship by the end of phase 1 and caps the ship count", () => {
    const delays = shipLaunchDelays(500);
    expect(delays).toHaveLength(REPLAY_TIMING.maxShips);
    expect(delays[delays.length - 1]! + REPLAY_TIMING.flightMs).toBeLessThanOrEqual(REPLAY_TIMING.actionMs);
    expect(shipLaunchDelays(0)).toEqual([0]);
  });
});

const players = view.players;

describe("buildRoundReplay", () => {
  it("draws a space skirmish in the middle of the route and the enemy's survivors flying on (DDR-003 §10)", () => {
    const events: TurnEvent[] = [
      { type: "FLEET_DEPARTED", round: 5, playerId: "player-1", planetId: "a", description: "", data: { forces: 6, to: "b" } },
      {
        type: "SPACE_SKIRMISH",
        round: 5,
        playerId: "player-1",
        description: "",
        data: {
          a: { playerId: "player-1", from: "a", to: "b", forces: 6, losses: 1 },
          b: { playerId: "player-2", from: "b", to: "a", forces: 4, losses: 3 },
          exchanges: 2,
          visibleTo: ["player-1", "player-2"],
        },
      },
    ];
    const replay = buildRoundReplay(events, 5, "player-1", players);
    expect(replay.skirmishes).toHaveLength(1);
    expect(replay.skirmishes[0]).toMatchObject({ fromId: "a", toId: "b" });
    expect(replay.skirmishes[0]!.result).toMatchObject({ text: "SKIRMISH", sub: "3 killed · −1 lost", tone: "good" });
    expect(replay.flights.map((f) => [f.ownerId, f.fromId, f.toId, f.units])).toEqual([
      ["player-1", "a", "b", 6],
      ["player-2", "b", "a", 1],
    ]);
    // An onlooker (DEV) sees both sides' losses
    expect(buildRoundReplay(events, 5, "player-3", players).skirmishes[0]!.result.sub).toBe("Ann −1 · Bob −3");
  });

  it("shows a retreat as ships leaving the besieged planet and a RETREAT label", () => {
    const events: TurnEvent[] = [
      { type: "RETREAT", round: 6, playerId: "player-1", planetId: "c", description: "", data: { forces: 5, lost: 2, survivors: 3, to: "a" } },
    ];
    const replay = buildRoundReplay(events, 6, "player-1", players);
    expect(replay.flights.map((f) => [f.fromId, f.toId, f.units])).toEqual([["c", "a", 3]]);
    expect(replay.results).toEqual([expect.objectContaining({ planetId: "c", text: "RETREAT", sub: "5 out · −2 to retreat fire", tone: "bad" })]);
  });

  it("shows the viewer's won attack with ships, a clash and WON with own losses", () => {
    const events: TurnEvent[] = [
      { type: "FLEET_DEPARTED", round: 2, playerId: "player-1", planetId: "a", description: "", data: { forces: 8, to: "c" } },
      {
        type: "BATTLE_RESOLVED",
        round: 2,
        playerId: "player-1",
        planetId: "c",
        description: "",
        data: { attackerId: "player-1", defenderId: null, attackingForces: 8, attackerLosses: 3, defenderLosses: 5, winnerSide: "attacker", origins: { a: 8 } },
      },
      { type: "PLANET_CONQUERED", round: 2, playerId: "player-1", planetId: "c", description: "", data: { previousOwnerId: null, attackerId: "player-1" } },
    ];
    const replay = buildRoundReplay(events, 2, "player-1", players);
    expect(replay.flights).toEqual([
      expect.objectContaining({ fromId: "a", toId: "c", units: 8, kind: "attack", ownerId: "player-1" }),
    ]);
    expect(replay.effects.map((e) => e.kind)).toEqual(["clash", "capture"]);
    expect(replay.results).toEqual([
      expect.objectContaining({ planetId: "c", text: "WON", sub: "⚔ 8 in · 5 killed · −3 lost", tone: "good", vs: undefined }),
    ]);
  });

  it("shows a defended attack on the viewer with incoming units, enemy losses, and the viewer's losses", () => {
    const events: TurnEvent[] = [
      {
        type: "BATTLE_RESOLVED",
        round: 4,
        playerId: "player-2",
        planetId: "a",
        description: "",
        data: { attackerId: "player-2", defenderId: "player-1", attackingForces: 4, attackerLosses: 4, defenderLosses: 2, winnerSide: "defender", origins: { c: 4 } },
      },
    ];
    const replay = buildRoundReplay(events, 4, "player-1", players);
    expect(replay.flights).toEqual([expect.objectContaining({ fromId: "c", toId: "a", units: 4, kind: "attack", ownerId: "player-2" })]);
    expect(replay.results[0]).toMatchObject({
      text: "DEFENDED",
      vs: { prefix: "vs", name: "Bob" },
      sub: "⚔ 4 in · 4 killed · −2 lost",
      tone: "good",
    });
  });

  it("shows a lost planet as LOST to the attacker with forces details", () => {
    const events: TurnEvent[] = [
      {
        type: "BATTLE_RESOLVED",
        round: 4,
        playerId: "player-2",
        planetId: "a",
        description: "",
        data: { attackerId: "player-2", defenderId: "player-1", attackingForces: 12, attackerLosses: 1, defenderLosses: 10, winnerSide: "attacker", origins: { c: 12 } },
      },
      { type: "PLANET_CONQUERED", round: 4, playerId: "player-2", planetId: "a", description: "", data: { previousOwnerId: "player-1", attackerId: "player-2" } },
    ];
    const { results } = buildRoundReplay(events, 4, "player-1", players);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ text: "LOST", vs: { prefix: "to", name: "Bob" }, sub: "⚔ 12 in · 1 killed · −10 lost", tone: "bad" });
  });

  it("shows an undefended planet conquest with incoming forces", () => {
    const events: TurnEvent[] = [
      { type: "PLANET_CONQUERED", round: 4, playerId: "player-2", planetId: "a", description: "", data: { previousOwnerId: "player-1", attackerId: "player-2", forces: 5 } },
    ];
    const { results } = buildRoundReplay(events, 4, "player-1", players);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ text: "LOST", vs: { prefix: "to", name: "Bob" }, sub: "⚔ 5 in · undefended", tone: "bad" });
  });

  it("does not duplicate ships when the departure is visible too (dev mode)", () => {
    const events: TurnEvent[] = [
      { type: "FLEET_DEPARTED", round: 1, playerId: "player-2", planetId: "c", description: "", data: { forces: 4, to: "a" } },
      {
        type: "BATTLE_RESOLVED",
        round: 1,
        playerId: "player-2",
        planetId: "a",
        description: "",
        data: { attackerId: "player-2", defenderId: "player-1", attackingForces: 4, attackerLosses: 4, defenderLosses: 2, winnerSide: "defender", origins: { c: 4 } },
      },
    ];
    expect(buildRoundReplay(events, 1, "player-1", players).flights).toHaveLength(1);
    // A third party (dev mode) sees the attacker's side
    expect(buildRoundReplay(events, 1, "player-3", players).results[0]).toMatchObject({ text: "LOST", vs: { name: "Bob" }, sub: "⚔ 4 in · 2 killed · −4 lost" });
  });

  it("shows generate, scan, reinforcements and void actions, and skips passive production", () => {
    const events: TurnEvent[] = [
      { type: "FLEET_DEPARTED", round: 5, playerId: "player-1", planetId: "a", description: "", data: { forces: 3, to: "b" } },
      { type: "REINFORCEMENTS_ARRIVED", round: 5, playerId: "player-1", planetId: "b", description: "", data: { forces: 3 } },
      { type: "GENERATE_APPLIED", round: 5, playerId: "player-1", planetId: "a", description: "", data: { count: 2, forces: 4 } },
      { type: "SCAN_PERFORMED", round: 5, playerId: "player-1", planetId: "a", description: "" },
      { type: "SCAN_VOID", round: 5, playerId: "player-1", planetId: "c", description: "" },
      { type: "PRODUCTION_AWARDED", round: 5, playerId: "player-1", planetId: "a", description: "", data: { forces: 1 } },
      { type: "SCAN_PERFORMED", round: 4, playerId: "player-1", planetId: "b", description: "" },
    ];
    const replay = buildRoundReplay(events, 5, "player-1", players);
    expect(replay.flights).toEqual([expect.objectContaining({ kind: "reinforce", units: 3 })]);
    expect(replay.effects.map((e) => e.kind)).toEqual(["generate", "scan"]);
    expect(replay.results.map((r) => [r.planetId, r.text, r.stack])).toEqual([
      ["b", "+3", 0],
      ["a", "+4", 0],
      ["a", "SCANNED", 1],
      ["c", "VOID", 0],
    ]);
  });

  it("animates Deep Space flights only to this round's point and from the last leg's start", () => {
    const events: TurnEvent[] = [
      { type: "FLEET_DEPARTED", round: 4, playerId: "player-1", planetId: "a", description: "", data: { forces: 5, to: "c", reach: "@0.4000,0.5000" } },
      { type: "FLEET_DEPARTED", round: 4, playerId: "player-1", description: "", data: { forces: 2, to: "b", fromPoint: "@0.2000,0.2000", reach: "b" } },
      { type: "BATTLE_RESOLVED", round: 4, playerId: "player-2", planetId: "a", description: "", data: { attackerId: "player-2", defenderId: "player-1", attackingForces: 3, attackerLosses: 3, defenderLosses: 0, winnerSide: "defender", origins: { "@0.6000,0.6000": 3 } } },
    ];
    const flights = buildRoundReplay(events, 4, "player-1", players).flights.map((f) => [f.fromId, f.toId]);
    expect(flights).toEqual([
      ["a", "@0.4000,0.5000"],
      ["@0.2000,0.2000", "b"],
      ["@0.6000,0.6000", "a"],
    ]);
  });

  it("plays one Deep Space flight for a point order that lands on a planet (owner feedback 2026-12-16)", () => {
    // A 1-round flight from a to a point beside b: the engine names b as reach and a as the origin
    const planets = {
      a: { id: "a", name: "A", ownerId: "player-1", forces: 30, productionRate: 1, position: { x: 0.3, y: 0.5 } },
      b: { id: "b", name: "B", ownerId: null, forces: 1, productionRate: 1, position: { x: 0.4, y: 0.5 } },
    };
    const routes = [
      { from: "a", to: "b", distance: 1 },
      { from: "b", to: "a", distance: 1 },
    ];
    const state: GameState = {
      round: 1,
      turn: 1,
      planets,
      routes,
      players: { "player-1": { id: "player-1", name: "Ann", isAlive: true }, "player-2": { id: "player-2", name: "Bob", isAlive: true } },
      fleets: [],
      scanIntel: {},
      isGameOver: false,
      winnerId: null,
      space: spaceGeometry(planets, routes),
      discovered: { "player-1": ["a", "b"] },
    };
    const config = { ...DEFAULT_CONFIG, combatModel: "risk", exchangesPerRound: 0, autoGenerate: "off", deepSpace: true } as GameConfig;
    const send: Order = { type: "SEND_FORCES", playerId: "player-1", planetId: "a", toPlanetId: "", toPoint: { x: 0.39, y: 0.505 }, forces: 10 };
    const { events } = resolveTurn(state, { "player-1": [send] }, config, 1);
    const flights = buildRoundReplay(events, 1, "player-1", players).flights;
    expect(flights.map((f) => [f.fromId, f.toId, f.kind])).toEqual([["a", "b", "attack"]]);
  });

  it("shows a Deep Space clash in open space at the meeting point (DDR-010 §4.6)", () => {
    const events: TurnEvent[] = [
      {
        type: "SPACE_SKIRMISH",
        round: 4,
        playerId: "player-1",
        description: "",
        data: {
          a: { playerId: "player-1", from: "@0.4000,0.5000", to: "@0.5000,0.5000", forces: 10, losses: 1 },
          b: { playerId: "player-2", from: "@0.5000,0.6000", to: "@0.5000,0.6000", forces: 2, losses: 2 },
          exchanges: 2,
          at: "@0.4900,0.5500",
          visibleTo: ["player-1", "player-2"],
        },
      },
    ];
    const replay = buildRoundReplay(events, 4, "player-1", players);
    expect(replay.skirmishes[0]).toMatchObject({ atId: "@0.4900,0.5500", fromId: "@0.4000,0.5000" });
    expect(replay.skirmishes[0]!.result.sub).toBe("2 killed · −1 lost");
    // The survivors fly on along this round's leg; a waiting fleet does not fly
    expect(replay.flights.map((f) => [f.fromId, f.toId, f.units])).toEqual([["@0.4000,0.5000", "@0.5000,0.5000", 9]]);
  });

  it("shows a Deep Space Survey as wide waves with the number of new planets (DDR-010)", () => {
    const events: TurnEvent[] = [
      { type: "SURVEY", round: 3, playerId: "player-1", planetId: "a", description: "", data: { found: 2 } },
    ];
    const replay = buildRoundReplay(events, 3, "player-1", players);
    expect(replay.effects.map((e) => e.kind)).toEqual(["survey"]);
    expect(replay.results[0]).toMatchObject({ planetId: "a", text: "SURVEYED", sub: "2 new planets" });
  });

  it("shows an undefended capture without a clash", () => {
    const events: TurnEvent[] = [
      { type: "PLANET_CONQUERED", round: 2, playerId: "player-2", planetId: "a", description: "", data: { previousOwnerId: "player-1", forces: 5, origins: { c: 5 } } },
    ];
    const replay = buildRoundReplay(events, 2, "player-1", players);
    expect(replay.flights).toHaveLength(1);
    expect(replay.effects.map((e) => e.kind)).toEqual(["capture"]);
    expect(replay.results[0]).toMatchObject({ text: "LOST", sub: "⚔ 5 in · undefended", tone: "bad" });
  });
});

describe("latestEventRound", () => {
  it("returns the highest round or null", () => {
    expect(latestEventRound([])).toBeNull();
    expect(
      latestEventRound([
        { type: "X", round: 2, description: "" },
        { type: "X", round: 5, description: "" },
        { type: "X", round: 3, description: "" },
      ])
    ).toBe(5);
  });
});

describe("touchMinScale (T98)", () => {
  it("sets no minimum for mouse controls", () => {
    expect(touchMinScale(400, 0.5, false, 34)).toBe(0);
  });

  it("keeps touch targets at the minimum on-screen size, below 1 when zoomed in", () => {
    // 34 units at 400px viewport and zoom 1 = 17px on screen: needs about 2.6x for 44px
    expect(touchMinScale(400, 1, true, 34)).toBeCloseTo(44 / 17);
    // 34 units at 800px and zoom 2 = 68px: the controls may shrink to 44/68 of their size
    expect(touchMinScale(800, 2, true, 34)).toBeCloseTo(44 / 68);
  });
});

describe("sieges on the map and in the replay (DDR-003 §4)", () => {
  const points: Record<string, PlanetPoint> = {
    a: { x: 10, y: 10, radius: 20 },
    b: { x: 50, y: 50, radius: 20 },
  };

  it("builds siege markers only for planets the view shows as contested", () => {
    const sieged: PlayerView = {
      ...view,
      planets: {
        ...view.planets,
        b: { ...view.planets.b!, contested: true, landed: { "player-2": 3, "player-3": 5 } },
      },
    };
    const markers = siegeMarkers(sieged, points);
    expect(markers).toHaveLength(1);
    expect(markers[0]!.planetId).toBe("b");
    expect(markers[0]!.landed.map((l) => l.units)).toEqual([5, 3]);
    expect(siegeMarkers(view, points)).toEqual([]);
    expect(siegeMarkers(null, points)).toEqual([]);
  });

  it("labels an undecided battle as SIEGE and a neutralized planet as NEUTRAL", () => {
    const events: TurnEvent[] = [
      {
        type: "BATTLE_RESOLVED",
        round: 5,
        playerId: "player-1",
        planetId: "c",
        description: "",
        data: {
          attackerId: "player-1",
          defenderId: "player-2",
          attackingForces: 8,
          attackerLosses: 2,
          defenderLosses: 3,
          winnerSide: "contested",
          origins: { a: 8 },
        },
      },
      { type: "PLANET_NEUTRALIZED", round: 5, planetId: "b", description: "", data: {} },
    ];
    const { results } = buildRoundReplay(events, 5, "player-1", view.players);
    expect(results.map((r) => r.text)).toEqual(["SIEGE", "NEUTRAL"]);
  });
});

describe("auto Generate in the replay (DDR-003 §9)", () => {
  it("labels auto Generate and keeps effect keys unique next to a manual one", () => {
    const events: TurnEvent[] = [
      { type: "GENERATE_APPLIED", round: 6, playerId: "player-1", planetId: "a", description: "", data: { count: 1, forces: 2 } },
      { type: "GENERATE_APPLIED", round: 6, playerId: "player-1", planetId: "a", description: "", data: { count: 1, forces: 2, auto: true } },
    ];
    const replay = buildRoundReplay(events, 6, "player-1", view.players);
    expect(replay.results.map((r) => r.sub)).toEqual(["generated", "auto-generated"]);
    const keys = replay.effects.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("compact planned-order arrows (T95)", () => {
  it("expands every arrow with E, only the tapped one otherwise, none in the history", () => {
    expect(isArrowExpanded("a->b", "all", null)).toBe(true);
    expect(isArrowExpanded("a->b", "single", null)).toBe(false);
    expect(isArrowExpanded("a->b", "single", "a->b")).toBe(true);
    expect(isArrowExpanded("a->c", "single", "a->b")).toBe(false);
    expect(isArrowExpanded("a->b", "readOnly", "a->b")).toBe(false);
  });

  it("shows the units, with ↩ for a retreat", () => {
    expect(compactArrowLabel("attack", 5)).toBe("5");
    expect(compactArrowLabel("reinforce", 12)).toBe("12");
    expect(compactArrowLabel("retreat", 3)).toBe("↩3");
  });

  it("keeps the expanded arrow while its route has an order and folds it when the order is gone", () => {
    const arrows = [{ key: "a->b" }, { key: "retreat:c->a" }];
    expect(keepExpandedArrow("a->b", arrows)).toBe("a->b");
    expect(keepExpandedArrow("a->c", arrows)).toBeNull();
    expect(keepExpandedArrow(null, arrows)).toBeNull();
  });
});
