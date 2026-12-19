import type { PlayCardOrder } from "../types.js";
import { describe, it, expect } from "vitest";
import { botOrders, botCardOrders, bidPremium, tradeRowBuys } from "./greedy-bot.js";
import { resolveTurn } from "../engine/index.js";
import { validateOrders } from "../engine/orders.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState, HILL_PLANET_ID } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { createRng } from "../utils/prng.js";
import { cardDef } from "../engine/cards.js";
import type { BuyCardOrder, Order } from "../types.js";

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

  it("Deep Space: plays Assault on the fleet of its biggest attack, never on a planet (DDR-012 §7)", () => {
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

  it("buys the most expensive affordable offer, keeps a card without a target, uses an alternative", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 3 } as GameConfig;
    const state = createInitialState(config);
    state.cards!["player-1"] = {
      draw: [],
      hand: ["strike", "trade", "courier"],
      discard: [],
      bank: 2,
      offers: ["courier", "shipyard", "megaForge"],
      market: [],
      extraDraw: 0,
    };
    const orders = botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, []);
    // No attack this round: the Strike has no target and stays in the hand
    const plays = orders.filter((o): o is PlayCardOrder => o.type === "PLAY_CARD");
    expect(plays.map((o) => o.cardId).sort()).toEqual(["courier", "trade"]);
    // 2 + 2 + 3 = 7 credits, + 1 from the Courier's Ally with the Trade (DDR-010 §5) = 8:
    // Produce first while few planets is Mega Forge (6); the 2 left buy nothing
    const buys = orders.filter((o) => o.type === "BUY_CARD").map((o) => (o as { cardId: string }).cardId);
    expect(buys).toEqual(["megaForge"]);
    expect(validateOrders(state, "player-1", orders, config).rejectedOrders).toEqual([]);

    // Recon Drone: nothing to Reveal next door, so it hides the bot's Move with its Stealth alternative
    const view = getPlayerView(state, "player-1", config);
    for (const p of Object.values(view.planets)) if (p.forces === null) p.forces = 1;
    view.cards!.hand = ["reconDrone"];
    const own = Object.values(view.planets).find((p) => p.ownerId === "player-1")!;
    const to = view.routes.find((r) => r.from === own.id)!.to;
    const withMove = botCardOrders(view, "player-1", config, [], [{ from: own.id, to, forces: 3 }]);
    const drone = withMove.find((o): o is PlayCardOrder => o.type === "PLAY_CARD")!;
    expect(drone).toMatchObject({ cardId: "reconDrone", mode: "secondary", targets: { stealth: `${own.id}>${to}` } });
  });
  it("plays Blockade only on its biggest attack of 3+ units (DDR-011)", () => {
    const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 3 } as GameConfig;
    const state = createInitialState(config);
    state.cards!["player-1"] = { draw: [], hand: ["blockade"], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 };
    const view = getPlayerView(state, "player-1", config);
    const play = (targets: Array<{ id: string; forces: number }>) =>
      botCardOrders(view, "player-1", config, targets).find((o): o is PlayCardOrder => o.type === "PLAY_CARD");
    expect(play([{ id: "x", forces: 2 }])).toBeUndefined();
    expect(play([{ id: "x", forces: 3 }, { id: "y", forces: 5 }])?.targets).toEqual({ blockade: "y" });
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

  describe("trade row (DDR-010 §7, §9)", () => {
    const trade = (seed = 3) => ({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], marketMode: "tradeRow", seed }) as GameConfig;

    it("bids at least the cost, a premium on its favourites, within its Credits; consumables at their price", () => {
      const config = trade();
      const state = createInitialState(config);
      state.tradeRow = { row: ["courier", "dreadnought", "raider", "megaForge", "foundry"], deck: [] };
      state.cards!["player-1"] = { draw: [], hand: [], discard: [], bank: 40, offers: [], market: [], extraDraw: 0 };
      const orders = botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, []);
      const buys = orders.filter((o): o is BuyCardOrder => o.type === "BUY_CARD");
      const bids = buys.filter((b) => b.slot !== undefined);
      expect(bids.length).toBeGreaterThan(0);
      for (const b of bids) {
        expect(state.tradeRow!.row[b.slot!]).toBe(b.cardId);
        expect(b.bid!).toBeGreaterThanOrEqual(cardDef(b.cardId)!.cost);
      }
      // Two favourites get a 1–2 premium, the rest bid their cost
      expect(bids.filter((b) => b.bid! > cardDef(b.cardId)!.cost)).toHaveLength(2);
      expect(new Set(bids.map((b) => b.slot)).size).toBe(bids.length);
      expect(validateOrders(state, "player-1", orders, config).rejectedOrders).toEqual([]);
      // Same input, same bids
      expect(botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, [])).toEqual(orders);
    });

    it("never bids more than it has", () => {
      const config = trade();
      const state = createInitialState(config);
      state.tradeRow = { row: ["dreadnought", "megaForge"], deck: [] };
      for (const bank of [0, 3, 6, 7, 9, 11, 14]) {
        state.cards!["player-1"] = { draw: [], hand: [], discard: [], bank, offers: [], market: [], extraDraw: 0 };
        const orders = botCardOrders(getPlayerView(state, "player-1", config), "player-1", config, []);
        const spent = orders.reduce((n, o) => n + (o.type === "BUY_CARD" ? (o.bid ?? cardDef(o.cardId)!.cost) : 0), 0);
        expect(spent, `bank ${bank}`).toBeLessThanOrEqual(bank);
        expect(validateOrders(state, "player-1", orders, config).rejectedOrders, `bank ${bank}`).toEqual([]);
      }
    });

    it("has a seeded premium of 1 or 2 per bot, round and slot, and buys nothing without a row", () => {
      const seen = new Set<number>();
      for (let slot = 0; slot < 20; slot++) seen.add(bidPremium("player-1", 4, slot));
      expect([...seen].sort()).toEqual([1, 2]);
      expect(bidPremium("player-2", 4, 1)).toBe(bidPremium("player-2", 4, 1));
      const view = getPlayerView(createInitialState({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"] } as GameConfig), "player-1", DEFAULT_CONFIG);
      expect(tradeRowBuys(view, "player-1", 50, () => 0)).toEqual([]);
    });

    it("every bot order passes the server validation for 20 rounds", () => {
      const config = trade(7);
      let state = createInitialState(config);
      const rng = createRng(1);
      let bids = 0;
      for (let r = 0; r < 20 && !state.isGameOver; r++) {
        const orders: Record<string, Order[]> = {};
        for (const p of Object.values(state.players)) {
          if (!p.isAlive) continue;
          const o = botOrders(getPlayerView(state, p.id, config), p.id, config, rng);
          expect(validateOrders(state, p.id, o, config).rejectedOrders, `round ${state.round}`).toEqual([]);
          bids += o.filter((x) => x.type === "BUY_CARD" && x.slot !== undefined).length;
          orders[p.id] = o;
        }
        state = resolveTurn(state, orders, config).nextState;
      }
      expect(bids).toBeGreaterThan(5);
    });
  });
});
