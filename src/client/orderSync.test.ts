import { describe, it, expect } from "vitest";
import { createOrderSender } from "./orderSync.js";
import { readyButtonState } from "./readyState.js";
import type { Order } from "../types.js";

/** A request the test answers by hand, to make the server slow. */
interface Call {
  orders: readonly Order[];
  ready: boolean;
  answer: (v: string) => void;
  fail: (e: unknown) => void;
}

function slowServer() {
  const calls: Call[] = [];
  const post = (orders: readonly Order[], ready: boolean) =>
    new Promise<string>((answer, fail) => {
      calls.push({ orders, ready, answer, fail });
    });
  return { calls, post };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const gen = (planetId: string): Order => ({ type: "GENERATE", playerId: "player-1", planetId });

describe("createOrderSender (ADR-002 §5)", () => {
  it("sends only the newest order list after a slow request, not every step in between", async () => {
    const { calls, post } = slowServer();
    const sender = createOrderSender(post);
    const first = sender.send([gen("a")], false);
    const second = sender.send([gen("a"), gen("b")], false);
    const third = sender.send([gen("a"), gen("b"), gen("c")], false);
    expect(calls).toHaveLength(1);
    expect(sender.hasWaiting()).toBe(true);

    calls[0]!.answer("first");
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.orders).toHaveLength(3);
    calls[1]!.answer("third");

    expect(await first).toBe("first");
    expect(await second).toBeNull();
    expect(await third).toBe("third");
    expect(sender.hasWaiting()).toBe(false);
  });

  it("sends Ready together with the newest orders, after the request on the way", async () => {
    const { calls, post } = slowServer();
    const sender = createOrderSender(post);
    void sender.send([gen("a")], false);
    const ready = sender.send([gen("a"), gen("b")], true);
    calls[0]!.answer("orders");
    await tick();
    expect(calls[1]).toMatchObject({ ready: true });
    expect(calls[1]!.orders).toHaveLength(2);
    calls[1]!.answer("ready");
    expect(await ready).toBe("ready");
  });

  it("drops a Ready that a newer order change replaced before it was sent", async () => {
    const { calls, post } = slowServer();
    const sender = createOrderSender(post);
    void sender.send([gen("a")], false);
    const ready = sender.send([gen("a")], true);
    void sender.send([gen("a"), gen("b")], false);
    calls[0]!.answer("x");
    await tick();
    expect(calls[1]).toMatchObject({ ready: false });
    expect(await ready).toBeNull();
  });

  it("takes back a Ready already on the way: the cancel follows it and its answer is out of date", async () => {
    const { calls, post } = slowServer();
    const sender = createOrderSender(post);
    const ready = sender.send([gen("a")], true);
    const cancel = sender.send([gen("a")], false);
    expect(sender.hasWaiting()).toBe(true);
    calls[0]!.answer("ready");
    await tick();
    expect(calls[1]).toMatchObject({ ready: false });
    calls[1]!.answer("not ready");
    expect(await ready).toBe("ready");
    expect(await cancel).toBe("not ready");
  });

  it("goes on after a failed request and reports busy while sending", async () => {
    const { calls, post } = slowServer();
    const busy: boolean[] = [];
    const sender = createOrderSender(post, (b) => busy.push(b));
    const failed = sender.send([gen("a")], false);
    calls[0]!.fail(new Error("offline"));
    expect(await failed).toBeNull();
    const next = sender.send([gen("a")], false);
    calls[1]!.answer("ok");
    expect(await next).toBe("ok");
    await tick();
    expect(busy).toEqual([true, false, true, false]);
  });
});

describe("readyButtonState while sending (ADR-002 §5)", () => {
  it("shows Sending with a cancel until the server confirmed Ready, and that orders are being saved", () => {
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false, readyPending: true })).toMatchObject({
      label: "⏳ Sending… ✕ Cancel",
      tone: "unready",
      disabled: false,
    });
    expect(readyButtonState({ isReady: true, isGameOver: false, spectator: false, readyPending: true }).label).toBe("✎ Change orders");
    expect(readyButtonState({ isReady: false, isGameOver: false, spectator: false, syncing: true }).status).toBe("Planning · saving…");
  });
});
