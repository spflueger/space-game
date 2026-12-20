import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, MODE_PRESETS, validateConfig, type GameConfig, type SectorBonusId } from "../config.js";
import { createInitialState } from "../map/index.js";
import { resolveTurn } from "./index.js";
import { getPlayerView } from "./view.js";
import { filterEventsForPlayer } from "./log.js";
import { activeSectorBonusPool, neighbourSectorPlanets, sectorHolders } from "./sectorBonus.js";
import { botOrders, sectorBonusPriority } from "../bot/greedy-bot.js";
import { createRng } from "../utils/prng.js";
import type { GameState, Order, SubSector } from "../types.js";

const SECTORS: GameConfig = { ...DEFAULT_CONFIG, ...MODE_PRESETS.Sectors, seed: 7, planetCount: 16 } as GameConfig;
const DECK_SECTORS: GameConfig = { ...SECTORS, cardMode: "commandDeck" };

const clone = (s: GameState): GameState => structuredClone(s);

/** Gives player-1 every planet of its home sub-sector (5 forces each) with `bonus` on it. */
function holdHome(config: GameConfig, bonus: SectorBonusId): { state: GameState; ss: SubSector } {
  const state = createInitialState(config);
  const ss = state.subSectors!.find((s) => s.planetIds.includes("p-0-0"))!;
  for (const id of ss.planetIds) state.planets[id] = { ...state.planets[id]!, ownerId: "player-1", forces: 5 };
  state.sectorBonus!.current[ss.id] = bonus;
  return { state, ss };
}

/** Resolves rounds with no orders. */
function run(state: GameState, config: GameConfig, rounds: number, orders: Record<string, Order[]> = {}) {
  let s = state;
  const events = [];
  for (let i = 0; i < rounds; i++) {
    const r = resolveTurn(s, orders, config);
    s = r.nextState;
    events.push(...r.events);
  }
  return { state: s, events };
}

describe("sector bonus settings (DDR-006 §7–§9)", () => {
  it("is on only in Sectors and Deep Space, never rotates by default, and validates the pool, rotation and interval", () => {
    expect(DEFAULT_CONFIG.sectorBonus).toBe(false);
    for (const [name, p] of Object.entries(MODE_PRESETS)) expect(p.sectorBonus ?? false).toBe(name === "Sectors" || name === "Deep Space");
    // Owner 2026-12-20: the bonuses stay where they are unless the host picks a rotation
    expect(DEFAULT_CONFIG.sectorBonusRotation).toBe("constant");
    expect(validateConfig(SECTORS)).toEqual([]);
    const bad = (c: Partial<GameConfig>) => validateConfig({ ...SECTORS, ...c } as GameConfig).map((e) => e.field);
    expect(bad({ sectorBonusPool: [] })).toContain("sectorBonusPool");
    expect(bad({ sectorBonusPool: ["defence", "defence"] })).toContain("sectorBonusPool");
    expect(bad({ sectorBonusPool: ["laser" as SectorBonusId] })).toContain("sectorBonusPool");
    expect(bad({ sectorBonusPool: ["credit", "card"] })).toContain("sectorBonusPool");
    expect(bad({ sectorBonusPool: ["credit", "card"], cardMode: "commandDeck" })).toEqual([]);
    expect(bad({ sectorBonusRotation: "often" as never })).toContain("sectorBonusRotation");
    expect(bad({ sectorBonusEveryRounds: 4 })).toContain("sectorBonusEveryRounds");
    expect(bad({ sectorBonusEveryRounds: 0 })).toContain("sectorBonusEveryRounds");
  });

  it("leaves Credit and card out of the pool without the Command Deck", () => {
    expect(activeSectorBonusPool(SECTORS)).toEqual(["defence", "production", "scan"]);
    expect(activeSectorBonusPool(DECK_SECTORS)).toEqual(["credit", "card", "defence", "production", "scan"]);
  });
});

