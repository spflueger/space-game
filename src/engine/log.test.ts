import { describe, it, expect } from "vitest";
import { filterEventsForPlayer } from "./log.js";
import type { TurnEvent } from "../types.js";

const events: TurnEvent[] = [
  { type: "FLEET_DEPARTED", round: 1, playerId: "player-1", planetId: "p-0", description: "P1 dispatched", data: { forces: 5 } },
  { type: "FLEET_DEPARTED", round: 1, playerId: "player-2", planetId: "p-3", description: "P2 dispatched", data: { forces: 7 } },
  { type: "BATTLE_RESOLVED", round: 1, playerId: "player-2", planetId: "p-0", description: "P2 attacked Home 1 (Player 1)", data: { attackerId: "player-2", defenderId: "player-1", defenderLosses: 2 } },
  { type: "GENERATE_APPLIED", round: 1, playerId: "player-2", planetId: "p-3", description: "P2 generated", data: { count: 1, forces: 2 } },
  { type: "SCAN_PERFORMED", round: 1, playerId: "player-1", planetId: "p-0", description: "P1 scanned" },
  { type: "PRODUCTION_AWARDED", round: 1, playerId: "player-2", planetId: "p-3", description: "Home 2 produced 3 forces", data: { forces: 3 } },
  { type: "ORDER_REJECTED", round: 1, playerId: "player-2", planetId: "p-3", description: "Order SCAN rejected" },
  { type: "PLAYER_ELIMINATED", round: 1, playerId: "player-2", description: "Player 2 has been eliminated" },
  {
    type: "GAME_OVER",
    round: 1,
    description: "Game over: Player 1 won by elimination",
    data: {
      reason: "elimination",
      winnerId: "player-1",
      scores: [{ id: "player-1", planetCount: 2, totalForces: 99 }],
    },
  },
];

describe("filterEventsForPlayer", () => {
  it("keeps the player's own actions in order", () => {
    const result = filterEventsForPlayer(events, "player-1");
    expect(result.filter((e) => e.playerId === "player-1").map((e) => e.type)).toEqual([
      "FLEET_DEPARTED",
      "SCAN_PERFORMED",
    ]);
  });

  it("hides other players' actions that do not target the player", () => {
    const result = filterEventsForPlayer(events, "player-1");
    const types = result.map((e) => e.type);
    expect(types).not.toContain("GENERATE_APPLIED");
    expect(types).not.toContain("PRODUCTION_AWARDED");
    expect(types).not.toContain("ORDER_REJECTED");
    expect(result.some((e) => e.description.includes("P2 dispatched"))).toBe(false);
  });

  it("keeps public events but reduces their data to safe keys", () => {
    const result = filterEventsForPlayer(events, "player-1");
    const eliminated = result.find((e) => e.type === "PLAYER_ELIMINATED");
    const gameOver = result.find((e) => e.type === "GAME_OVER");

    expect(eliminated).toBeDefined();
    expect(gameOver!.data).toEqual({ reason: "elimination", winnerId: "player-1" });
    expect(JSON.stringify(result)).not.toContain("scores");
    expect(JSON.stringify(result)).not.toContain("99");
  });

  it("gives each player a different view of the same events", () => {
    const p1 = filterEventsForPlayer(events, "player-1");
    const p2 = filterEventsForPlayer(events, "player-2");

    expect(p2.filter((e) => e.type === "BATTLE_RESOLVED")).toHaveLength(1);
    expect(p2.some((e) => e.type === "SCAN_PERFORMED")).toBe(false);
  });

  it("shows the defender battles and conquests on their own planets", () => {
    const attacks: TurnEvent[] = [
      { type: "BATTLE_RESOLVED", round: 2, playerId: "player-2", planetId: "p-0", description: "held", data: { attackerId: "player-2", defenderId: "player-1" } },
      { type: "PLANET_CONQUERED", round: 2, playerId: "player-2", planetId: "p-1", description: "took", data: { previousOwnerId: "player-1" } },
      { type: "BATTLE_RESOLVED", round: 2, playerId: "player-2", planetId: "p-5", description: "other", data: { attackerId: "player-2", defenderId: "player-3" } },
      { type: "PLANET_CONQUERED", round: 2, playerId: "player-2", planetId: "p-6", description: "neutral", data: { previousOwnerId: null } },
    ];
    expect(filterEventsForPlayer(attacks, "player-1").map((e) => e.description)).toEqual(["held", "took"]);
    expect(filterEventsForPlayer(attacks, "player-3").map((e) => e.description)).toEqual(["other"]);
  });

  it("returns nothing but public events for an unknown player", () => {
    const result = filterEventsForPlayer(events, "player-9");
    expect(result.map((e) => e.type)).toEqual(["PLAYER_ELIMINATED", "GAME_OVER"]);
  });

  it("does not mutate the input events", () => {
    const snapshot = JSON.parse(JSON.stringify(events));
    const result = filterEventsForPlayer(events, "player-1");
    result[0]!.description = "changed";
    (result[0]!.data as Record<string, unknown>).forces = 0;

    expect(events).toEqual(snapshot);
  });
});
