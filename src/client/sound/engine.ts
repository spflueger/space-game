import type { SoundCue } from "./plan.js";
import {
  SOUND_REVERB,
  SOUND_VARIANTS,
  SOUNDS,
  type NoiseOptions,
  type SoundKind,
  type ToneOptions,
  type Voice,
} from "./variants.js";

/**
 * Web Audio playback of the game sounds (T101). The AudioContext is created on the first user
 * gesture (browsers refuse audio before one). Every failure is silent: no AudioContext (tests,
 * old browsers), a suspended context or a refused resume simply play nothing.
 */

export interface SoundVolumes {
  muted: boolean;
  /** 0..1 */
  master: number;
  /** 0..1, game event sounds */
  effects: number;
  /** 0..1, interface clicks */
  ui: number;
}

/**
 * Make-up gain of the effects and interface chain (as in the sampler): the gentle set is soft in
 * shape, this brings it to a normal listening level. It sits before the compressor, so the
 * compressor still catches the peaks.
 */
export const FX_GAIN = 3.5;

/** Cutoff of the soft lowpass on the whole output */
export const OUTPUT_LOWPASS_HZ = 4500;

/** Reverb send level for a kind's reverb amount of 1 (the sampler's default slider) */
const REVERB_LEVEL = 0.78;

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  fx: GainNode;
  ui: GainNode;
  verb: ConvolverNode;
  noise: AudioBuffer;
}

export class SoundEngine {
  private graph: Graph | null = null;
  private volumes: SoundVolumes = { muted: false, master: 0.7, effects: 0.8, ui: 0.5 };

  /** Creates or resumes the AudioContext; call from a user gesture. */
  unlock(): void {
    try {
      const g = this.ensure();
      if (g && g.ctx.state === "suspended") void g.ctx.resume().catch(() => undefined);
    } catch {
      // No audio
    }
  }

  setVolumes(volumes: SoundVolumes): void {
    this.volumes = volumes;
    this.applyVolumes();
  }

  /** Plays the cues of one round replay, starting now. */
  playPlan(cues: readonly SoundCue[]): void {
    if (this.volumes.muted || cues.length === 0) return;
    const g = this.ready();
    if (!g) return;
    const now = g.ctx.currentTime + 0.03;
    for (const cue of cues) this.play(g, cue.kind, now + cue.atMs / 1000, cue.n, g.fx);
  }

  /** A quiet interface click (queue / remove an order, end turn). */
  click(): void {
    if (this.volumes.muted) return;
    const g = this.ready();
    if (!g) return;
    this.play(g, "click", g.ctx.currentTime + 0.01, undefined, g.ui);
  }

  private ready(): Graph | null {
    try {
      const g = this.graph;
      if (!g || g.ctx.state !== "running") return null;
      return g;
    } catch {
      return null;
    }
  }

  private ensure(): Graph | null {
    if (this.graph) return this.graph;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.connect(ctx.destination);
    // A soft lowpass at the very end takes the edge off every sound (gentle set)
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = OUTPUT_LOWPASS_HZ;
    soft.connect(master);
    const comp = ctx.createDynamicsCompressor();
    comp.connect(soft);
    const fx = ctx.createGain();
    fx.connect(comp);
    const ui = ctx.createGain();
    ui.connect(comp);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Reverb: a convolver fed with a generated, decaying stereo noise tail
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    verb.connect(fx);

    this.graph = { ctx, master, fx, ui, verb, noise };
    this.applyVolumes();
    return this.graph;
  }

  private applyVolumes(): void {
    const g = this.graph;
    if (!g) return;
    const v = this.volumes;
    g.master.gain.value = v.muted ? 0 : v.master;
    g.fx.gain.value = v.effects * FX_GAIN;
    g.ui.gain.value = v.ui * FX_GAIN;
  }

  private play(g: Graph, kind: SoundKind, t: number, n: number | undefined, out: GainNode): void {
    try {
      const variant = SOUND_VARIANTS[kind];
      const bus = g.ctx.createGain();
      bus.connect(out);
      const wet = SOUND_REVERB[kind][variant];
      if (wet > 0) {
        const send = g.ctx.createGain();
        send.gain.value = wet * REVERB_LEVEL;
        bus.connect(send);
        send.connect(g.verb);
      }
      SOUNDS[kind][variant](voice(g, bus), t, n);
    } catch {
      // A broken sound never breaks the game
    }
  }
}

/** Attack to `peak`, then a smooth exponential tail over about `dur` seconds. */
function envelope(param: AudioParam, t: number, a: number, peak: number, dur: number): void {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + a);
  param.setTargetAtTime(0.0001, t + a, Math.max(0.015, (dur - a) / 3.5));
}

function voice(g: Graph, bus: GainNode): Voice {
  const { ctx } = g;
  const tone = (t: number, f: number, dur: number, o: ToneOptions = {}): void => {
    const { type = "sine", peak = 0.25, a = 0.01, f2, lp = 0 } = o;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t + dur);
    let node: AudioNode = osc;
    if (lp) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lp;
      osc.connect(filter);
      node = filter;
    }
    envelope(gain.gain, t, a, peak, dur);
    node.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur * 1.6 + 0.1);
  };
  const noise = (t: number, dur: number, o: NoiseOptions = {}): void => {
    const { peak = 0.4, from = 2000, to = 100, type = "lowpass", q = 1, a = 0.005, drive = 0 } = o;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = g.noise;
    src.loop = true;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    let node: AudioNode = filter;
    if (drive) {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 128 - 1) * drive);
      shaper.curve = curve;
      filter.connect(shaper);
      node = shaper;
    }
    envelope(gain.gain, t, a, peak, dur);
    src.connect(filter);
    node.connect(gain);
    gain.connect(bus);
    src.start(t, Math.random());
    src.stop(t + dur * 1.6 + 0.1);
  };
  const metal = (t: number, base: number, dur: number, peak: number): void => {
    [1, 2.41, 3.87, 5.3].forEach((m, i) => tone(t, base * m, dur / (1 + i * 0.6), { peak: peak / (i + 1.5) }));
  };
  return { tone, noise, metal, random: Math.random };
}

/** The one engine of the page */
export const soundEngine = new SoundEngine();