describe("sector bonus assignment (DDR-006 §8)", () => {
  it("gives every sub-sector, the Core too, one bonus of the pool, evenly and seeded", () => {
    for (const config of [SECTORS, DECK_SECTORS, { ...DECK_SECTORS, ...MODE_PRESETS["King of the Hill"], sectorBonus: true }]) {
      const st = createInitialState(config as GameConfig);
      const pool = activeSectorBonusPool(config);
      const ids = st.subSectors!.map((s) => s.id);
      expect(Object.keys(st.sectorBonus!.current).sort()).toEqual([...ids].sort());
      const counts = pool.map((b) => Object.values(st.sectorBonus!.current).filter((x) => x === b).length);
      for (const b of Object.values(st.sectorBonus!.current)) expect(pool).toContain(b);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      expect(createInitialState(config as GameConfig).sectorBonus).toEqual(st.sectorBonus);
    }
    const st = createInitialState({ ...SECTORS, ...MODE_PRESETS["King of the Hill"], sectorBonus: true } as GameConfig);
    expect(st.sectorBonus!.current.core).toBeDefined();
  });

  it("has no bonuses while the setting is off", () => {
    expect(createInitialState(DEFAULT_CONFIG).sectorBonus).toBeUndefined();
    expect(getPlayerView(createInitialState(DEFAULT_CONFIG), "player-1", DEFAULT_CONFIG).sectorBonus).toBeUndefined();
  });

  it("with one bonus in the pool gives it to every sub-sector, public from the start, never changing", () => {
    const config = { ...SECTORS, sectorBonusPool: ["scan"], sectorBonusRotation: "surprise" } as GameConfig;
    const st = createInitialState(config);
    expect(new Set(Object.values(st.sectorBonus!.current))).toEqual(new Set(["scan"]));
    expect(st.sectorBonus!.next).toBeUndefined();
    const view = getPlayerView(st, "player-2", config).sectorBonus!;
    expect(Object.keys(view.current)).toHaveLength(st.subSectors!.length);
    expect(run(st, config, 5).state.sectorBonus!.current).toEqual(st.sectorBonus!.current);
  });
});

