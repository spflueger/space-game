import { describe, it, expect } from "vitest";
import { GameSession } from "./session.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";

/** Every started game shuffles anew (owner 2026-12-16): the map comes from the seed, cards from a fresh one. */
describe("game seed", () => {
  const config = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], seed: 7, playerCount: 2 } as GameConfig;
  const startedDeck = (playSeed?: () => number) => {
    const session = new GameSession(config, { humanPlayerCount: 2, startInLobby: true, ...(playSeed ? { playSeed } : {}) });
    session.startGame();
    const state = session.getState();
    return { cards: JSON.stringify(state.cards?.["player-1"]), planets: Object.keys(state.planets).join() };
  };

  it("keeps the map but deals new cards per game", () => {
    let n = 100;
    const a = startedDeck(() => n++);
    const b = startedDeck(() => n++);
    expect(a.planets).toBe(b.planets);
    expect(a.cards).not.toBe(b.cards);
  });

  it("deals the same cards for the same game seed", () => {
    expect(startedDeck(() => 42).cards).toBe(startedDeck(() => 42).cards);
  });

  it("draws a fresh seed by default and never sends it to clients", () => {
    const session = new GameSession(config, { humanPlayerCount: 2, startInLobby: true });
    session.startGame();
    expect(session.getConfig().playSeed).toBeUndefined();
  });
});
