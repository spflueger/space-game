/**
 * Game sounds (T101): every sound is synthesized with the Web Audio API, no audio files.
 * Each kind has two variants, A and B, ported from the sound sampler the owner listened to.
 * `SOUND_VARIANTS` picks the variant per kind: change one letter there to switch a sound.
 */

export type SoundKind =
  | "production"
  | "scan"
  | "survey"
  | "launch"
  | "laser"
  | "boom"
  | "skirmish"
  | "captured"
  | "lost"
  | "defended"
  | "siege"
  | "retreat"
  | "bell"
  | "victory"
  | "defeat"
  | "click"
  | "cardDraw"
  | "cardPlay";

export type SoundVariant = "A" | "B";

/** The variant played for each kind, as the owner picked them in the sound sampler (2026-12-15). */
export const SOUND_VARIANTS: Record<SoundKind, SoundVariant> = {
  production: "A",
  scan: "A",
  // Deep Space Survey (DDR-012, owner 2026-12-16): the scan sound's other variant
  survey: "B",
  launch: "B",
  laser: "A",
  boom: "A",
  skirmish: "B",
  captured: "A",
  lost: "B",
  defended: "A",
  siege: "B",
  retreat: "A",
  bell: "B",
  victory: "A",
  defeat: "A",
  click: "A",
  cardDraw: "A",
  cardPlay: "A",
};

/**
 * Reverb send per kind and variant (0 = dry), as in the sampler: production, lasers and clicks
 * stay dry, scan, bell and fanfares ring out.
 */
export const SOUND_REVERB: Record<SoundKind, Record<SoundVariant, number>> = {
  production: { A: 0, B: 0.08 },
  scan: { A: 0.7, B: 0.5 },
  survey: { A: 0.7, B: 0.5 },
  launch: { A: 0.15, B: 0.25 },
  laser: { A: 0, B: 0.05 },
  boom: { A: 0.25, B: 0.1 },
  skirmish: { A: 0.15, B: 0.2 },
  captured: { A: 0.3, B: 0.3 },
  lost: { A: 0.25, B: 0.1 },
  defended: { A: 0.2, B: 0.2 },
  siege: { A: 0.1, B: 0.1 },
  retreat: { A: 0.15, B: 0.2 },
  bell: { A: 0.6, B: 0.6 },
  victory: { A: 0.45, B: 0.5 },
  defeat: { A: 0.35, B: 0.2 },
  click: { A: 0, B: 0 },
  cardDraw: { A: 0.05, B: 0.05 },
  cardPlay: { A: 0.05, B: 0.05 },
};

export interface ToneOptions {
  type?: OscillatorType;
  peak?: number;
  /** Attack time in seconds */
  a?: number;
  /** End frequency of an exponential pitch slide */
  f2?: number;
  /** Lowpass cutoff in Hz (0 = none) */
  lp?: number;
}

export interface NoiseOptions {
  peak?: number;
  from?: number;
  to?: number;
  type?: BiquadFilterType;
  q?: number;
  a?: number;
  /** Soft distortion amount (0 = clean) */
  drive?: number;
}

/** The building blocks a sound is made of, all bound to one output bus. */
export interface Voice {
  tone(t: number, f: number, dur: number, o?: ToneOptions): void;
  noise(t: number, dur: number, o?: NoiseOptions): void;
  /** Struck steel: a few inharmonic partials */
  metal(t: number, base: number, dur: number, peak: number): void;
  /** Random number in [0, 1) for debris crackles (Math.random, fine outside the engine) */
  random(): number;
}

/** A sound: `t` is the start time in AudioContext seconds, `n` an optional intensity. */
export type SoundFn = (v: Voice, t: number, n?: number) => void;

// Gentle set (owner feedback: the first set was too loud and harsh). Sine and triangle voices,
// soft attacks, low-passed, quiet peaks: meant to sit under the game, not on top of it.
const laserA: SoundFn = (v, t, n = 3) => {
  for (let i = 0; i < n; i++) {
    v.tone(t + i * 0.13, 900 - i * 60, 0.12, { type: "triangle", peak: 0.035, a: 0.006, f2: 300, lp: 2200 });
  }
};
const laserB: SoundFn = (v, t, n = 3) => {
  for (let i = 0; i < n; i++) {
    const x = t + i * 0.2;
    v.tone(x, 220, 0.25, { type: "triangle", peak: 0.06, a: 0.01, f2: 80 });
    v.noise(x, 0.15, { from: 900, to: 250, peak: 0.04, a: 0.008 });
  }
};
const boomA: SoundFn = (v, t, big = 1) => {
  v.noise(t, 0.6 * big, { from: 700, to: 60, peak: 0.12 * big, a: 0.015 });
  v.tone(t, 80, 0.45 * big, { peak: 0.1 * big, a: 0.012, f2: 40 });
};
const boomB: SoundFn = (v, t) => {
  v.noise(t, 0.35, { from: 1200, to: 150, peak: 0.1, a: 0.012 });
  v.tone(t, 65, 0.3, { peak: 0.09, a: 0.012, f2: 35 });
  for (let i = 0; i < 5; i++) {
    v.noise(t + 0.15 + v.random() * 0.45, 0.02, { from: 1600, to: 900, type: "bandpass", q: 4, peak: 0.025, a: 0.004 });
  }
};

