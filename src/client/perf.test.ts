import { describe, it, expect } from "vitest";
import { animationFps, summarizePerf } from "./perf.js";

describe("summarizePerf", () => {
  it("turns a one-second window into per-second figures", () => {
    const s = summarizePerf({
      windowMs: 1000,
      browserFrames: 60,
      worstFrameMs: 21.04,
      pixiFrames: 60,
      pixiMs: 90,
      sceneRebuilds: 2,
      longTaskMs: 120,
    });
    expect(s).toEqual({
      fps: 60,
      avgFrameMs: 16.7,
      worstFrameMs: 21,
      pixiFps: 60,
      pixiMsPerFrame: 1.5,
      pixiCorePercent: 9,
      rebuildsPerSecond: 2,
      longTaskPercent: 12,
    });
  });

  it("scales longer windows and keeps unknown long-task time unknown", () => {
    const s = summarizePerf({
      windowMs: 2000,
      browserFrames: 60,
      worstFrameMs: 40,
      pixiFrames: 30,
      pixiMs: 30,
      sceneRebuilds: 1,
      longTaskMs: null,
    });
    expect(s.fps).toBe(30);
    expect(s.pixiFps).toBe(15);
    expect(s.pixiMsPerFrame).toBe(1);
    expect(s.pixiCorePercent).toBe(1.5);
    expect(s.rebuildsPerSecond).toBe(0.5);
    expect(s.longTaskPercent).toBeNull();
  });

  it("returns zeros for an empty window and caps shares at 100%", () => {
    expect(summarizePerf({ windowMs: 0, browserFrames: 0, worstFrameMs: 0, pixiFrames: 0, pixiMs: 0, sceneRebuilds: 0, longTaskMs: 5 }).longTaskPercent).toBe(0);
    const busy = summarizePerf({ windowMs: 100, browserFrames: 1, worstFrameMs: 100, pixiFrames: 1, pixiMs: 500, sceneRebuilds: 0, longTaskMs: 500 });
    expect(busy.pixiCorePercent).toBe(100);
    expect(busy.longTaskPercent).toBe(100);
  });
});

describe("animationFps", () => {
  it("keeps the default rate without a cap and lowers it under a cap", () => {
    expect(animationFps(30, 0)).toBe(30);
    expect(animationFps(30, 15)).toBe(15);
    expect(animationFps(5, 15)).toBe(5);
  });
});
