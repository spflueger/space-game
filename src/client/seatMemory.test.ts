import { describe, it, expect } from "vitest";
import { forgetSeat, recallSeat, rememberSeat, seatToOffer, SEAT_MEMORY_KEY } from "./seatMemory.js";

class MemStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe("seat memory (SPEC §6)", () => {
  it("remembers, recalls and forgets a seat per game", () => {
    const store = new MemStore();
    rememberSeat(store, "game-1", { token: "t1", seatId: "player-1", name: "Ann" }, 1);
    rememberSeat(store, "game-2", { token: "t2", seatId: "player-2", name: "Ben" }, 2);
    expect(recallSeat(store, "game-1")).toEqual({ token: "t1", seatId: "player-1", name: "Ann", savedAt: 1 });
    forgetSeat(store, "game-1");
    expect(recallSeat(store, "game-1")).toBeNull();
    expect(recallSeat(store, "game-2")?.token).toBe("t2");
    expect(recallSeat(store, null)).toBeNull();
  });

  it("keeps only the newest games and survives broken storage content", () => {
    const store = new MemStore();
    for (let i = 0; i < 15; i++) rememberSeat(store, `game-${i}`, { token: `t${i}`, seatId: "player-1", name: "A" }, i);
    expect(recallSeat(store, "game-0")).toBeNull();
    expect(recallSeat(store, "game-14")?.token).toBe("t14");
    store.setItem(SEAT_MEMORY_KEY, "{not json");
    expect(recallSeat(store, "game-14")).toBeNull();
    rememberSeat(store, "game-x", { token: "tx", seatId: "player-1", name: "A" }, 1);
    expect(recallSeat(store, "game-x")?.token).toBe("tx");
  });

  it("offers a remembered seat only to a tab without login and only while it is a human seat", () => {
    const r = { token: "t1", seatId: "player-1", name: "Ann", savedAt: 1 };
    const seats = { "player-1": { isBot: false }, "player-2": { isBot: true } };
    expect(seatToOffer(r, "", seats)).toBe(r);
    expect(seatToOffer(r, "own-tab-token", seats)).toBeNull();
    expect(seatToOffer({ ...r, seatId: "player-2" }, "", seats)).toBeNull();
    expect(seatToOffer(r, "", undefined)).toBeNull();
    expect(seatToOffer(null, "", seats)).toBeNull();
  });
});
