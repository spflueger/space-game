import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resolveTurn } from "./index.js";
import { CARDS, type EquipSpec } from "./cards.js";
import { equipText } from "./equip.js";
import { filterEventsForPlayer } from "./log.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import type { GameState, Order } from "../types.js";

/**
 * Destruction type `attacked` (DDR-010 §4). No card of the table has it before T134 (Shipyard), so
 * this file turns the Laser Tower into one for its tests (test files run isolated) and restores it.
 */
const spec = CARDS.laserTower!.equip as { -readonly [K in keyof EquipSpec]: EquipSpec[K] };
const original = { ...spec };
beforeEach(() => {
  spec.destroy = "attacked";
  delete spec.lives;
});
afterEach(() => Object.assign(spec, original));

describe("equip destruction type attacked (DDR-010 §4)", () => {
  const config = {
    ...DEFAULT_CONFIG,
    cardMode: "commandDeck",
    combatModel: "duel",
    duelTieRule: "attacker",
    exchangesPerRound: 0,
    conquestProductionDelayRounds: 0,
    maxGeneratePerPlanet: 0,
    productionTiming: "afterBattles",
    autoGenerate: "off",
    crossingFleets: "pass",
    capitalProductionRadius: -1,
    sectorBonus: false,
  } as GameConfig;

  const state = (): GameState => ({
    round: 3,
    turn: 3,
    planets: {
      b: { id: "b", name: "B", ownerId: "player-1", forces: 1, productionRate: 1 },
      c: { id: "c", name: "C", ownerId: "player-2", forces: 20, productionRate: 1 },
    },
    routes: [
      { from: "b", to: "c", distance: 1 },
      { from: "c", to: "b", distance: 1 },
    ],
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    equipment: { b: { cardId: "laserTower", ownerId: "player-1", lives: 0, roundsLeft: 3 } },
    cards: {
      "player-1": { draw: Array<string>(10).fill("supply"), hand: [], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 },
      "player-2": { draw: Array<string>(10).fill("supply"), hand: [], discard: [], bank: 0, offers: [], market: [], extraDraw: 0 },
    },
  });
  const attack = (forces: number): Order => ({ type: "SEND_FORCES", playerId: "player-2", planetId: "c", toPlanetId: "b", forces });
  const owned = (s: GameState) => {
    const pc = s.cards!["player-1"]!;
    return [...pc.hand, ...pc.draw, ...pc.discard].filter((c) => c === "laserTower").length;
  };

  it("has its text", () => {
    expect(equipText("laserTower")).toBe("Equip: Defender's edge · destroyed when attacked · 4 rounds");
  });

  it("is destroyed for good at the first battle, before it acts there (no defender's edge)", () => {
    // Duel 1 vs 1, ties to the attacker: the edge would turn them into defender wins
    let lostSome = false;
    for (let seed = 1; seed <= 30; seed++) {
      const r = resolveTurn(state(), { "player-2": [attack(1)] }, { ...config, seed });
      expect(r.nextState.equipment).toBeUndefined();
      expect(owned(r.nextState)).toBe(0);
      const destroyed = r.events.find((e) => e.type === "EQUIP_DESTROYED")!;
      expect(destroyed.data).toMatchObject({ cardId: "laserTower", absorbed: 0, reason: "attacked" });
      expect(destroyed.description).toContain("destroyed by the attack");
      expect(filterEventsForPlayer(r.events, "player-2").some((e) => e.type === "EQUIP_DESTROYED")).toBe(true);
      if (r.nextState.planets.b!.ownerId === "player-2") lostSome = true;
    }
    expect(lostSome).toBe(true);
  });

  it("stays and acts without a battle, then runs out to the discard pile", () => {
    let s = state();
    for (let i = 0; i < 2; i++) s = resolveTurn(s, {}, config).nextState;
    expect(s.equipment?.b?.roundsLeft).toBe(1);
    const last = resolveTurn(s, {}, config);
    expect(last.nextState.equipment).toBeUndefined();
    expect(owned(last.nextState)).toBe(1);
    expect(last.events.find((e) => e.type === "EQUIP_REMOVED")!.data).toMatchObject({ reason: "rounds" });
  });

  it("is destroyed on a conquest too", () => {
    const s = state();
    s.planets.b!.forces = 0;
    const r = resolveTurn(s, { "player-2": [attack(10)] }, config);
    expect(r.nextState.planets.b!.ownerId).toBe("player-2");
    expect(r.nextState.equipment).toBeUndefined();
    expect(owned(r.nextState)).toBe(0);
  });
});
