import { describe, it, expect } from "vitest";
import { LOOKAHEAD_S, MUSIC, MusicScheduler, START_DELAY_S, TICK_MS, type MusicTimers, type MusicVoice } from "./music.js";

/** A fake audio clock plus fake interval timers, advanced by hand */
function fakeClock() {
  let now = 10;
  let nextId = 1;
  const intervals = new Map<number, { fn: () => void; ms: number }>();
  const timers: MusicTimers = {
    setInterval: (fn, ms) => {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => intervals.delete(id as number),
  };
  return {
    timers,
    intervals,
    now: () => now,
    /** Moves the clock in TICK_MS steps, firing every interval each step */
    advance(seconds: number) {
      const steps = Math.round((seconds * 1000) / TICK_MS);
      for (let k = 0; k < steps; k++) {
        now += TICK_MS / 1000;
        for (const { fn } of [...intervals.values()]) fn();
      }
    },
  };
}

describe("music scheduler (T102)", () => {
  it("schedules each beat once, in order, up to the look-ahead", () => {
    const clock = fakeClock();
    const played: [number, number][] = [];
    const s = new MusicScheduler(0.5, clock.now, (t, i) => played.push([t, i]), clock.timers);
    s.start();
    // Right after start: steps from now+0.1 up to now+0.6 (exclusive)
    expect(played.map(([, i]) => i)).toEqual([0]);
    expect(played[0]![0]).toBeCloseTo(10 + START_DELAY_S);
    clock.advance(3);
    const indices = played.map(([, i]) => i);
    expect(indices).toEqual(indices.map((_, k) => k));
    for (let k = 1; k < played.length; k++) expect(played[k]![0] - played[k - 1]![0]).toBeCloseTo(0.5);
    // Never more than the look-ahead in advance of the clock
    expect(played[played.length - 1]![0]).toBeLessThan(clock.now() + LOOKAHEAD_S);
    expect(played[played.length - 1]![0]).toBeGreaterThan(clock.now() + LOOKAHEAD_S - 0.5 - 1e-9);
  });

  it("never stacks two timers and stops cleanly", () => {
    const clock = fakeClock();
    const s = new MusicScheduler(2, clock.now, () => undefined, clock.timers);
    s.start();
    s.start();
    expect(clock.intervals.size).toBe(1);
    expect(s.running).toBe(true);
    s.stop();
    expect(clock.intervals.size).toBe(0);
    expect(s.running).toBe(false);
    s.stop();
  });

  it("restarts from step 0 after a stop", () => {
    const clock = fakeClock();
    const played: number[] = [];
    const s = new MusicScheduler(0.375, clock.now, (_, i) => played.push(i), clock.timers);
    s.start();
    clock.advance(1);
    s.stop();
    played.length = 0;
    s.start();
    expect(played[0]).toBe(0);
  });

  it("both pieces play only tones and pads, with their own beat", () => {
    const calls: string[] = [];
    const v: MusicVoice = {
      tone: () => calls.push("tone"),
      pad: () => calls.push("pad"),
      random: () => 0.1,
    };
    expect(MUSIC.A.beat).toBe(2);
    expect(MUSIC.B.beat).toBe(0.375);
    for (let i = 0; i < 32; i++) {
      MUSIC.A.step(v, i, i);
      MUSIC.B.step(v, i, i);
    }
    expect(calls).toContain("pad");
    expect(calls).toContain("tone");
  });
});
