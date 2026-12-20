import { describe, it, expect, vi } from "vitest";
import { createSerialQueue, readyAfterSync } from "./orderSync.js";

/** A promise to settle by hand, to finish requests in any order. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createSerialQueue (ADR-002 §5)", () => {
  it("starts a task only after the one before it finished, even when the later one is faster", async () => {
    const queue = createSerialQueue();
    const log: string[] = [];
    const slowSync = deferred<void>();
    const first = queue(async () => {
      log.push("sync 1 sent");
      await slowSync.promise;
      log.push("sync 1 done");
    });
    const second = queue(async () => {
      log.push("ready sent");
    });
    await Promise.resolve();
    expect(log).toEqual(["sync 1 sent"]);
    slowSync.resolve();
    await Promise.all([first, second]);
    expect(log).toEqual(["sync 1 sent", "sync 1 done", "ready sent"]);
  });

  it("goes on with the next task after a failed one, and the failure reaches its caller", async () => {
    const queue = createSerialQueue();
    const failed = queue(() => Promise.reject(new Error("offline")));
    const next = queue(async () => "ok");
    await expect(failed).rejects.toThrow("offline");
    await expect(next).resolves.toBe("ok");
  });
});

describe("readyAfterSync (ADR-002 §5)", () => {
  it("marks ready after the orders were accepted and returns the server's flag", async () => {
    const markReady = vi.fn(async () => true);
    expect(await readyAfterSync(async () => true, markReady)).toBe(true);
    expect(markReady).toHaveBeenCalledOnce();
  });

  it("does not mark ready when the server rejected the orders", async () => {
    const markReady = vi.fn(async () => true);
    expect(await readyAfterSync(async () => false, markReady)).toBeNull();
    expect(markReady).not.toHaveBeenCalled();
  });

  it("shows not ready when the server did not take the ready", async () => {
    expect(await readyAfterSync(async () => true, async () => false)).toBe(false);
  });
});
