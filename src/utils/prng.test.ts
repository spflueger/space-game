import { describe, it, expect } from "vitest";
import { createRng, restoreRng } from "./prng.js";

function draw(count: number, seed: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng.next());
}

describe("createRng", () => {
  it("gives the same sequence for the same seed", () => {
    expect(draw(100, 42)).toEqual(draw(100, 42));
  });

  it("diverges for different seeds", () => {
    expect(draw(10, 1)).not.toEqual(draw(10, 2));
  });

  it("matches known Mulberry32 reference values (guards against algorithm drift)", () => {
    // Pinned so a change to the algorithm (which would silently change every
    // generated map and replay) fails loudly.
    expect(draw(3, 1)).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ]);
  });

  it("next() stays within [0, 1)", () => {
    const rng = createRng(7);
    for (let i = 0; i < 10_000; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("accepts seed 0 and negative seeds", () => {
    expect(draw(5, 0)).toHaveLength(5);
    expect(draw(5, -1)).toHaveLength(5);
    expect(draw(5, 0)).not.toEqual(draw(5, -1));
  });

  it("rejects non-integer seeds", () => {
    expect(() => createRng(1.5)).toThrow(RangeError);
    expect(() => createRng(Number.NaN)).toThrow(RangeError);
    expect(() => createRng(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("int", () => {
  it("stays within inclusive bounds and hits both ends", () => {
    const rng = createRng(123);
    const seen = new Set<number>();
    for (let i = 0; i < 5_000; i++) {
      const value = rng.int(-2, 3);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(-2);
      expect(value).toBeLessThanOrEqual(3);
      seen.add(value);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it("returns min when min equals max", () => {
    const rng = createRng(5);
    expect(rng.int(4, 4)).toBe(4);
  });

  it("rejects min greater than max", () => {
    expect(() => createRng(1).int(5, 4)).toThrow(RangeError);
  });

  it("rejects non-integer bounds", () => {
    expect(() => createRng(1).int(0.5, 3)).toThrow(RangeError);
    expect(() => createRng(1).int(0, 2.5)).toThrow(RangeError);
  });
});

describe("rollDie", () => {
  it("only yields 1–6 and covers every face", () => {
    const rng = createRng(99);
    const counts = new Map<number, number>();
    for (let i = 0; i < 6_000; i++) {
      const value = rng.rollDie();
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(6);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    // Loose uniformity sanity check (expected ~1000 per face).
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(800);
      expect(count).toBeLessThan(1200);
    }
  });

  it("is deterministic per seed", () => {
    const a = createRng(8);
    const b = createRng(8);
    const rollsA = Array.from({ length: 50 }, () => a.rollDie());
    const rollsB = Array.from({ length: 50 }, () => b.rollDie());
    expect(rollsA).toEqual(rollsB);
  });
});

describe("state snapshot and restore", () => {
  it("continues the exact sequence after restoring a snapshot", () => {
    const original = createRng(2024);
    for (let i = 0; i < 17; i++) original.next();

    const snapshot = original.getState();
    const restored = restoreRng(snapshot);

    const expected = Array.from({ length: 20 }, () => original.next());
    const actual = Array.from({ length: 20 }, () => restored.next());
    expect(actual).toEqual(expected);
  });

  it("produces a state that survives a JSON round trip", () => {
    const rng = createRng(77);
    rng.rollDie();
    rng.int(0, 100);

    const state = JSON.parse(JSON.stringify(rng.getState())) as number;
    const restored = restoreRng(state);

    expect(restored.next()).toBe(rng.next());
  });

  it("getState() does not advance the generator", () => {
    const a = createRng(3);
    const b = createRng(3);
    a.getState();
    a.getState();
    expect(a.next()).toBe(b.next());
  });

  it("keeps state as an unsigned 32-bit integer", () => {
    const rng = createRng(-5);
    for (let i = 0; i < 100; i++) {
      rng.next();
      const state = rng.getState();
      expect(Number.isInteger(state)).toBe(true);
      expect(state).toBeGreaterThanOrEqual(0);
      expect(state).toBeLessThan(2 ** 32);
    }
  });

  it("rejects non-integer state", () => {
    expect(() => restoreRng(0.25)).toThrow(RangeError);
  });
});
