import { describe, it, expect } from "vitest";
import { GameSession } from "./session.js";
import { resolveTurn } from "../engine/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import type { PlayCardOrder } from "../types.js";

/** Instant draws on the server (DDR-010 §3): at once, locked, recorded in the round history. */
const config = {
  ...DEFAULT_CONFIG,
  ...MODE_PRESETS["Command Deck"],
  playerCount: 2,
  planetCount: 12,
  startingDeck: { surveyDrone: 3, trade: 5 },
} as GameConfig;

const play = (cardId: string): PlayCardOrder => ({ type: "PLAY_CARD", playerId: "player-1", planetId: "", cardId, targets: {} });

describe("GameSession instant draws (DDR-010 §3)", () => {
  it("draws at once, locks the play, drops the ready mark and replays exactly", () => {
    const session = new GameSession(config, { humanPlayerCount: 2, playSeed: () => config.seed });
    const hand = session.getPlayerView("player-1").cards!.hand;
    expect(hand).toContain("surveyDrone");
    session.markReady("player-1");
    const r = session.instantPlay("player-1", play("surveyDrone"));
    expect(r.success).toBe(true);
    expect(r.drawn).toHaveLength(2);
    expect(session.getSeats()["player-1"]!.ready).toBe(false);
    const cards = session.getPlayerView("player-1").cards!;
    expect(cards.hand).toHaveLength(6);
    expect(cards.locked).toEqual([{ ...play("surveyDrone"), locked: true }]);
    // The other player sees nothing of it
    expect(session.getPlayerView("player-2").cards!.locked).toBeUndefined();

    session.advanceRound();
    const record = session.getRoundHistory()[0]!;
    expect(record.stateBefore.cards!["player-1"]!.locked).toHaveLength(1);
    const replay = resolveTurn(record.stateBefore, record.orders, config);
    expect(replay.nextState.cards).toEqual(session.getState().cards);
    expect(session.getPlayerView("player-1").cards!.locked).toBeUndefined();
  });

  it("refuses bots, spectators, other cards and rooms without cards", () => {
    const session = new GameSession(config, { humanPlayerCount: 2, playSeed: () => config.seed });
    expect(session.instantPlay("player-1", play("trade")).success).toBe(false);
    session.surrender("player-2");
    expect(session.instantPlay("player-2", play("surveyDrone")).error).toBe("Game is not in progress");
    const plain = new GameSession({ ...DEFAULT_CONFIG, playerCount: 2, planetCount: 12 }, { humanPlayerCount: 2 });
    expect(plain.instantPlay("player-1", play("surveyDrone")).success).toBe(false);
  });

  it("lets bots play their Draw cards first, in the recorded state", () => {
    const session = new GameSession(config, { humanPlayerCount: 1, playSeed: () => config.seed });
    const bot = Object.values(session.getSeats()).find((s) => s.isBot)!.id;
    expect(session.instantPlay(bot, { ...play("surveyDrone"), playerId: bot }).success).toBe(false);
    const botHand = session.getState().cards![bot]!.hand;
    session.advanceRound();
    const record = session.getRoundHistory()[0]!;
    const locked = record.stateBefore.cards![bot]!.locked ?? [];
    // Survey Drones cost no action (owner 2026-12-19): the bot plays every one, drawn ones too
    expect(locked.length).toBeGreaterThanOrEqual(botHand.filter((id) => id === "surveyDrone").length);
    for (const o of locked) expect(o.cardId).toBe("surveyDrone");
    const replay = resolveTurn(record.stateBefore, record.orders, config);
    expect(replay.nextState.cards).toEqual(session.getState().cards);
  });
});
