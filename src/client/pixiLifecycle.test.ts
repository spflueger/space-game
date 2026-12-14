import { describe, it, expect } from "vitest";
import {
  FALLBACK_PIXI_VIEWPORT_PX,
  MIN_PIXI_VIEWPORT_PX,
  createViewportSizer,
  measurePixiViewport,
  retryAsync,
} from "./pixiLifecycle.js";

const sq = (n: number) => ({ width: n, height: n });
const FALLBACK = sq(FALLBACK_PIXI_VIEWPORT_PX);

describe("measurePixiViewport", () => {
  it("keeps the whole box, the map fills it (T97)", () => {
    expect(measurePixiViewport(652, 652)).toEqual(sq(652));
    expect(measurePixiViewport(700, 500)).toEqual({ width: 700, height: 500 });
  });

  it("rejects boxes that are not laid out yet", () => {
    expect(measurePixiViewport(0, 0)).toBeNull();
    expect(measurePixiViewport(800, 0)).toBeNull();
    expect(measurePixiViewport(MIN_PIXI_VIEWPORT_PX, MIN_PIXI_VIEWPORT_PX)).toBeNull();
    expect(measurePixiViewport(Number.NaN, 400)).toBeNull();
  });

  it("keeps a sane fallback for the first renderer", () => {
    expect(FALLBACK_PIXI_VIEWPORT_PX).toBeGreaterThan(MIN_PIXI_VIEWPORT_PX);
  });
});

describe("createViewportSizer", () => {
  it("applies the correction for a resize that happened while the renderer was initialising", () => {
    // Regression: the first measure (800) starts the init, the container shrinks to 652 while
    // the renderer chunk is still loading, and that resize used to be dropped.
    const sizer = createViewportSizer();
    expect(sizer.measure(800, 800)).toBeNull();
    const initialSize = sizer.latest ?? FALLBACK;
    expect(initialSize).toEqual(sq(800));

    expect(sizer.measure(652, 652)).toBeNull(); // renderer not ready: only recorded
    expect(sizer.rendererReady(initialSize)).toEqual(sq(652));
  });

  it("uses only the last of several resizes during init", () => {
    const sizer = createViewportSizer();
    sizer.measure(800, 800);
    sizer.measure(300, 300);
    sizer.measure(640, 900);
    expect(sizer.rendererReady(sq(800))).toEqual({ width: 640, height: 900 });
  });

  it("needs no correction when the container did not change during init", () => {
    const sizer = createViewportSizer();
    sizer.measure(652, 652);
    expect(sizer.rendererReady(sq(652))).toBeNull();
  });

  it("needs no correction when nothing was measured at all", () => {
    const sizer = createViewportSizer();
    expect(sizer.latest).toBeNull();
    expect(sizer.rendererReady(FALLBACK)).toBeNull();
  });

  it("resizes the ready renderer on later container changes, once per distinct size", () => {
    const sizer = createViewportSizer();
    sizer.measure(652, 652);
    sizer.rendererReady(sq(652));

    expect(sizer.measure(652, 652)).toBeNull();
    expect(sizer.measure(500, 500)).toEqual(sq(500));
    expect(sizer.measure(500, 700)).toEqual({ width: 500, height: 700 });
    expect(sizer.measure(500, 700)).toBeNull();
    expect(sizer.measure(652, 652)).toEqual(sq(652));
  });

  it("ignores unusable boxes once ready and keeps the last good size", () => {
    const sizer = createViewportSizer();
    sizer.measure(652, 652);
    sizer.rendererReady(sq(652));

    // a detached container reports 0x0
    expect(sizer.measure(0, 0)).toBeNull();
    expect(sizer.latest).toEqual(sq(652));
    expect(sizer.measure(652, 652)).toBeNull();
  });

  it("does not hand out the same correction twice", () => {
    const sizer = createViewportSizer();
    sizer.measure(800, 800);
    sizer.measure(652, 652);
    expect(sizer.rendererReady(sq(800))).toEqual(sq(652));
    expect(sizer.measure(652, 652)).toBeNull();
  });
});

describe("retryAsync", () => {
  const noSleep = () => Promise.resolve();

  it("returns the first success without retrying", async () => {
    let calls = 0;
    const value = await retryAsync(async () => ++calls, {
      attempts: 3,
      delayMs: () => 0,
      sleep: noSleep,
    });
    expect(value).toBe(1);
    expect(calls).toBe(1);
  });

  it("retries a transient failure, such as a lazy chunk that failed to load", async () => {
    let calls = 0;
    const errors: number[] = [];
    const value = await retryAsync(
      async () => {
        calls++;
        if (calls < 3) throw new Error("Failed to fetch dynamically imported module");
        return "ready";
      },
      { attempts: 5, delayMs: () => 0, sleep: noSleep, onError: (_e, attempt) => errors.push(attempt) }
    );
    expect(value).toBe("ready");
    expect(calls).toBe(3);
    expect(errors).toEqual([1, 2]);
  });

  it("throws the last error once the attempts are used up", async () => {
    let calls = 0;
    await expect(
      retryAsync(
        async () => {
          throw new Error(`boom ${++calls}`);
        },
        { attempts: 3, delayMs: () => 0, sleep: noSleep }
      )
    ).rejects.toThrow("boom 3");
    expect(calls).toBe(3);
  });

  it("waits between attempts with the configured backoff", async () => {
    const waits: number[] = [];
    await expect(
      retryAsync(() => Promise.reject(new Error("x")), {
        attempts: 4,
        delayMs: (failed) => 100 * 2 ** (failed - 1),
        sleep: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      })
    ).rejects.toThrow("x");
    expect(waits).toEqual([100, 200, 400]);
  });

  it("stops retrying when cancelled, e.g. the map unmounted", async () => {
    let calls = 0;
    let cancelled = false;
    await expect(
      retryAsync(
        async () => {
          calls++;
          throw new Error("nope");
        },
        {
          attempts: 5,
          delayMs: () => 0,
          sleep: async () => {
            cancelled = true;
          },
          cancelled: () => cancelled,
        }
      )
    ).rejects.toThrow("nope");
    expect(calls).toBe(1);
  });

  it("runs at least once even with a nonsensical attempt count", async () => {
    let calls = 0;
    await expect(
      retryAsync(
        async () => {
          calls++;
          throw new Error("once");
        },
        { attempts: 0, delayMs: () => 0, sleep: noSleep }
      )
    ).rejects.toThrow("once");
    expect(calls).toBe(1);
  });
});
