/**
 * Timing-sensitive helpers for the Pixi map, free of Pixi and the DOM so they can be unit tested.
 * `app.init()` is asynchronous (it lazy-loads the renderer chunk, which takes long on a cold
 * cache), so the container can resize while the renderer is still starting, and the start can
 * fail on a flaky connection. `PixiMap` uses these to survive both.
 */

/** A container box with a shorter side than this (px) counts as "not laid out yet". */
export const MIN_PIXI_VIEWPORT_PX = 50;
/** Side (px) of the very first renderer when no usable measurement exists yet. */
export const FALLBACK_PIXI_VIEWPORT_PX = 800;

/** Renderer size (px). The map fills its whole area (T97), so it is a rectangle. */
export interface ViewportSize {
  width: number;
  height: number;
}

export function sameViewportSize(a: ViewportSize | null, b: ViewportSize | null): boolean {
  return !!a && !!b && a.width === b.width && a.height === b.height;
}

/** Renderer size for a measured container box, or `null` if the box is not usable. */
export function measurePixiViewport(width: number, height: number): ViewportSize | null {
  const side = Math.min(width, height);
  return Number.isFinite(side) && side > MIN_PIXI_VIEWPORT_PX ? { width, height } : null;
}

/**
 * Keeps the renderer size in step with the container, including resizes that happen while the
 * renderer is still initialising. Those used to be dropped, which left the renderer (and the
 * font and background scaling derived from it) at the size measured when the init started.
 */
export interface ViewportSizer {
  /** Latest usable measurement, or `null` if there was none yet. */
  readonly latest: ViewportSize | null;
  /**
   * Record a container measurement. Returns the size to resize the renderer to right now, or
   * `null` if nothing needs to happen (unusable box, renderer not ready, or already that size).
   */
  measure(width: number, height: number): ViewportSize | null;
  /**
   * The renderer finished its async init at `size`. Returns the size it still has to be resized
   * to when the container changed in the meantime, otherwise `null`.
   */
  rendererReady(size: ViewportSize): ViewportSize | null;
}

export function createViewportSizer(): ViewportSizer {
  let latest: ViewportSize | null = null;
  // `null` while the renderer is still initialising
  let rendererSize: ViewportSize | null = null;

  return {
    get latest() {
      return latest;
    },
    measure(width, height) {
      const size = measurePixiViewport(width, height);
      if (size === null) return null;
      latest = size;
      if (rendererSize === null || sameViewportSize(rendererSize, size)) return null;
      rendererSize = size;
      return size;
    },
    rendererReady(size) {
      rendererSize = size;
      if (latest === null || sameViewportSize(latest, size)) return null;
      rendererSize = latest;
      return latest;
    },
  };
}

export interface RetryOptions {
  /** Total number of tries, at least 1. */
  attempts: number;
  /** Pause (ms) after the given failed attempt (1-based). */
  delayMs: (failedAttempt: number) => number;
  /** Checked before each retry. When true the last error is thrown instead of trying again. */
  cancelled?: () => boolean;
  onError?: (error: unknown, attempt: number) => void;
  /** Injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
}

/** Runs `task` until it succeeds or the attempts are used up, then throws the last error. */
export async function retryAsync<T>(task: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const attempts = Math.max(1, options.attempts);
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      options.onError?.(error, attempt);
      if (attempt >= attempts || options.cancelled?.()) throw error;
      await sleep(options.delayMs(attempt));
      if (options.cancelled?.()) throw error;
    }
  }
}
