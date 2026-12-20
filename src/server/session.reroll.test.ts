import { describe, it, expect } from "vitest";
import { GameSession } from "./session.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";
import type { Order } from "../types.js";

/** Market rerolls on the server (DDR-009 §10): at once, seeded, recorded in the round history. */
const config = {
  ...DEFAULT_CONFIG,
  ...MODE_PRESETS["Command Deck"],
  // Rerolls exist only while Credits are banked (DDR-010 §10)
  creditsExpire: false,
  playerCount: 2,
  planetCount: 12,
  roundDurationSeconds: 60,
  maxRounds: 30,
} as GameConfig;

const twoHumans = () => new GameSession(config, { humanPlayerCount: 2 });

/** Ends the command phase: rerolls belong to the market phase (DDR-013 §1). */
const toMarket = (session: GameSession) => {
  session.markReady("player-1");
  session.markReady("player-2");
  expect(session.getRoundInfo().phase).toBe("market");
  return session;
};

describe("GameSession market reroll (DDR-009 §10)", () => {
  it("refuses every reroll in the Command Deck preset, where Credits expire (DDR-010 §10)", () => {
    const session = toMarket(new GameSession({ ...config, creditsExpire: true }, { humanPlayerCount: 2 }));
    expect(session.getPlayerView("player-1").cards!.reroll).toBeUndefined();
    expect(session.reroll("player-1")).toEqual({ success: false, error: "No rerolls while Credits expire" });
  });

  it("rerolls for free once in round 1, then charges 2 Credits", () => {
    const session = toMarket(twoHumans());
    const before = session.getPlayerView("player-1").cards!;
    expect(before.reroll).toEqual({ nextCost: 0, freeLeft: 1, used: 0 });
    expect(session.reroll("player-1")).toEqual({ success: true, cost: 0 });
    const after = session.getPlayerView("player-1").cards!;
    expect(after.offers).toHaveLength(before.offers.length);
    expect(after.reroll).toEqual({ nextCost: 2, freeLeft: 0, used: 1 });
    // No Credits yet: the paid reroll is refused and nothing changes
    expect(session.reroll("player-1")).toMatchObject({ success: false });
    expect(session.getPlayerView("player-1").cards!.offers).toEqual(after.offers);
  });

  it("drops the player's queued buys and their ready mark, and keeps the round replayable", () => {
    const session = twoHumans();
    const offer = session.getPlayerView("player-1").cards!.offers[0]!;
    const buy: Order = { type: "BUY_CARD", playerId: "player-1", planetId: "", cardId: offer };
    const scan: Order = { type: "SCAN", playerId: "player-1", planetId: session.getState().players["player-1"]!.homePlanetId! };
    session.submitOrders("player-1", [scan]);
    toMarket(session);
    session.submitOrders("player-1", [buy]);
    session.markReady("player-1");
    expect(session.reroll("player-1").success).toBe(true);
    expect(session.getPendingOrders("player-1")).toEqual([scan]);
    expect(session.getSeats()["player-1"]!.ready).toBe(false);
    const offersAfter = session.getState().cards!["player-1"]!.offers;
    session.advanceRound();
    // The round record starts from the state after the reroll
    expect(session.getRoundHistory()[0]!.stateBefore.cards!["player-1"]!.offers).toEqual(offersAfter);
    // The count restarts in the next round
    expect(session.getPlayerView("player-1").cards!.reroll).toEqual({ nextCost: 0, freeLeft: 1, used: 0 });
  });

  it("refuses rerolls outside the Command Deck and for spectators", () => {
    const plain = new GameSession({ ...DEFAULT_CONFIG, playerCount: 2, planetCount: 12 }, { humanPlayerCount: 2 });
    expect(plain.reroll("player-1").success).toBe(false);
    const session = twoHumans();
    session.surrender("player-2");
    expect(session.reroll("player-2").success).toBe(false);
  });
});
