/**
 * Seedable PRNG (Mulberry32).
 *
 * All randomness in the engine, map generation and bots must go through this
 * module instead of `Math.random()` (see ADR-001). The generator state is a
 * single unsigned 32-bit integer, so it can be serialized with `getState()`
 * and resumed with `restoreRng()`.
 */

export interface Rng {
  /** Next float in [0, 1). */
  next(): number;
  /** Next integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
  /** Roll a six-sided die: integer in [1, 6]. */
  rollDie(): number;
  /** Snapshot of the internal state (unsigned 32-bit integer). */
  getState(): number;
}

const UINT32_RANGE = 0x1_0000_0000;

function assertInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
}

/** Create an RNG that continues from a previously captured `getState()` value. */
export function restoreRng(state: number): Rng {
  assertInteger("state", state);
  let s = state >>> 0;

  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE;
  };

  const int = (min: number, max: number): number => {
    assertInteger("min", min);
    assertInteger("max", max);
    if (min > max) {
      throw new RangeError(`min (${min}) must not exceed max (${max})`);
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  return {
    next,
    int,
    rollDie: () => int(1, 6),
    getState: () => s,
  };
}

/** Create an RNG from an integer seed. The same seed always yields the same sequence. */
export function createRng(seed: number): Rng {
  assertInteger("seed", seed);
  return restoreRng(seed);
}
