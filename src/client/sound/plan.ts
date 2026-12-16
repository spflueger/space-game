import type { TurnEvent } from "../../types.js";
import { REPLAY_TIMING } from "../feedback.js";
import type { SoundKind } from "./variants.js";

/**
 * The sounds of one round replay (T101). Owner decision: at most ONE sound per kind and round,
 * however many events of that kind there are, so a busy round stays listenable:
 * - one production sound if the viewer generated anywhere (manual or auto Generate),
 * - one scan, one survey (Deep Space), one fleet launch, one retreat (the viewer's own actions),
 * - one battle sound for all battles the viewer fought (attacker or defender), growing with
 *   their number, one space skirmish, one "siege continues",
 * - then ONE result sting from the viewer's point of view: captured > defended > lost,
 * - then the round bell, or on game over the viewer's victory or defeat sting.
 * Times follow the replay phases (REPLAY_TIMING): actions while the ships fly, the result when
 * the labels appear.
 */

export interface SoundCue {
  kind: SoundKind;
  /** Start in ms after the replay starts */
  atMs: number;
  /** Intensity for kinds that scale (laser count, explosion size) */
  n?: number;
}

/** Battles above this count sound the same */
export const MAX_BATTLE_INTENSITY = 5;
/** Most shots in one laser volley, and the largest explosion size */
export const MAX_LASER_SHOTS = 6;
export const MAX_BOOM_SIZE = 1.2;

/** Start times (ms) within the replay */
export const SOUND_TIMES = {
  launch: 0,
  retreat: 150,
  production: 250,
  scan: 550,
  skirmish: 300,
  battle: REPLAY_TIMING.flightMs,
  siege: REPLAY_TIMING.actionMs - 600,
  result: REPLAY_TIMING.actionMs,
  bell: REPLAY_TIMING.actionMs + 1500,
} as const;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

function involves(e: TurnEvent, viewerId: string): boolean {
  if (e.playerId === viewerId) return true;
  const visibleTo = e.data?.visibleTo;
  return Array.isArray(visibleTo) && visibleTo.includes(viewerId);
}

export function buildRoundSoundPlan(events: readonly TurnEvent[], round: number, viewerId: string): SoundCue[] {
  const roundEvents = events.filter((e) => e.round === round);
  let production = false;
  let scan = false;
  let survey = false;
  let launch = false;
  let retreat = false;
  let skirmish = false;
  let siege = false;
  let battles = 0;
  let captured = false;
  let defended = false;
  let lost = false;
  let gameOver: "victory" | "defeat" | null = null;

  for (const e of roundEvents) {
    const own = e.playerId === viewerId;
    switch (e.type) {
      case "GENERATE_APPLIED":
        if (own) production = true;
        break;
      case "SCAN_PERFORMED":
        if (own) scan = true;
        break;
      case "SURVEY":
        if (own) survey = true;
        break;
      case "FLEET_DEPARTED":
        if (own) launch = true;
        break;
      case "RETREAT":
        if (own) retreat = true;
        break;
      case "SPACE_SKIRMISH":
        if (involves(e, viewerId)) skirmish = true;
        break;
      case "SIEGE_CONTINUES":
        if (involves(e, viewerId) || str(e.data?.ownerId) === viewerId) siege = true;
        break;
      case "BATTLE_RESOLVED": {
        const attackerId = str(e.data?.attackerId) ?? e.playerId ?? null;
        const defenderId = str(e.data?.defenderId);
        if (attackerId !== viewerId && defenderId !== viewerId) break;
        battles++;
        if (defenderId === viewerId && e.data?.winnerSide === "defender") defended = true;
        break;
      }
      case "PLANET_CONQUERED": {
        const previousOwnerId = str(e.data?.previousOwnerId);
        if (own) captured = true;
        else if (previousOwnerId === viewerId) lost = true;
        break;
      }
      case "PLANET_NEUTRALIZED":
        if (str(e.data?.previousOwnerId) === viewerId) lost = true;
        break;
      case "PLAYER_ELIMINATED":
        if (own) gameOver = "defeat";
        break;
      case "GAME_OVER": {
        const winnerId = str(e.data?.winnerId);
        if (winnerId === viewerId) gameOver = "victory";
        else if (gameOver === null) gameOver = "defeat";
        break;
      }
      default:
        break;
    }
  }

  const cues: SoundCue[] = [];
  if (launch) cues.push({ kind: "launch", atMs: SOUND_TIMES.launch });
  if (retreat) cues.push({ kind: "retreat", atMs: SOUND_TIMES.retreat });
  if (production) cues.push({ kind: "production", atMs: SOUND_TIMES.production });
  if (skirmish) cues.push({ kind: "skirmish", atMs: SOUND_TIMES.skirmish });
  if (scan) cues.push({ kind: "scan", atMs: SOUND_TIMES.scan });
  // Deep Space (DDR-010): the Survey has its own sound, after the scan's
  if (survey) cues.push({ kind: "survey", atMs: SOUND_TIMES.scan + (scan ? 450 : 0) });
  if (battles > 0) {
    const n = Math.min(battles, MAX_BATTLE_INTENSITY);
    // More battles: a few more shots, a second volley and a slightly bigger explosion. Capped as
    // in the sampler's busy round (6 + 5 shots, explosion size 1.2) so even 5 battles stay gentle.
    cues.push({ kind: "laser", atMs: SOUND_TIMES.battle, n: Math.min(MAX_LASER_SHOTS, 2 + n) });
    if (n >= 2) cues.push({ kind: "laser", atMs: SOUND_TIMES.battle + 70, n: Math.min(MAX_LASER_SHOTS - 1, 1 + n) });
    cues.push({ kind: "boom", atMs: SOUND_TIMES.battle + 550, n: Math.min(MAX_BOOM_SIZE, 0.8 + n * 0.08) });
    if (n >= 3) cues.push({ kind: "boom", atMs: SOUND_TIMES.battle + 800, n: 0.6 });
  }
  if (siege) cues.push({ kind: "siege", atMs: SOUND_TIMES.siege });
  const result: SoundKind | null = captured ? "captured" : defended ? "defended" : lost ? "lost" : null;
  if (result) cues.push({ kind: result, atMs: SOUND_TIMES.result });
  if (gameOver) cues.push({ kind: gameOver, atMs: SOUND_TIMES.bell });
  else cues.push({ kind: "bell", atMs: SOUND_TIMES.bell });
  return cues;
}
