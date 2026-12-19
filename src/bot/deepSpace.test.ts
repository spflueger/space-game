import { describe, it, expect } from "vitest";
import { botOrders } from "./greedy-bot.js";
import { resolveTurn } from "../engine/index.js";
import { spaceGeometry } from "../engine/deepSpace.js";
import { validateOrders } from "../engine/orders.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order, Planet } from "../types.js";

/** Bots under the Deep Space flight limit (DDR-012 §4.1, §6; lobby default: 1 round per order). */
const config = {
  ...DEFAULT_CONFIG,
  ...MODE_PRESETS["Deep Space"],
  cardMode: "off",
  autoGenerate: "off",
  maxFlightRounds: 1,
  supplyRounds: 2,
} as GameConfig;

const planet = (id: string, x: number, ownerId: string | null, forces: number): Planet => ({
  id,
  name: id.toUpperCase(),
  ownerId,
  forces,
  productionRate: 1,
  position: { x, y: 0.5 },
});

/** a and c own, b neutral 2.5 units from a, z far away; unit 0.1 (the a–c lane). */
function scene(): GameState {
  const planets = {
    a: planet("a", 0.1, "player-1", 20),
    b: planet("b", 0.35, null, 3),
    c: planet("c", 0.1, "player-1", 1),
    z: planet("z", 0.9, null, 1),
  };
  planets.c.position = { x: 0.1, y: 0.4 };
  const routes = [
    { from: "a", to: "c", distance: 1 },
    { from: "c", to: "a", distance: 1 },
  ];
  return {
    round: 1,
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
    discovered: { "player-1": ["a", "b", "c", "z"], "player-2": [] },
  };
}

describe("Deep Space bots with a flight limit (DDR-012 §4.1, §6)", () => {
  it("sends a step to the farthest point the limit allows towards a known target out of reach", () => {
    const s = scene();
    const orders = botOrders(getPlayerView(s, "player-1", config), "player-1", config, createRng(1));
    const hop = orders.find((o) => o.type === "SEND_FORCES");
    expect(hop).toMatchObject({ planetId: "a", toPlanetId: "" });
    const point = (hop as Extract<Order, { type: "SEND_FORCES" }>).toPoint!;
    // One unit (0.1) towards b, on the line a → b
    expect(point.x).toBeCloseTo(0.2, 4);
    expect(point.y).toBeCloseTo(0.5, 6);
    expect(validateOrders(s, "player-1", orders, config).rejectedOrders).toEqual([]);
    // z (8 units) is beyond the supplies: never a target
    expect(orders.every((o) => o.type !== "SEND_FORCES" || (o.toPoint?.x ?? 0) < 0.5)).toBe(true);
  });

  it("does not hop towards a target it cannot reach before the supplies run out", () => {
    const s = scene();
    const noSupplies = { ...config, supplyRounds: 0 } as GameConfig;
    const orders = botOrders(getPlayerView(s, "player-1", noSupplies), "player-1", noSupplies, createRng(1));
    expect(orders.some((o) => o.type === "SEND_FORCES")).toBe(false);
    // Nothing to attack: it surveys instead
    expect(orders.some((o) => o.type === "SURVEY")).toBe(true);
  });

  it("flies a stranded fleet on towards its target, straight in when it is in reach", () => {
    const s = scene();
    s.fleets = [
      {
        id: "f1",
        ownerId: "player-1",
        from: "",
        to: "",
        forces: 10,
        remainingDistance: 0,
        fromPos: { x: 0.1, y: 0.5 },
        toPos: { x: 0.2, y: 0.5 },
        stranded: true,
        supply: 1,
      },
    ];
    // b is 1.5 units away: 2 rounds, so a step first
    let orders = botOrders(getPlayerView(s, "player-1", config), "player-1", config, createRng(1));
    const fly = orders.find((o) => o.type === "FLY") as Extract<Order, { type: "FLY" }>;
    expect(fly).toMatchObject({ fleetId: "f1", toPlanetId: "" });
    expect(fly.toPoint!.x).toBeCloseTo(0.3, 4);
    expect(validateOrders(s, "player-1", orders, config).rejectedOrders).toEqual([]);
    // From 0.3 the planet is in reach: straight there
    s.fleets[0]!.toPos = { x: 0.3, y: 0.5 };
    orders = botOrders(getPlayerView(s, "player-1", config), "player-1", config, createRng(1));
    expect(orders.find((o) => o.type === "FLY")).toMatchObject({ fleetId: "f1", toPlanetId: "b" });
  });

  it("2 bots under the lobby defaults give orders every round and take planets", () => {
    const game = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 1, playerCount: 2 } as GameConfig;
    expect(game.maxFlightRounds).toBe(1);
    let state = createInitialState(game);
    const rng = createRng(1);
    let conquests = 0;
    const explored: Record<string, number> = {};
    for (let r = 1; r <= 15 && !state.isGameOver; r++) {
      const all: Record<string, Order[]> = {};
      for (const p of Object.values(state.players)) {
        if (!p.isAlive) continue;
        const o = botOrders(getPlayerView(state, p.id, game), p.id, game, rng);
        expect(validateOrders(state, p.id, o, game).rejectedOrders, `round ${r}`).toEqual([]);
        // Over the first rounds the bots explore: a survey, send, fly or scan in most rounds (cards
        // come first while actions last, DDR-010 §9, so a round of only card plays is fine)
        if (r <= 5 && o.some((x) => ["SURVEY", "SEND_FORCES", "FLY", "SCAN"].includes(x.type))) explored[p.id] = (explored[p.id] ?? 0) + 1;
        all[p.id] = o;
      }
      const result = resolveTurn(state, all, game);
      conquests += result.events.filter((e) => e.type === "PLANET_CONQUERED").length;
      state = result.nextState;
    }
    expect(conquests).toBeGreaterThan(0);
    for (const p of Object.keys(state.players)) expect(explored[p] ?? 0, p).toBeGreaterThanOrEqual(4);
  });
});
