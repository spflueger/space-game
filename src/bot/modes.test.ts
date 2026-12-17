import { describe, it, expect } from "vitest";
import { botOrders, botCardOrders } from "./greedy-bot.js";
import { resolveTurn } from "../engine/index.js";
import { validateOrders } from "../engine/orders.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState, HILL_PLANET_ID } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import type { Order } from "../types.js";

describe("bots in the game modes (DDR-004 §8, DDR-005)", () => {
  for (const [name, preset] of Object.entries(MODE_PRESETS)) {
    it(`${name}: every bot order passes the server validation for 20 rounds`, () => {
      const config = { ...DEFAULT_CONFIG, ...preset, seed: 7, planetCount: 12 } as GameConfig;
      let state = createInitialState(config);
      const rng = createRng(1);
      let cardPlays = 0;
      for (let r = 0; r < 20 && !state.isGameOver; r++) {
        const orders: Record<string, Order[]> = {};
        for (const p of Object.values(state.players)) {
          if (!p.isAlive) continue;
          const o = botOrders(getPlayerView(state, p.id, config), p.id, config, rng);
          const v = validateOrders(state, p.id, o, config);
          expect(v.rejectedOrders, `${name} round ${state.round}`).toEqual([]);
          if (config.cardMode === "commandDeck") {
            expect(o.some((x) => x.type === "GENERATE")).toBe(false);
            cardPlays += o.filter((x) => x.type === "PLAY_CARD").length;
          }
          orders[p.id] = o;
        }
        state = resolveTurn(state, orders, config).nextState;
      }
      if (config.cardMode === "commandDeck") expect(cardPlays).toBeGreaterThan(20);
    });
  }

  it("Deep Space: plays Assault on the fleet of its biggest attack, never on a planet (DDR-010 §7)", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 7, planetCount: 12 } as GameConfig;
    let state = createInitialState(config);
    const rng = createRng(1);
    let fleetPlays = 0;
    for (let r = 0; r < 25 && !state.isGameOver; r++) {
      const orders: Record<string, Order[]> = {};
      for (const p of Object.values(state.players)) {
        if (!p.isAlive) continue;
        const o = botOrders(getPlayerView(state, p.id, config), p.id, config, rng);
        for (const x of o) {
          if (x.type !== "PLAY_CARD" || !x.targets?.assault) continue;
          // A tagged send of this round, or a stranded fleet that flies to attack this round
          expect(x.targets.assault).toMatch(/^(send:b\d+|fleet:.+)$/);
          if (x.targets.assault.startsWith("send:")) {
            const tag = x.targets.assault.slice("send:".length);
            expect(o.some((y) => y.type === "SEND_FORCES" && y.tag === tag)).toBe(true);
          } else {
            const id = x.targets.assault.slice("fleet:".length);
            expect(o.some((y) => y.type === "FLY" && y.fleetId === id && y.toPlanetId !== "")).toBe(true);
          }
          fleetPlays++;
        }
        orders[p.id] = o;
      }
      state = resolveTurn(state, orders, config).nextState;
    }
    expect(fleetPlays).toBeGreaterThan(0);
  });

  it("Deep Space: an Assault card waits in the hand without a tagged attack", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 3 } as GameConfig;
    const state = createInitialState(config);
    state.cards!["player-1"] = { draw: [], hand: ["strike"], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 };
    const view = getPlayerView(state, "player-1", config);
    const none = botCardOrders(view, "player-1", config, [{ id: "p-x", forces: 5 }]);
    expect(none.filter((o) => o.type === "PLAY_CARD")).toEqual([]);
    const some = botCardOrders(view, "player-1", config, [
      { id: "p-x", forces: 3, tag: "b1" },
      { id: "p-y", forces: 6, tag: "b2" },
    ]);
    expect(some.find((o) => o.type === "PLAY_CARD")).toMatchObject({ cardId: "strike", targets: { assault: "send:b2" } });
  });

  it("goes for the Hill when it is next door", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["King of the Hill"], seed: 3, hillStartForces: 2 } as GameConfig;
    const state = createInitialState(config);
    const neighbour = state.routes.find((r) => r.from === HILL_PLANET_ID && r.to.startsWith("p-0-"))!.to;
    state.planets[neighbour]!.ownerId = "player-1";
    state.planets[neighbour]!.forces = 20;
    const orders = botOrders(getPlayerView(state, "player-1", config), "player-1", config, createRng(1));
    expect(orders.some((o) => o.type === "SEND_FORCES" && o.toPlanetId === HILL_PLANET_ID)).toBe(true);
  });

  it("buys the most expensive affordable offer and keeps cards it cannot use", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 3 } as GameConfig;
    const state = createInitialState(config);
    state.cards!["player-1"] = {
      draw: [],
      hand: ["strike", "trade", "courier"],
      discard: [],
      bank: 2,
      offers: ["courier", "bombardFrigate", "megaForge"],
      market: [],
      extraDraw: 0,
    };
    const orders = botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, []);
    // No attack this round: the Strike stays in the hand
    expect(orders.filter((o) => o.type === "PLAY_CARD").map((o) => (o as { cardId: string }).cardId).sort()).toEqual(["courier", "trade"]);
    // 2 + 1 + 2 = 5 credits; plain Trade and Courier have no combo (DDR-009 §2): Mega Forge (6)
    // is too dear, so the dearest affordable offer, Bombard Frigate (4); the 1 left buys nothing
    const buys = orders.filter((o) => o.type === "BUY_CARD").map((o) => (o as { cardId: string }).cardId);
    expect(buys).toEqual(["bombardFrigate"]);
    expect(validateOrders(state, "player-1", orders, config).rejectedOrders).toEqual([]);
  });

  it("puts an equip card on its most threatened border planet (DDR-007 §6)", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 3 } as GameConfig;
    const state = createInitialState(config);
    state.cards!["player-1"] = { draw: [], hand: ["laserTower"], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 };
    // A strong enemy next to one own border planet, seen by a live scan
    const own = Object.values(state.planets).filter((p) => p.ownerId === "player-1").map((p) => p.id);
    const route = state.routes.find((r) => own.includes(r.from) && !own.includes(r.to))!;
    const enemy = state.planets[route.to]!;
    enemy.ownerId = "player-2";
    enemy.forces = 50;
    state.scanIntel["player-1"] = {
      round: state.round,
      planetForces: {},
      planets: { [enemy.id]: { round: state.round, forces: 50, ownerId: "player-2", source: "scan" } },
    };
    const orders = botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, []);
    const play = orders.find((o) => o.type === "PLAY_CARD") as { targets: Record<string, string> } | undefined;
    expect(play?.targets.equip).toBe(route.from);
    expect(validateOrders(state, "player-1", orders, config).rejectedOrders).toEqual([]);
  });
});