describe("sector bonus rotation (DDR-006 §9)", () => {
  it("constant keeps the start assignment", () => {
    const config = { ...SECTORS, sectorBonusRotation: "constant" } as GameConfig;
    const st = createInitialState(config);
    expect(st.sectorBonus!.next).toBeUndefined();
    expect(st.sectorBonus!.nextChangeRound).toBeUndefined();
    const { state, events } = run(st, config, 6);
    expect(state.sectorBonus!.current).toEqual(st.sectorBonus!.current);
    expect(events.some((e) => e.type === "SECTOR_BONUSES_CHANGED")).toBe(false);
  });

  for (const every of [1, 2, 3]) {
    it(`reshuffles the same bonuses every ${every} round(s), announced one round ahead`, () => {
      const config = { ...DECK_SECTORS, sectorBonusRotation: "announce", sectorBonusEveryRounds: every } as GameConfig;
      let s = createInitialState(config);
      const sorted = (r: Record<string, string>) => Object.values(r).sort();
      const multiset = sorted(s.sectorBonus!.current);
      for (let round = 1; round <= 7; round++) {
        expect(s.round).toBe(round);
        const view = getPlayerView(s, "player-1", config).sectorBonus!;
        const changesNext = (round + 1 - 1) % every === 0;
        expect(view.nextChangeRound).toBe(1 + every * Math.ceil(round / every));
        if (changesNext) expect(view.next).toEqual(s.sectorBonus!.next);
        else expect(view.next).toBeUndefined();
        const before = s.sectorBonus!;
        const r = resolveTurn(s, {}, config);
        s = r.nextState;
        if (changesNext) {
          expect(s.sectorBonus!.current).toEqual(before.next);
          expect(r.events.some((e) => e.type === "SECTOR_BONUSES_CHANGED")).toBe(true);
        } else {
          expect(s.sectorBonus!.current).toEqual(before.current);
        }
        expect(sorted(s.sectorBonus!.current)).toEqual(multiset);
      }
    });
  }

  it("surprise never shows the next assignment in a player view or the player log", () => {
    const config = { ...DECK_SECTORS, sectorBonusRotation: "surprise", sectorBonusEveryRounds: 1 } as GameConfig;
    let s = createInitialState(config);
    let changed = 0;
    for (let round = 1; round <= 8; round++) {
      for (const pId of Object.keys(s.players)) {
        const view = getPlayerView(s, pId, config);
        expect(view.sectorBonus!.next).toBeUndefined();
        expect(JSON.stringify(view)).not.toContain('"next"');
      }
      const r = resolveTurn(s, {}, config);
      if (JSON.stringify(r.nextState.sectorBonus!.current) !== JSON.stringify(s.sectorBonus!.current)) changed++;
      for (const pId of Object.keys(s.players)) {
        for (const e of filterEventsForPlayer(r.events, pId)) expect(JSON.stringify(e.data ?? {})).not.toContain("next");
      }
      s = r.nextState;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it("is deterministic for a seed and differs between seeds", () => {
    const config = { ...DECK_SECTORS, sectorBonusEveryRounds: 1 } as GameConfig;
    const a = run(createInitialState(config), config, 6).state.sectorBonus;
    const b = run(createInitialState(config), config, 6).state.sectorBonus;
    expect(a).toEqual(b);
    const other = { ...config, seed: 99 };
    const c = run(createInitialState(other), other, 6).state.sectorBonus;
    expect(JSON.stringify(c)).not.toEqual(JSON.stringify(a));
  });
});

describe("holding a sub-sector (DDR-006 §7, §10)", () => {
  it("needs every planet, none contested, and is logged publicly when gained and lost", () => {
    const { state, ss } = holdHome(SECTORS, "scan");
    expect(sectorHolders([ss], state.planets, {})).toEqual({ [ss.id]: "player-1" });
    expect(sectorHolders([ss], state.planets, { [ss.planetIds[1]!]: { landed: { "player-2": 1 }, rotation: ["player-2"], nextStart: 0 } })).toEqual({});
    const partial = clone(state);
    partial.planets[ss.planetIds[1]!]!.ownerId = null;
    expect(sectorHolders([ss], partial.planets, {})).toEqual({});

    const r1 = resolveTurn(state, {}, SECTORS);
    expect(r1.nextState.sectorBonus!.holders[ss.id]).toBe("player-1");
    const gained = r1.events.find((e) => e.type === "SECTOR_GAINED")!;
    expect(gained.data).toMatchObject({ subSectorId: ss.id, ownerId: "player-1" });
    // Public: the other player sees it, and who holds it is in every view
    expect(filterEventsForPlayer(r1.events, "player-2").some((e) => e.type === "SECTOR_GAINED")).toBe(true);
    expect(getPlayerView(r1.nextState, "player-2", SECTORS).sectorBonus!.holders[ss.id]).toBe("player-1");

    const lost = clone(r1.nextState);
    lost.planets[ss.planetIds[1]!]!.ownerId = "player-2";
    const r2 = resolveTurn(lost, {}, SECTORS);
    expect(r2.nextState.sectorBonus!.holders[ss.id]).toBeUndefined();
    const lostEvent = filterEventsForPlayer(r2.events, "player-2").find((e) => e.type === "SECTOR_LOST");
    expect(lostEvent?.data).toEqual({ subSectorId: ss.id, previousOwnerId: "player-1" });
  });
});

describe("the sector bonuses (DDR-006 §8)", () => {
  it("production: +1 on every planet of the sub-sector in the round after it was taken", () => {
    const withBonus = holdHome(SECTORS, "production");
    const without = holdHome(SECTORS, "scan");
    // Round 1 decides the holder; the bonus works in round 2
    const one = run(withBonus.state, SECTORS, 1).state;
    const oneWithout = run(without.state, SECTORS, 1).state;
    for (const id of withBonus.ss.planetIds) expect(one.planets[id]!.forces).toBe(oneWithout.planets[id]!.forces);
    const two = resolveTurn(one, {}, SECTORS);
    const twoWithout = resolveTurn(oneWithout, {}, SECTORS).nextState;
    for (const id of withBonus.ss.planetIds) expect(two.nextState.planets[id]!.forces).toBe(twoWithout.planets[id]!.forces + 1);
    expect(two.events.some((e) => e.type === "GENERATE_APPLIED" && e.data?.sector === withBonus.ss.name)).toBe(true);
  });

  it("defence: each attacker loses 1 unit before the first exchange, seen by both sides only", () => {
    const { state, ss } = holdHome(SECTORS, "defence");
    const held = run(state, SECTORS, 1).state;
    // player-2 attacks a planet of the sub-sector from a planet next to it
    const route = held.routes.find((r) => ss.planetIds.includes(r.to) && !ss.planetIds.includes(r.from))!;
    held.planets[route.from] = { ...held.planets[route.from]!, ownerId: "player-2", forces: 20 };
    const orders = { "player-2": [{ type: "SEND_FORCES", playerId: "player-2", planetId: route.from, toPlanetId: route.to, forces: 10 } as Order] };
    const r = resolveTurn(held, orders, SECTORS);
    const ev = r.events.find((e) => e.type === "SECTOR_DEFENCE")!;
    expect(ev.data).toMatchObject({ attackerId: "player-2", destroyed: 1 });
    expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "SECTOR_DEFENCE")).toBe(true);
    expect(filterEventsForPlayer(r.events, "player-1").some((e) => e.type === "SECTOR_DEFENCE")).toBe(true);
    // A lone attacking unit is destroyed before it lands: no siege, the planet stays player-1's
    const lone = { "player-2": [{ ...orders["player-2"][0]!, forces: 1 } as Order] };
    const r2 = resolveTurn(held, lone, SECTORS);
    expect(r2.nextState.planets[route.to]!.ownerId).toBe("player-1");
    expect(r2.nextState.sieges?.[route.to]).toBeUndefined();
    // Classic rules (no sieges) too
    const classic = { ...SECTORS, exchangesPerRound: 0 } as GameConfig;
    const r3 = resolveTurn(held, lone, classic);
    expect(r3.events.some((e) => e.type === "SECTOR_DEFENCE")).toBe(true);
    expect(r3.nextState.planets[route.to]!.ownerId).toBe("player-1");
  });

  it("credit: +1 in the bank for the next round (Command Deck)", () => {
    const a = run(holdHome(DECK_SECTORS, "credit").state, DECK_SECTORS, 1).state;
    const b = run(holdHome(DECK_SECTORS, "scan").state, DECK_SECTORS, 1).state;
    expect(a.cards!["player-1"]!.bank).toBe(b.cards!["player-1"]!.bank + 1);
  });

  it("credit: the +1 survives creditsExpire, it is for the next round (DDR-010 §10)", () => {
    const expire = { ...DECK_SECTORS, creditsExpire: true } as GameConfig;
    const a = run(holdHome(expire, "credit").state, expire, 1).state;
    const b = run(holdHome(expire, "scan").state, expire, 1).state;
    expect(a.cards!["player-1"]!.bank).toBe(1);
    expect(b.cards!["player-1"]!.bank).toBe(0);
  });

  it("card: +1 card at the next refill (Command Deck)", () => {
    const a = run(holdHome(DECK_SECTORS, "card").state, DECK_SECTORS, 1).state;
    const b = run(holdHome(DECK_SECTORS, "scan").state, DECK_SECTORS, 1).state;
    expect(a.cards!["player-1"]!.hand.length).toBe(b.cards!["player-1"]!.hand.length + 1);
  });

  it("scan: the neighbouring sub-sectors are scanned for the next round", () => {
    const { state, ss } = holdHome(SECTORS, "scan");
    const next = run(state, SECTORS, 1).state;
    const neighbours = neighbourSectorPlanets(ss, state.subSectors!, state.routes);
    expect(neighbours.length).toBeGreaterThan(0);
    const view = getPlayerView(next, "player-1", SECTORS);
    for (const id of neighbours) expect(view.planets[id]!.forces).toBe(next.planets[id]!.forces);
    // Without the bonus they stay hidden (unless next to the player's own planets by chance of intel: none here)
    const plain = run(holdHome(SECTORS, "defence").state, SECTORS, 1).state;
    const plainView = getPlayerView(plain, "player-1", SECTORS);
    expect(neighbours.some((id) => plainView.planets[id]!.forces === null)).toBe(true);
  });
});

describe("sector bonus tiers (DDR-014 §5)", () => {
  /** holdHome with a tier on the held sector */
  const tiered = (config: GameConfig, bonus: SectorBonusId, tier: 1 | 2 | 3) => {
    const h = holdHome(config, bonus);
    h.state.subSectors!.find((s) => s.id === h.ss.id)!.tier = tier;
    return h;
  };

  it("multiplies production, Credit and cards by the tier", () => {
    const one = run(tiered(SECTORS, "production", 2).state, SECTORS, 1).state;
    const oneBase = run(holdHome(SECTORS, "production").state, SECTORS, 1).state;
    const ss = holdHome(SECTORS, "production").ss;
    const two = resolveTurn(one, {}, SECTORS).nextState;
    const twoBase = resolveTurn(oneBase, {}, SECTORS).nextState;
    for (const id of ss.planetIds) expect(two.planets[id]!.forces).toBe(twoBase.planets[id]!.forces + 1);

    const credit = run(tiered(DECK_SECTORS, "credit", 3).state, DECK_SECTORS, 1).state;
    const noBonus = run(holdHome(DECK_SECTORS, "scan").state, DECK_SECTORS, 1).state;
    expect(credit.cards!["player-1"]!.bank).toBe(noBonus.cards!["player-1"]!.bank + 3);

    const cards = run(tiered(DECK_SECTORS, "card", 2).state, DECK_SECTORS, 1).state;
    expect(cards.cards!["player-1"]!.hand.length).toBe(noBonus.cards!["player-1"]!.hand.length + 2);
  });

  it("defence of tier 2 destroys 2 units of each attacker", () => {
    const { state, ss } = tiered(SECTORS, "defence", 2);
    const held = run(state, SECTORS, 1).state;
    const route = held.routes.find((r) => ss.planetIds.includes(r.to) && !ss.planetIds.includes(r.from))!;
    held.planets[route.from] = { ...held.planets[route.from]!, ownerId: "player-2", forces: 20 };
    const orders = { "player-2": [{ type: "SEND_FORCES", playerId: "player-2", planetId: route.from, toPlanetId: route.to, forces: 10 } as Order] };
    const ev = resolveTurn(held, orders, SECTORS).events.find((e) => e.type === "SECTOR_DEFENCE")!;
    expect(ev.data).toMatchObject({ attackerId: "player-2", destroyed: 2 });
  });
});

describe("bots and sector bonuses", () => {
  it("prefer the last missing planet of a sub-sector with a bonus", () => {
    const { state, ss } = holdHome(SECTORS, "production");
    const missing = ss.planetIds[ss.planetIds.length - 1]!;
    state.planets[missing] = { ...state.planets[missing]!, ownerId: null, forces: 1 };
    const view = getPlayerView(state, "player-1", SECTORS);
    expect(sectorBonusPriority(view, "player-1")[missing]).toBe(80);
    // Still plays valid games with the setting on
    let s = createInitialState(DECK_SECTORS);
    const rng = createRng(3);
    for (let i = 0; i < 10 && !s.isGameOver; i++) {
      const orders: Record<string, Order[]> = {};
      for (const pId of Object.keys(s.players)) orders[pId] = botOrders(getPlayerView(s, pId, DECK_SECTORS), pId, DECK_SECTORS, rng);
      const r = resolveTurn(s, orders, DECK_SECTORS);
      expect(r.events.filter((e) => e.type === "ORDER_REJECTED")).toEqual([]);
      s = r.nextState;
    }
  });
});
