/**
 * Background music (T102): two generative pieces from the sound sampler, synthesized live.
 * A look-ahead scheduler calls the piece's `step` for every beat up to LOOKAHEAD_S seconds ahead
 * of the audio clock, woken by a timer every TICK_MS; the Web Audio clock does the exact timing.
 */

export type MusicChoice = "off" | "A" | "B";

export const MUSIC_CHOICES: readonly { value: MusicChoice; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "A", label: "A: Deep space drift" },
  { value: "B", label: "B: Star chart" },
];

/** Timer interval of the scheduler, ms */
export const TICK_MS = 120;
/** How far ahead of the audio clock steps are scheduled, s */
export const LOOKAHEAD_S = 0.6;
/** Delay of the first step after start, s */
export const START_DELAY_S = 0.1;

export interface PadOptions {
  type?: OscillatorType;
  peak?: number;
  /** Linear attack, s */
  a?: number;
  /** Linear release at the end, s */
  r?: number;
  /** Lowpass cutoff, Hz */
  lp?: number;
}

/** What a music step can play, bound to the music bus */
export interface MusicVoice {
  tone(t: number, f: number, dur: number, o?: { type?: OscillatorType; peak?: number; a?: number; lp?: number }): void;
  /** A slow swelling chord voice */
  pad(t: number, f: number, dur: number, o?: PadOptions): void;
  random(): number;
}

export interface MusicPiece {
  name: string;
  /** Seconds per step */
  beat: number;
  step(v: MusicVoice, t: number, i: number): void;
}

export const MUSIC: Record<"A" | "B", MusicPiece> = {
  A: {
    name: "Deep space drift",
    beat: 2,
    step(v, t, i) {
      const chords = [
        [220, 261.6, 329.6, 493.9],
        [174.6, 220, 261.6, 329.6],
        [130.8, 196, 246.9, 329.6],
        [196, 246.9, 293.7, 392],
      ];
      if (i % 4 === 0) {
        const c = chords[(i / 4) % 4]!;
        for (const f of c) {
          v.pad(t, f, 9.5, { peak: 0.022 });
          v.pad(t, f * 1.005, 9.5, { type: "sine", peak: 0.014 });
        }
        v.pad(t, c[0]! / 2, 9.5, { type: "sine", peak: 0.05, lp: 400 });
      }
      if (v.random() < 0.35) {
        const pentatonic = [659.3, 784, 880, 987.8, 1174.7];
        v.tone(t + v.random(), pentatonic[Math.floor(v.random() * 5)]!, 2.4, { peak: 0.014, a: 0.02 });
      }
    },
  },
  B: {
    name: "Star chart",
    beat: 0.375,
    step(v, t, i) {
      const progression = [
        [220, 329.6, 440, 523.3],
        [174.6, 261.6, 349.2, 440],
        [196, 293.7, 392, 493.9],
        [164.8, 246.9, 329.6, 415.3],
      ];
      const c = progression[Math.floor(i / 16) % 4]!;
      const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
      v.tone(t, c[pattern[i % 8]!]! * 2, 0.55, { type: "triangle", peak: 0.022, a: 0.015, lp: 1500 });
      if (i % 16 === 0) v.pad(t, c[0]! / 2, 6, { type: "sine", peak: 0.05, a: 0.6, r: 1.2, lp: 400 });
      if (i % 16 === 8) v.pad(t, c[2]!, 3, { peak: 0.012, a: 0.8, r: 1.2, lp: 900 });
    },
  },
};

export interface MusicTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

/**
 * Look-ahead scheduler of one piece. `now` is the audio clock in seconds; `play(t, i)` schedules
 * step `i` at time `t`. Starting a running scheduler restarts it, so there is never a second timer.
 */
export class MusicScheduler {
  private timer: unknown = null;
  private next = 0;
  private index = 0;

  constructor(
    private readonly beat: number,
    private readonly now: () => number,
    private readonly play: (t: number, i: number) => void,
    private readonly timers: MusicTimers
  ) {}

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    this.stop();
    this.next = this.now() + START_DELAY_S;
    this.index = 0;
    this.tick();
    this.timer = this.timers.setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      this.timers.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Schedules every step that starts before now + LOOKAHEAD_S. */
  tick(): void {
    const horizon = this.now() + LOOKAHEAD_S;
    while (this.next < horizon) {
      this.play(this.next, this.index++);
      this.next += this.beat;
    }
  }
}
