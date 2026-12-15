import { describe, it, expect } from "vitest";
import { drawStaggerMs, roundCardMotion } from "./cardMotion.js";

const v = (round: number, drawCount: number, hand: string[]) => ({ round, cards: { drawCount, hand } });

describe("card motion of a refill", () => {
  it("counts the drawn cards and sees no reshuffle while the draw pile lasts", () => {
    // 5 in hand, 2 played and 3 kept: the refill draws 2 of 10
    expect(roundCardMotion(v(1, 10, ["a", "b", "c", "d", "e"]), v(2, 8, ["c", "d", "e", "f", "g"]), 3)).toEqual({ drawn: 2, reshuffled: false });
  });

  it("sees a reshuffle when the draw pile grew back", () => {
    expect(roundCardMotion(v(4, 1, ["a", "b", "c", "d", "e"]), v(5, 12, ["x", "y", "z", "u", "w"]), 0)).toEqual({ drawn: 5, reshuffled: true });
  });

  it("moves nothing without a new round or an old view", () => {
    expect(roundCardMotion(v(2, 8, ["a"]), v(2, 8, ["a"]), 1)).toEqual({ drawn: 0, reshuffled: false });
    expect(roundCardMotion(null, v(1, 15, ["a", "b"]), 0)).toEqual({ drawn: 0, reshuffled: false });
  });

  it("staggers the drawn cards within 400 ms", () => {
    expect(drawStaggerMs(0, 1)).toBe(0);
    for (const n of [2, 5, 10]) {
      expect(drawStaggerMs(n - 1, n) + 240).toBeLessThanOrEqual(400);
    }
    expect(drawStaggerMs(1, 3)).toBe(50);
  });
});
