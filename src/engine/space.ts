import type { CombatModel } from "../config.js";
import type { Fleet, Point, Route } from "../types.js";
import type { Rng } from "../utils/prng.js";
import { duelExchange } from "./siege.js";

/**
 * Space skirmishes between crossing fleets (DDR-003 §10, `crossingFleets: "skirmish"`).
 * Fleets of different players on the same route in opposite directions meet in space during the
 * movement step, before any planet battle. Pure: returns new fleets and uses the seeded rng only,
 * and only when a skirmish happens (so games without one keep their dice).
 */

export interface SkirmishOptions {
  combatModel: CombatModel;
  dieSides: number;
  /** Exchanges per skirmish; 0 = until one side is gone */
  exchangesPerRound: number;
  /** Duel model: most enemy units one unit faces (DDR-008 §1, default 2); ties stay 50/50 in space */
  duelMaxRatio?: number;
}

type SkirmishRng = Pick<Rng, "next" | "int" | "rollDie">;

export interface SkirmishSide {
  playerId: string;
  /** Planet the group flies from and to */
  from: string;
  to: string;
  /** Units at the start of the skirmish */
  forces: number;
  losses: number;
}

export interface Skirmish {
  /** The side flying from the planet with the lower id */
  a: SkirmishSide;
  b: SkirmishSide;
  exchanges: number;
}

/** Hard stop for "until one side is gone": ties that hit neither side can repeat. */
const MAX_EXCHANGES = 10_000;

/**
 * One Risk exchange in space: no defender, so each side rolls up to 2 d6, the highest dice are
 * compared in pairs and a tie hits both or neither (50/50), like the Duel model.
 */
export function spaceRiskExchange(
  a: number,
  b: number,
  rng: SkirmishRng
): { aLosses: number; bLosses: number } {
  const roll = (n: number) =>
    Array.from({ length: Math.min(2, n) }, () => rng.rollDie()).sort((x, y) => y - x);
  const aDice = roll(a);
  const bDice = roll(b);
  let aLosses = 0;
  let bLosses = 0;
  for (let i = 0; i < Math.min(aDice.length, bDice.length); i++) {
    if (aDice[i]! > bDice[i]!) bLosses++;
    else if (bDice[i]! > aDice[i]!) aLosses++;
    else if (rng.next() < 0.5) {
      aLosses++;
      bLosses++;
    }
  }
  return { aLosses, bLosses };
}

/** Fights one skirmish between two groups, returns the losses of each side and the exchanges. */
export function fightSkirmish(
  a: number,
  b: number,
  options: SkirmishOptions,
  rng: SkirmishRng
): { aLosses: number; bLosses: number; exchanges: number } {
  const limit = options.exchangesPerRound > 0 ? options.exchangesPerRound : MAX_EXCHANGES;
  let aLeft = a;
  let bLeft = b;
  let exchanges = 0;
  while (aLeft > 0 && bLeft > 0 && exchanges < limit) {
    if (options.combatModel === "duel") {
      // duelExchange is symmetric apart from its names: the bigger side gets the 2 vs 1 duels
      const res = duelExchange(aLeft, bLeft, options.dieSides, rng, false, { maxRatio: options.duelMaxRatio });
      aLeft -= res.attackerLosses;
      bLeft -= res.defenderLosses;
    } else {
      const res = spaceRiskExchange(aLeft, bLeft, rng);
      aLeft -= res.aLosses;
      bLeft -= res.bLosses;
    }
    exchanges++;
  }
  return { aLosses: a - Math.max(0, aLeft), bLosses: b - Math.max(0, bLeft), exchanges };
}

interface Group {
  key: string;
  ownerId: string;
  from: string;
  to: string;
  /** Position on the route in "forward" coordinates (0 = the planet with the lower id) */
  position: number;
  fleets: Fleet[];
}

function groupForces(g: Group): number {
  return g.fleets.reduce((sum, f) => sum + f.forces, 0);
}

/** Takes `losses` units from a group's fleets, biggest fleet first (ties by id). */
function applyLosses(g: Group, losses: number): void {
  let left = losses;
  const order = [...g.fleets].sort((x, y) => y.forces - x.forces || x.id.localeCompare(y.id));
  for (const f of order) {
    if (left <= 0) break;
    const take = Math.min(f.forces, left);
    f.forces -= take;
    left -= take;
  }
}

/**
 * Resolves every skirmish of this round's movement step, before the fleets advance.
 *
 * - A fleet's position on its route counts from the planet with the lower id; a fleet flying
 *   that way moves +1 per round, the other way −1. Two fleets meet this round when they are
 *   still apart before the move and have met or passed each other after it.
 * - Fleets of one player at the same place flying the same way form one group.
 * - Groups of different players that meet fight, pair by pair in a fixed order. A group that
 *   fought keeps fighting the next pair with its survivors.
 * - Fleets that lose all units are removed; the survivors fly on.
 * - A Stealth fleet (DDR-009 §2) takes part in no skirmish: it neither fights nor blocks others.
 */
