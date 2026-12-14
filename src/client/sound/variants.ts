/**
 * Game sounds (T101): every sound is synthesized with the Web Audio API, no audio files.
 * Each kind has two variants, A and B, ported from the sound sampler the owner listened to.
 * `SOUND_VARIANTS` picks the variant per kind: change one letter there to switch a sound.
 */

export type SoundKind =
  | "production"
  | "scan"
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
  | "click";

export type SoundVariant = "A" | "B";

/** The variant played for each kind. Defaults until the owner picks: A, fleet launch B. */
export const SOUND_VARIANTS: Record<SoundKind, SoundVariant> = {
  production: "A",
  scan: "A",
  launch: "B",
  laser: "A",
  boom: "A",
  skirmish: "A",
  captured: "A",
  lost: "A",
  defended: "A",
  siege: "A",
  retreat: "A",
  bell: "A",
  victory: "A",
  defeat: "A",
  click: "A",
};

/**
 * Reverb send per kind and variant (0 = dry), as in the sampler: production, lasers and clicks
 * stay dry, scan, bell and fanfares ring out.
 */
export const SOUND_REVERB: Record<SoundKind, Record<SoundVariant, number>> = {
  production: { A: 0, B: 0.08 },
  scan: { A: 0.7, B: 0.5 },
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

const laserA: SoundFn = (v, t, n = 4) => {
  for (let i = 0; i < n; i++) v.tone(t + i * 0.11, 1500 - i * 90, 0.13, { type: "square", peak: 0.08, f2: 220 });
};
const laserB: SoundFn = (v, t, n = 3) => {
  for (let i = 0; i < n; i++) {
    const x = t + i * 0.19;
    v.tone(x, 320, 0.3, { type: "sawtooth", peak: 0.2, f2: 70, lp: 1400 });
    v.noise(x, 0.2, { from: 1800, to: 300, peak: 0.25 });
  }
};
const boomA: SoundFn = (v, t, big = 1) => {
  v.noise(t, 0.8 * big, { from: 1400, to: 60, peak: 0.6 * big });
  v.tone(t, 95, 0.5 * big, { peak: 0.5 * big, f2: 38 });
};
const boomB: SoundFn = (v, t) => {
  v.noise(t, 0.35, { from: 5000, to: 200, peak: 0.55, drive: 6 });
  v.tone(t, 70, 0.3, { peak: 0.45, f2: 35 });
  for (let i = 0; i < 7; i++) {
    v.noise(t + 0.15 + v.random() * 0.5, 0.025, { from: 4000, to: 2000, type: "bandpass", q: 5, peak: 0.2 });
  }
};

export const SOUNDS: Record<SoundKind, Record<SoundVariant, SoundFn>> = {
  production: {
    // Stamping press: three heavy press hits and a pneumatic hiss
    A: (v, t) => {
      for (let i = 0; i < 3; i++) {
        const x = t + i * 0.26;
        v.tone(x, 120, 0.22, { peak: 0.45, f2: 55 });
        v.noise(x, 0.09, { from: 2600, to: 700, type: "bandpass", q: 4, peak: 0.55 });
        v.metal(x + 0.01, 310, 0.35, 0.18);
      }
      v.noise(t + 0.82, 0.45, { from: 6000, to: 2500, type: "highpass", peak: 0.16, a: 0.03 });
    },
    // Assembly line: motor hum, conveyor ratchet, finished-part ding
    B: (v, t) => {
      v.tone(t, 55, 1.3, { type: "sawtooth", peak: 0.12, a: 0.2, lp: 260 });
      v.tone(t, 110, 1.3, { type: "square", peak: 0.03, a: 0.2, lp: 400 });
      for (let i = 0; i < 8; i++) {
        v.noise(t + 0.12 + i * 0.1, 0.03, { from: 3500, to: 1800, type: "bandpass", q: 8, peak: 0.35 });
      }
      v.metal(t + 1.0, 880, 0.8, 0.22);
    },
  },
  scan: {
    A: (v, t) => {
      v.tone(t, 1250, 1.4, { peak: 0.2, a: 0.02, f2: 1180 });
      v.tone(t, 1875, 0.9, { peak: 0.04, a: 0.02 });
      v.tone(t + 0.45, 1250, 1.2, { peak: 0.07, a: 0.02, f2: 1180 });
    },
    B: (v, t) => {
      v.tone(t, 500, 1.1, { type: "triangle", peak: 0.12, a: 0.25, f2: 1600 });
      v.noise(t, 1.1, { from: 400, to: 3000, type: "bandpass", q: 6, peak: 0.12, a: 0.3 });
      v.tone(t + 0.9, 1600, 1.4, { peak: 0.06, a: 0.05 });
    },
  },
  launch: {
    A: (v, t) => {
      v.noise(t, 1.4, { from: 250, to: 1800, type: "bandpass", q: 1.5, peak: 0.35, a: 0.35 });
      v.tone(t, 60, 1.5, { type: "sawtooth", peak: 0.05, f2: 110, a: 0.4, lp: 500 });
    },
    B: (v, t) => {
      v.tone(t, 180, 0.9, { peak: 0.22, a: 0.15, f2: 900 });
      v.tone(t + 0.05, 270, 0.9, { peak: 0.08, a: 0.15, f2: 1350 });
      v.noise(t + 0.1, 0.9, { from: 3000, to: 400, type: "highpass", peak: 0.08, a: 0.1 });
    },
  },
  laser: { A: laserA, B: laserB },
  boom: { A: boomA, B: boomB },
  skirmish: {
    A: (v, t) => {
      laserA(v, t, 3);
      laserA(v, t + 0.05, 3);
      boomA(v, t + 0.38, 0.6);
    },
    B: (v, t) => {
      v.tone(t, 900, 0.8, { peak: 0.12, a: 0.2, f2: 250 });
      v.noise(t, 0.8, { from: 4000, to: 500, type: "bandpass", q: 2, peak: 0.18, a: 0.25 });
      laserA(v, t + 0.25, 3);
    },
  },
  captured: {
    A: (v, t) => {
      [392, 523, 659].forEach((f, i) => v.tone(t + i * 0.09, f, 0.5, { type: "sawtooth", peak: 0.07, lp: 2500 }));
      v.tone(t + 0.27, 784, 0.7, { type: "triangle", peak: 0.2 });
    },
    B: (v, t) => {
      for (let i = 0; i < 6; i++) v.noise(t + i * 0.06, 0.06, { from: 900, to: 300, peak: 0.3 });
      v.tone(t + 0.4, 523, 0.25, { type: "sawtooth", peak: 0.09, lp: 2000 });
      v.tone(t + 0.62, 784, 0.8, { type: "sawtooth", peak: 0.1, lp: 2200 });
      v.tone(t + 0.62, 392, 0.8, { type: "triangle", peak: 0.12 });
    },
  },
  lost: {
    A: (v, t) => {
      [440, 370, 311].forEach((f, i) => v.tone(t + i * 0.16, f, 0.4, { type: "sawtooth", peak: 0.07, lp: 2000 }));
    },
    B: (v, t) => {
      for (let i = 0; i < 3; i++) {
        v.tone(t + i * 0.36, 660, 0.17, { type: "square", peak: 0.05, lp: 1800 });
        v.tone(t + i * 0.36 + 0.18, 520, 0.17, { type: "square", peak: 0.05, lp: 1800 });
      }
    },
  },
  defended: {
    A: (v, t) => {
      v.tone(t, 220, 0.6, { peak: 0.15, a: 0.08 });
      v.tone(t, 330, 0.6, { peak: 0.08, a: 0.08 });
      v.tone(t + 0.35, 880, 0.5, { type: "triangle", peak: 0.12 });
    },
    B: (v, t) => {
      v.tone(t, 140, 1.2, { type: "sawtooth", peak: 0.06, a: 0.1, lp: 600 });
      for (const d of [0.1, 0.3, 0.45]) {
        v.tone(t + d, 2400, 0.12, { peak: 0.1, f2: 900 });
        v.noise(t + d, 0.08, { from: 6000, to: 3000, type: "highpass", peak: 0.12 });
      }
      v.tone(t + 0.8, 660, 0.6, { type: "triangle", peak: 0.12 });
    },
  },
  siege: {
    A: (v, t) => {
      for (const d of [0, 0.22]) {
        v.tone(t + d, 80, 0.25, { peak: 0.5, f2: 45 });
        v.noise(t + d, 0.12, { from: 800, to: 200, peak: 0.15 });
      }
    },
    B: (v, t) => {
      v.tone(t, 48, 1.4, { peak: 0.35, a: 0.3 });
      for (let i = 0; i < 4; i++) {
        v.noise(t + 0.1 + i * 0.3, 0.03, { from: 5000, to: 3000, type: "bandpass", q: 10, peak: 0.25 });
      }
    },
  },
  retreat: {
    A: (v, t) => {
      v.noise(t, 0.6, { from: 2500, to: 250, type: "bandpass", q: 2, peak: 0.45, a: 0.02 });
      v.tone(t, 600, 0.5, { type: "sawtooth", peak: 0.04, f2: 150, lp: 1500 });
    },
    B: (v, t) => {
      v.tone(t, 392, 0.35, { type: "sawtooth", peak: 0.08, lp: 1600 });
      v.tone(t + 0.35, 294, 0.6, { type: "sawtooth", peak: 0.08, lp: 1400 });
      v.noise(t + 0.3, 0.7, { from: 1500, to: 200, type: "bandpass", q: 1.5, peak: 0.25, a: 0.1 });
    },
  },
  bell: {
    A: (v, t) => {
      [1, 2.76, 5.4].forEach((m, i) => v.tone(t, 440 * m, 1.6 - i * 0.4, { peak: 0.14 / (i + 1) }));
    },
    B: (v, t) => {
      [262, 330, 392, 494].forEach((f, i) => v.tone(t + i * 0.03, f, 1.8, { type: "triangle", peak: 0.07, a: 0.45 }));
    },
  },
  victory: {
    A: (v, t) => {
      [523, 659, 784, 1047].forEach((f, i) => {
        v.tone(t + i * 0.14, f, 0.3, { type: "sawtooth", peak: 0.06, lp: 3000 });
        v.tone(t + i * 0.14, f, 0.3, { type: "triangle", peak: 0.12 });
      });
      [523, 659, 784].forEach((f) => v.tone(t + 0.6, f, 1.4, { type: "triangle", peak: 0.12, a: 0.03 }));
    },
    B: (v, t) => {
      [392, 523, 659, 784, 1047, 1319].forEach((f, i) => v.tone(t + i * 0.08, f, 0.9, { type: "triangle", peak: 0.1 }));
      [1568, 2093].forEach((f, i) => v.tone(t + 0.55 + i * 0.1, f, 1.4, { peak: 0.05, a: 0.05 }));
    },
  },
  defeat: {
    A: (v, t) => {
      [392, 349, 311, 262].forEach((f, i) => v.tone(t + i * 0.3, f, 0.6, { type: "sawtooth", peak: 0.06, lp: 1800 }));
      v.tone(t + 1.2, 131, 1.8, { type: "triangle", peak: 0.2, f2: 110 });
    },
    B: (v, t) => {
      v.tone(t, 440, 1.6, { type: "sawtooth", peak: 0.12, f2: 40, lp: 1200 });
      v.noise(t, 1.4, { from: 3000, to: 100, peak: 0.12 });
      for (let i = 0; i < 5; i++) {
        v.noise(t + 0.9 + i * 0.12, 0.02, { from: 4000, to: 2000, type: "bandpass", q: 6, peak: 0.15 });
      }
    },
  },
  click: {
    A: (v, t) => v.tone(t, 1800, 0.04, { type: "square", peak: 0.05 }),
    B: (v, t) => v.tone(t, 900, 0.08, { peak: 0.12, f2: 1100 }),
  },
};
