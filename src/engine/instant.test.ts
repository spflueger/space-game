import { describe, it, expect } from "vitest";
import { instantPlay, withLockedPlays } from "./instant.js";
import { resolveTurn } from "./index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import { createInitialState } from "../map/index.js";
import type { GameState, Order, PlayCardOrder } from "../types.js";

const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 7 } as GameConfig;
const P1 = "player-1";

function game(hand: string[], draw: string[], discard: string[] = []): GameState {
  const s = createInitialState(config);
  s.cards![P1] = { ...s.cards![P1]!, hand, draw, discard, bank: 0, extraDraw: 0 };
  return s;
}
const play = (cardId: string, targets: Record<string, string> = {}): PlayCardOrder => ({
  type: "PLAY_CARD",
  playerId: P1,
  planetId: "",
  cardId,
  targets,
});

describe("instant draws (DDR-010 §3)", () => {
  it("draws from the top of the draw pile, locks the play and leaves the input state alone", () => {
    const s = game(["surveyDrone", "supply"], ["trade", "strike", "supply"]);
    const r = instantPlay(s, P1, play("surveyDrone"), config);
    if (!r.ok) throw new Error(r.error);
    expect(r.drawn).toEqual(["trade", "strike"]);
    const c = r.nextState.cards![P1]!;
    expect(c.hand).toEqual(["supply", "trade", "strike"]);
    expect(c.draw).toEqual(["supply"]);
    expect(c.locked).toEqual([{ ...play("surveyDrone"), locked: true }]);
    expect(s.cards![P1]!.hand).toEqual(["surveyDrone", "supply"]);
    expect(s.cards![P1]!.locked).toBeUndefined();
  });

  it("reshuffles the discard pile when the draw pile runs out, deterministically", () => {
    const s = game(["surveyDrone"], ["trade"], ["supply", "strike", "supply", "strike"]);
    const a = instantPlay(s, P1, play("surveyDrone"), config);
    const b = instantPlay(s, P1, play("surveyDrone"), config);
    if (!a.ok || !b.ok) throw new Error("refused");
    expect(a.drawn).toEqual(b.drawn);
    expect(a.drawn[0]).toBe("trade");
    expect(a.drawn).toHaveLength(2);
    const c = a.nextState.cards![P1]!;
    expect(c.discard).toEqual([]);
    expect([...c.hand, ...c.draw].sort()).toEqual(["strike", "strike", "supply", "supply", "trade"]);
  });

  it("refuses cards without Draw, cards not in the hand and plays beyond the budget", () => {
    const s = game(["supply", "surveyDrone", "surveyDrone", "surveyDrone", "surveyDrone"], Array(10).fill("trade"));
    expect(instantPlay(s, P1, play("supply"), config)).toEqual({ ok: false, error: "Supply has no Draw: queue it as an order" });
    expect(instantPlay(s, P1, play("logisticsHub"), config)).toEqual({ ok: false, error: "Card 'Logistics Hub' is not in the hand" });
    expect(instantPlay(s, P1, play("nope"), config)).toEqual({ ok: false, error: "Unknown card 'nope'" });
    // Survey Drones cost no action (owner 2026-12-19): three lock with any budget
    let state = s;
    for (let i = 0; i < 3; i++) {
      const r = instantPlay(state, P1, play("surveyDrone"), { ...config, baseActions: 0 });
      if (!r.ok) throw new Error(r.error);
      state = r.nextState;
    }
    expect(state.cards![P1]!.locked).toHaveLength(3);
    // The Logistics Hub's own +2 Actions pay for its action, even with no other action left
    state.cards![P1]!.hand.push("logisticsHub");
    const hub = instantPlay(state, P1, play("logisticsHub"), { ...config, baseActions: 0 });
    expect(hub.ok).toBe(true);
    // Each draw used its own stream: the locked count is part of the seed
    expect(state.cards![P1]!.hand.filter((id) => id === "trade")).toHaveLength(6);
  });

  it("only works in the Command Deck mode", () => {
    const s = game(["surveyDrone"], ["trade"]);
    expect(instantPlay(s, P1, play("surveyDrone"), { ...config, cardMode: "off" }).ok).toBe(false);
  });

  it("puts the locked plays first for validation and drops plays that claim to be locked", () => {
    const s = game(["surveyDrone"], ["trade", "trade"]);
    const r = instantPlay(s, P1, play("surveyDrone"), config);
    if (!r.ok) throw new Error(r.error);
    const fake = { ...play("trade"), locked: true } as Order;
    const scan: Order = { type: "SCAN", playerId: P1, planetId: "x" };
    expect(withLockedPlays(r.nextState, P1, [fake, scan])).toEqual([{ ...play("surveyDrone"), locked: true }, scan]);
  });

  it("resolves the locked play's card into the discard pile at the end of the round", () => {
    const s = game(["surveyDrone", "supply"], ["trade", "strike", "supply", "supply", "supply", "supply", "supply"]);
    const r = instantPlay(s, P1, play("surveyDrone"), config);
    if (!r.ok) throw new Error(r.error);
    const { nextState, events } = resolveTurn(r.nextState, {}, config);
    const c = nextState.cards![P1]!;
    expect(c.locked).toBeUndefined();
    expect(c.discard).toEqual(expect.arrayContaining(["surveyDrone", "supply", "trade", "strike"]));
    expect(events.some((e) => e.type === "CARD_PLAYED" && e.data?.cardId === "surveyDrone")).toBe(true);
  });
});
