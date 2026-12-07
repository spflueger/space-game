/**
 * Client performance counters for the on-screen meter (demo branch `demo/round-feedback`).
 * Browsers do not expose CPU or GPU usage, so the meter shows what the page can measure:
 * frame rate, how long the Pixi map takes per frame on the CPU, how often the scene is rebuilt,
 * and main-thread blocking.
 */

/** Mutable counters written by the Pixi map and read (and reset) once per second by the meter. */
export const perfCounters = {
  /** Pixi frames rendered since the last reset */
  pixiFrames: 0,
  /** CPU time (ms) spent in Pixi renders since the last reset */
  pixiMs: 0,
  /** Full scene rebuilds (planets and labels recreated) since the last reset */
  sceneRebuilds: 0,
  /** Display objects in the Pixi scene at the last rebuild */
  sceneObjects: 0,
  /** Pixi canvas size in device pixels */
  canvasWidth: 0,
  canvasHeight: 0,
};

export function resetWindowCounters(): void {
  perfCounters.pixiFrames = 0;
  perfCounters.pixiMs = 0;
  perfCounters.sceneRebuilds = 0;
}

export interface PerfSample {
  /** Length of the sample window (ms) */
  windowMs: number;
  /** Browser animation frames seen in the window */
  browserFrames: number;
  /** Longest gap between two browser frames (ms) */
  worstFrameMs: number;
  pixiFrames: number;
  pixiMs: number;
  sceneRebuilds: number;
  /** Main-thread time blocked by long tasks (ms), or null where the browser cannot report it */
  longTaskMs: number | null;
}

export interface PerfSummary {
  fps: number;
  avgFrameMs: number;
  worstFrameMs: number;
  pixiFps: number;
  /** Average CPU time per Pixi frame (ms) */
  pixiMsPerFrame: number;
  /** Share of one CPU core the Pixi map uses (0–100) */
  pixiCorePercent: number;
  rebuildsPerSecond: number;
  /** Share of the window the main thread was blocked by long tasks (0–100), or null */
  longTaskPercent: number | null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Turns one sample window into per-second figures. Pure; a zero-length window gives zeros. */
export function summarizePerf(sample: PerfSample): PerfSummary {
  const seconds = sample.windowMs / 1000;
  if (seconds <= 0) {
    return {
      fps: 0,
      avgFrameMs: 0,
      worstFrameMs: 0,
      pixiFps: 0,
      pixiMsPerFrame: 0,
      pixiCorePercent: 0,
      rebuildsPerSecond: 0,
      longTaskPercent: sample.longTaskMs === null ? null : 0,
    };
  }
  return {
    fps: round1(sample.browserFrames / seconds),
    avgFrameMs: sample.browserFrames > 0 ? round1(sample.windowMs / sample.browserFrames) : 0,
    worstFrameMs: round1(sample.worstFrameMs),
    pixiFps: round1(sample.pixiFrames / seconds),
    pixiMsPerFrame: sample.pixiFrames > 0 ? round1(sample.pixiMs / sample.pixiFrames) : 0,
    pixiCorePercent: round1(Math.min(100, (sample.pixiMs / sample.windowMs) * 100)),
    rebuildsPerSecond: round1(sample.sceneRebuilds / seconds),
    longTaskPercent:
      sample.longTaskMs === null ? null : round1(Math.min(100, (sample.longTaskMs / sample.windowMs) * 100)),
  };
}

/**
 * The map renders only when something changes. Its two ambient animations run on their own
 * timers at these rates (frames per second): twinkling stars, and the rotating ring around the
 * selected planet (only while a planet is selected).
 */
export const MAP_ANIMATION_FPS = { stars: 5, reticle: 30 } as const;

/** Animation caps offered by the meter; 0 means no extra cap (the defaults above apply). */
export const FPS_CAPS = [0, 15, 5, 1] as const;
export type FpsCap = (typeof FPS_CAPS)[number];

/** Rate of one map animation under the meter's cap. */
export function animationFps(base: number, cap: number): number {
  return cap > 0 ? Math.min(base, cap) : base;
}