const BASE_SOUNDS: Record<Exclude<SoundKind, "survey">, Record<SoundVariant, SoundFn>> = {
  production: {
    // Soft press: three muffled thumps with a faint metal tick, a breath of air at the end
    A: (v, t) => {
      for (let i = 0; i < 3; i++) {
        const x = t + i * 0.24;
        v.tone(x, 95, 0.2, { peak: 0.1, a: 0.012, f2: 60 });
        v.noise(x, 0.07, { from: 700, to: 250, peak: 0.05, a: 0.008 });
        v.metal(x + 0.01, 420, 0.18, 0.025);
      }
      v.noise(t + 0.75, 0.35, { from: 1800, to: 900, type: "bandpass", q: 0.8, peak: 0.025, a: 0.06 });
    },
    // Assembly line: low hum, soft conveyor ticks, a small glass-like ding
    B: (v, t) => {
      v.tone(t, 65, 1.1, { type: "triangle", peak: 0.04, a: 0.25, lp: 220 });
      for (let i = 0; i < 6; i++) {
        v.noise(t + 0.12 + i * 0.11, 0.025, { from: 1500, to: 1000, type: "bandpass", q: 6, peak: 0.05, a: 0.004 });
      }
      v.tone(t + 0.85, 1047, 0.6, { peak: 0.035, a: 0.008 });
      v.tone(t + 0.85, 2093, 0.3, { peak: 0.008, a: 0.008 });
    },
  },
  scan: {
    A: (v, t) => {
      v.tone(t, 880, 1.1, { peak: 0.06, a: 0.04, f2: 860 });
      v.tone(t + 0.45, 880, 0.9, { peak: 0.02, a: 0.04, f2: 860 });
    },
    B: (v, t) => {
      v.tone(t, 440, 0.9, { type: "triangle", peak: 0.04, a: 0.25, f2: 990, lp: 1800 });
      v.tone(t + 0.75, 990, 1, { peak: 0.025, a: 0.05 });
    },
  },
  launch: {
    A: (v, t) => {
      v.noise(t, 1.1, { from: 200, to: 900, type: "bandpass", q: 1, peak: 0.07, a: 0.35 });
      v.tone(t, 70, 1.1, { type: "triangle", peak: 0.04, f2: 110, a: 0.35 });
    },
    B: (v, t) => {
      v.tone(t, 200, 0.6, { peak: 0.07, a: 0.08, f2: 700 });
      v.tone(t + 0.04, 300, 0.6, { peak: 0.025, a: 0.08, f2: 1050 });
    },
  },
  laser: { A: laserA, B: laserB },
  boom: { A: boomA, B: boomB },
  skirmish: {
    A: (v, t) => {
      laserA(v, t, 2);
      laserA(v, t + 0.06, 2);
      boomA(v, t + 0.35, 0.5);
    },
    B: (v, t) => {
      v.tone(t, 600, 0.7, { peak: 0.035, a: 0.2, f2: 250 });
      v.noise(t, 0.7, { from: 1500, to: 400, type: "bandpass", q: 1.5, peak: 0.04, a: 0.25 });
      laserA(v, t + 0.25, 2);
    },
  },
  captured: {
    A: (v, t) => {
      [392, 494, 587].forEach((f, i) => v.tone(t + i * 0.1, f, 0.6, { type: "triangle", peak: 0.05, a: 0.015 }));
      v.tone(t + 0.3, 784, 0.8, { peak: 0.04, a: 0.02 });
    },
    B: (v, t) => {
      for (let i = 0; i < 4; i++) v.noise(t + i * 0.07, 0.05, { from: 500, to: 200, peak: 0.05, a: 0.006 });
      v.tone(t + 0.35, 523, 0.3, { type: "triangle", peak: 0.045, a: 0.02 });
      v.tone(t + 0.6, 784, 0.8, { type: "triangle", peak: 0.045, a: 0.02 });
      v.tone(t + 0.6, 392, 0.8, { peak: 0.03, a: 0.02 });
    },
  },
  lost: {
    A: (v, t) => {
      [440, 392, 330].forEach((f, i) => v.tone(t + i * 0.18, f, 0.45, { type: "triangle", peak: 0.045, a: 0.015 }));
    },
    B: (v, t) => {
      for (let i = 0; i < 2; i++) {
        v.tone(t + i * 0.4, 587, 0.18, { peak: 0.03, a: 0.015 });
        v.tone(t + i * 0.4 + 0.2, 494, 0.22, { peak: 0.03, a: 0.015 });
      }
    },
  },
  defended: {
    A: (v, t) => {
      v.tone(t, 220, 0.6, { peak: 0.05, a: 0.1 });
      v.tone(t, 330, 0.6, { peak: 0.025, a: 0.1 });
      v.tone(t + 0.35, 659, 0.5, { type: "triangle", peak: 0.04, a: 0.015 });
    },
    B: (v, t) => {
      v.tone(t, 150, 0.9, { type: "triangle", peak: 0.035, a: 0.12, lp: 500 });
      for (const d of [0.1, 0.3]) v.tone(t + d, 1200, 0.12, { peak: 0.02, a: 0.006, f2: 700 });
      v.tone(t + 0.7, 587, 0.6, { type: "triangle", peak: 0.04, a: 0.02 });
    },
  },
  siege: {
    A: (v, t) => {
      for (const d of [0, 0.25]) {
        v.tone(t + d, 70, 0.25, { peak: 0.12, a: 0.012, f2: 45 });
        v.noise(t + d, 0.08, { from: 400, to: 150, peak: 0.03, a: 0.008 });
      }
    },
    B: (v, t) => {
      v.tone(t, 55, 1.1, { peak: 0.08, a: 0.3 });
      for (let i = 0; i < 3; i++) {
        v.noise(t + 0.15 + i * 0.32, 0.02, { from: 1800, to: 1200, type: "bandpass", q: 8, peak: 0.035, a: 0.003 });
      }
    },
  },
  retreat: {
    A: (v, t) => {
      v.noise(t, 0.55, { from: 1400, to: 250, type: "bandpass", q: 1.5, peak: 0.06, a: 0.05 });
      v.tone(t, 440, 0.45, { type: "triangle", peak: 0.02, f2: 180 });
    },
    B: (v, t) => {
      v.tone(t, 392, 0.35, { type: "triangle", peak: 0.04, a: 0.02 });
      v.tone(t + 0.35, 294, 0.6, { type: "triangle", peak: 0.04, a: 0.02 });
      v.noise(t + 0.3, 0.6, { from: 900, to: 200, type: "bandpass", q: 1, peak: 0.04, a: 0.1 });
    },
  },
  bell: {
    A: (v, t) => {
      [1, 2.76, 5.4].forEach((m, i) => v.tone(t, 330 * m, 1.4 - i * 0.4, { peak: 0.045 / (i + 1.5), a: 0.008 }));
    },
    B: (v, t) => {
      [262, 330, 392, 494].forEach((f, i) => v.tone(t + i * 0.03, f, 1.6, { type: "triangle", peak: 0.022, a: 0.4 }));
    },
  },
  victory: {
    A: (v, t) => {
      [523, 659, 784, 1047].forEach((f, i) => v.tone(t + i * 0.15, f, 0.35, { type: "triangle", peak: 0.05, a: 0.015 }));
      [523, 659, 784].forEach((f) => v.tone(t + 0.65, f, 1.3, { type: "triangle", peak: 0.035, a: 0.05 }));
    },
    B: (v, t) => {
      [392, 523, 659, 784, 1047].forEach((f, i) => v.tone(t + i * 0.09, f, 0.8, { peak: 0.04, a: 0.015 }));
      v.tone(t + 0.55, 1568, 1.2, { peak: 0.015, a: 0.05 });
    },
  },
  defeat: {
    A: (v, t) => {
      [392, 349, 311, 262].forEach((f, i) => v.tone(t + i * 0.32, f, 0.6, { type: "triangle", peak: 0.04, a: 0.02 }));
      v.tone(t + 1.25, 131, 1.5, { peak: 0.05, a: 0.05 });
    },
    B: (v, t) => {
      v.tone(t, 330, 1.4, { type: "triangle", peak: 0.05, f2: 60, a: 0.03 });
      v.noise(t, 1.2, { from: 800, to: 80, peak: 0.03, a: 0.05 });
    },
  },
  click: {
    A: (v, t) => v.tone(t, 1400, 0.025, { peak: 0.012, a: 0.002 }),
    B: (v, t) => v.tone(t, 700, 0.05, { peak: 0.018, a: 0.004, f2: 820 }),
  },
  // Cards (gentle set): a soft paper swish when cards are drawn, n = cards (a few quick swishes)
  cardDraw: {
    A: (v, t, n = 1) => {
      for (let i = 0; i < Math.min(4, Math.max(1, n)); i++) {
        v.noise(t + i * 0.06, 0.09, { from: 3200, to: 1400, type: "bandpass", q: 1.2, peak: 0.022, a: 0.02 });
      }
    },
    B: (v, t) => v.noise(t, 0.16, { from: 2600, to: 900, type: "bandpass", q: 0.9, peak: 0.025, a: 0.03 }),
  },
  // A soft flip when a card is played: a short swish and a muted tap
  cardPlay: {
    A: (v, t) => {
      v.noise(t, 0.07, { from: 2400, to: 1200, type: "bandpass", q: 1.5, peak: 0.025, a: 0.01 });
      v.tone(t + 0.05, 320, 0.06, { type: "triangle", peak: 0.018, a: 0.004, lp: 1400 });
    },
    B: (v, t) => v.tone(t, 520, 0.08, { type: "triangle", peak: 0.02, a: 0.006, f2: 380, lp: 1600 }),
  },
};

/** Every kind's two variants; the Survey shares the scan's (it plays the other one, B). */
export const SOUNDS: Record<SoundKind, Record<SoundVariant, SoundFn>> = { ...BASE_SOUNDS, survey: BASE_SOUNDS.scan };