export function resolveCrossingSkirmishes(
  fleets: readonly Fleet[],
  routes: readonly Route[],
  options: SkirmishOptions,
  rng: SkirmishRng
): { fleets: Fleet[]; skirmishes: Skirmish[] } {
  const copies = fleets.map((f) => ({ ...f }));
  const lengths: Record<string, number> = {};
  for (const r of routes) lengths[`${r.from}-->${r.to}`] = r.distance;

  const groups = new Map<string, Group>();
  for (const f of copies) {
    if (f.forces <= 0 || f.stealth) continue;
    const length = lengths[`${f.from}-->${f.to}`] ?? f.remainingDistance;
    const forward = f.from < f.to;
    const position = forward ? length - f.remainingDistance : f.remainingDistance;
    const route = forward ? `${f.from}|${f.to}` : `${f.to}|${f.from}`;
    const key = `${route}|${forward ? "+" : "-"}|${position}|${f.ownerId}`;
    const g = groups.get(key);
    if (g) g.fleets.push(f);
    else groups.set(key, { key, ownerId: f.ownerId, from: f.from, to: f.to, position, fleets: [f] });
  }

  const forward = [...groups.values()].filter((g) => g.from < g.to).sort((x, y) => x.key.localeCompare(y.key));
  const backward = [...groups.values()].filter((g) => g.from > g.to).sort((x, y) => x.key.localeCompare(y.key));

  const skirmishes: Skirmish[] = [];
  for (const a of forward) {
    for (const b of backward) {
      if (a.ownerId === b.ownerId || a.from !== b.to || a.to !== b.from) continue;
      // a moves position → position+1, b moves position → position−1
      const gap = b.position - a.position;
      if (gap < 1 || gap > 2) continue;
      const aForces = groupForces(a);
      const bForces = groupForces(b);
      if (aForces <= 0 || bForces <= 0) continue;
      const res = fightSkirmish(aForces, bForces, options, rng);
      applyLosses(a, res.aLosses);
      applyLosses(b, res.bLosses);
      skirmishes.push({
        a: { playerId: a.ownerId, from: a.from, to: a.to, forces: aForces, losses: res.aLosses },
        b: { playerId: b.ownerId, from: b.from, to: b.to, forces: bForces, losses: res.bLosses },
        exchanges: res.exchanges,
      });
    }
  }

  return { fleets: copies.filter((f) => f.forces > 0), skirmishes };
}

/** A fleet's straight track during this round's movement (Deep Space, DDR-012 §4.6). */
export interface Track {
  fleet: Fleet;
  /** Position at the round start and at the end of the movement (equal for a waiting fleet) */
  from: Point;
  to: Point;
}

/** Two enemy fleets that met in open space this round, and what the fight did. */
export interface Encounter {
  a: Fleet;
  b: Fleet;
  /** Moment of the first contact in the round's movement, 0..1 */
  t: number;
  /** Where they met: the middle between the two fleets at that moment */
  at: Point;
  aForces: number;
  bForces: number;
  aLosses: number;
  bLosses: number;
  exchanges: number;
}

/**
 * The first moment t in [0, 1] when two points moving straight from `a.from` to `a.to` and from
 * `b.from` to `b.to` are at most `radius` apart, or null when they never are.
 */
export function firstContact(a: { from: Point; to: Point }, b: { from: Point; to: Point }, radius: number): number | null {
  // Relative position d(t) = d0 + v·t; solve |d(t)|² = r² for the first root in [0, 1]
  const d0x = a.from.x - b.from.x;
  const d0y = a.from.y - b.from.y;
  const vx = a.to.x - a.from.x - (b.to.x - b.from.x);
  const vy = a.to.y - a.from.y - (b.to.y - b.from.y);
  const r2 = radius * radius;
  const c = d0x * d0x + d0y * d0y - r2;
  if (c <= 1e-12) return 0;
  const qa = vx * vx + vy * vy;
  if (qa < 1e-18) return null;
  const qb = 2 * (d0x * vx + d0y * vy);
  const disc = qb * qb - 4 * qa * c;
  if (disc < 0) return null;
  const t = (-qb - Math.sqrt(disc)) / (2 * qa);
  return t >= 0 && t <= 1 ? t : null;
}

/**
 * Deep Space (DDR-012 §4.6, `crossingFleets: "skirmish"`): fleets of different players whose tracks
 * come within `radius` of each other during the movement fight, as lane skirmishes do. Pairs fight
 * one by one in the order of their first contact (ties by fleet ids); a fleet that is gone meets
 * nobody later, survivors fly on. Two fleets both on a lane are left to the lane rule. Losses are
 * applied to the given fleets (callers pass copies). Uses the rng only when a fight happens.
 */
export function resolveOpenSpaceEncounters(
  tracks: readonly Track[],
  radius: number,
  options: SkirmishOptions,
  rng: SkirmishRng
): Encounter[] {
  const pairs: Array<{ a: Track; b: Track; t: number }> = [];
  const sorted = [...tracks].sort((x, y) => x.fleet.id.localeCompare(y.fleet.id));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i]!;
      const b = sorted[j]!;
      if (a.fleet.ownerId === b.fleet.ownerId) continue;
      if (a.fleet.onLane && b.fleet.onLane) continue;
      const t = firstContact(a, b, radius);
      if (t !== null) pairs.push({ a, b, t });
    }
  }
  pairs.sort((x, y) => x.t - y.t || x.a.fleet.id.localeCompare(y.a.fleet.id) || x.b.fleet.id.localeCompare(y.b.fleet.id));
  const encounters: Encounter[] = [];
  const at = (tr: Track, t: number): Point => ({ x: tr.from.x + (tr.to.x - tr.from.x) * t, y: tr.from.y + (tr.to.y - tr.from.y) * t });
  for (const { a, b, t } of pairs) {
    const aForces = a.fleet.forces;
    const bForces = b.fleet.forces;
    if (aForces <= 0 || bForces <= 0) continue;
    const res = fightSkirmish(aForces, bForces, options, rng);
    a.fleet.forces -= res.aLosses;
    b.fleet.forces -= res.bLosses;
    const pa = at(a, t);
    const pb = at(b, t);
    encounters.push({
      a: a.fleet,
      b: b.fleet,
      t,
      at: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 },
      aForces,
      bForces,
      aLosses: res.aLosses,
      bLosses: res.bLosses,
      exchanges: res.exchanges,
    });
  }
  return encounters;
}
