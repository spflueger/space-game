import type { GameConfig } from "../config.js";
import type { Fleet, GameState, Planet, Point, Route, SpaceGeometry } from "../types.js";

/**
 * Deep Space mode (DDR-012): hidden planets, flights to any point, supplies. Pure helpers; the
 * round code (index.ts) calls them only while `config.deepSpace` is on and the state has `space`.
 */

/**
 * Default hit radius in distance units (lobby `hitRadius`, owner Q23 and 2026-12-16 "all ranges
 * in the same unit"): about 1.1 × the drawn planet on the generated maps (0.13–0.18 units).
 */
export const DEFAULT_HIT_RADIUS = 0.15;
/** Default of the lobby's `maxFlightRounds` (owner Q30): one round per order, 0 = no limit */
export const DEFAULT_MAX_FLIGHT_ROUNDS = 1;
/** A flight along a shown lane may take at least this many rounds (DDR-014 §4) */
export const LANE_MAX_FLIGHT_ROUNDS = 2;

/**
 * Rounds one flight may take: the room's `maxFlightRounds` (0 = no limit), raised to
 * LANE_MAX_FLIGHT_ROUNDS for a flight along a shown lane, so every link between galaxies can be
 * flown in one order (DDR-014 §4).
 */
export function flightLimit(max: number, onLane: boolean): number {
  if (max <= 0) return 0;
  return onLane ? Math.max(max, LANE_MAX_FLIGHT_ROUNDS) : max;
}
/**
 * Distance units one extra Scan step (Long-range Scanner, DDR-007 §3) adds to a Survey and a Scan
 * in Deep Space (DDR-012 §3)
 */
export const RANGE_PER_SCAN_STEP = 1;
/** Rounding slack for distances, so 1.0000001 units still take one round */
const EPS = 1e-9;

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return 0;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/** The distance unit (median route length), hit radius and map radius of a map (DDR-012 §2). */
export function spaceGeometry(
  planets: Readonly<Record<string, Planet>>,
  routes: readonly Route[],
  hitRadiusUnits = DEFAULT_HIT_RADIUS
): SpaceGeometry {
  const seen = new Set<string>();
  const lengths: number[] = [];
  for (const r of routes) {
    const key = r.from < r.to ? `${r.from}|${r.to}` : `${r.to}|${r.from}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const a = planets[r.from]?.position;
    const b = planets[r.to]?.position;
    if (a && b) lengths.push(distance(a, b));
  }
  let mapRadius = 0;
  for (const p of Object.values(planets)) {
    if (p.position) mapRadius = Math.max(mapRadius, distance(p.position, { x: 0.5, y: 0.5 }));
  }
  if (mapRadius <= 0) mapRadius = 0.5;
  const unit = median(lengths) || mapRadius / 3;
  return { unit, hitRadius: unit * hitRadiusUnits, mapRadius };
}

/** Distance in units (DDR-012 §2). */
export function units(d: number, geom: SpaceGeometry): number {
  return d / geom.unit;
}

/**
 * Rounds a flight of distance `d` takes (DDR-012 §2): to a planet the hit radius counts, so a
 * planet 1.1 units away is reached in one round; at least 1.
 */
export function flightRounds(d: number, geom: SpaceGeometry, toPlanet: boolean): number {
  const path = toPlanet ? Math.max(0, d - geom.hitRadius) : d;
  return Math.max(1, Math.ceil(path / geom.unit - EPS));
}

/**
 * Why a flight is longer than the room allows (DDR-012 §4, owner Q30), or null. `max` 0 = no limit.
 * Planet targets count the hit radius (flightRounds).
 */
export function flightTooLong(from: Point, to: Point, toPlanet: boolean, geom: SpaceGeometry, max: number): string | null {
  if (max <= 0) return null;
  const rounds = flightRounds(distance(from, to), geom, toPlanet);
  return rounds > max ? `Too far: ${rounds} rounds, at most ${max} round${max === 1 ? "" : "s"} per flight` : null;
}

/** The planet whose hit radius covers `point` (the nearest one), or null. */
export function planetAtPoint(planets: Readonly<Record<string, Planet>>, point: Point, geom: SpaceGeometry): string | null {
  let best: { id: string; d: number } | null = null;
  for (const p of Object.values(planets)) {
    if (!p.position) continue;
    const d = distance(p.position, point);
    if (d <= geom.hitRadius + EPS && (!best || d < best.d || (d === best.d && p.id < best.id))) best = { id: p.id, d };
  }
  return best?.id ?? null;
}

/** Planets within `range` of `centre` (by their centre), sorted by id. */
export function planetsWithin(planets: Readonly<Record<string, Planet>>, centre: Point, range: number): string[] {
  return Object.values(planets)
    .filter((p) => p.position && distance(p.position, centre) <= range + EPS)
    .map((p) => p.id)
    .sort();
}

/** The shortest distance from `p` to the segment `a`–`b` (a point when a equals b). */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return distance(p, a);
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return distance(p, { x: a.x + dx * t, y: a.y + dy * t });
}

/** Planets within `range` of the segment `a`–`b` (by their centre), sorted by id. */
export function planetsNearSegment(planets: Readonly<Record<string, Planet>>, a: Point, b: Point, range: number): string[] {
  return Object.values(planets)
    .filter((p) => p.position && distanceToSegment(p.position, a, b) <= range + EPS)
    .map((p) => p.id)
    .sort();
}

/** Whether a route links two planets (either direction). */
export function hasRoute(routes: readonly Route[], a: string, b: string): boolean {
  return routes.some((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));
}

/** Whether a point lies on the map (the normalized square). */
export function onMap(p: Point | undefined): p is Point {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

/** Where a fleet is now: on its way between fromPos and toPos, or at its point when stranded. */
export function fleetPosition(f: Fleet): Point | null {
  if (!f.fromPos || !f.toPos) return null;
  if (f.stranded) return { ...f.toPos };
  const total = Math.max(1, f.totalRounds ?? 1);
  const done = Math.min(1, Math.max(0, (total - f.remainingDistance) / total));
  return { x: f.fromPos.x + (f.toPos.x - f.fromPos.x) * done, y: f.fromPos.y + (f.toPos.y - f.fromPos.y) * done };
}

/** A new flight from `fromPos` to a planet or a point (DDR-012 §4). */
export function startFlight(
  base: Pick<Fleet, "id" | "ownerId" | "from" | "forces">,
  fromPos: Point,
  target: { planetId: string; pos: Point },
  geom: SpaceGeometry,
  supplyRounds: number,
  onLane: boolean,
  supplyLeft?: number
): Fleet {
  const rounds = flightRounds(distance(fromPos, target.pos), geom, target.planetId !== "");
  return {
    ...base,
    to: target.planetId,
    remainingDistance: rounds,
    fromPos: { ...fromPos },
    toPos: { ...target.pos },
    totalRounds: rounds,
    supply: supplyLeft ?? supplyRounds,
    ...(onLane ? { onLane: true } : {}),
  };
}

/**
 * Units a fleet of `n` loses in one round without supplies (DDR-012 §4): n − ⌊n × (1 − p)⌋, at
 * least 1 while p > 0; none at 0 %.
 */
export function attritionLoss(n: number, percent: number): number {
  if (n <= 0 || percent <= 0) return 0;
  const p = Math.min(100, percent) / 100;
  return Math.max(1, n - Math.floor(n * (1 - p) + EPS));
}

/** One fleet's supplies at the end of a round (DDR-012 §4): the fleet after it, and its losses. */
export function settleSupply(f: Fleet, config: Pick<GameConfig, "spaceAttrition">): { fleet: Fleet | null; lost: number } {
  if (f.onLane && !f.stranded) return { fleet: f, lost: 0 };
  const supply = f.supply ?? 0;
  if (supply > 0) return { fleet: { ...f, supply: supply - 1 }, lost: 0 };
  const lost = Math.min(f.forces, attritionLoss(f.forces, config.spaceAttrition ?? 100));
  const left = f.forces - lost;
  return { fleet: left > 0 ? { ...f, forces: left } : null, lost };
}

/** Planets a player has found (own planets always count). */
export function knownPlanets(state: Pick<GameState, "planets" | "discovered">, playerId: string): Set<string> {
  const known = new Set(state.discovered?.[playerId] ?? []);
  for (const p of Object.values(state.planets)) if (p.ownerId === playerId) known.add(p.id);
  return known;
}

/** The lanes a player sees (DDR-012 §3): routes with one own end and the other end known. */
export function visibleRoutes(
  state: Pick<GameState, "planets" | "routes" | "discovered">,
  playerId: string,
  known = knownPlanets(state, playerId)
): Route[] {
  return state.routes.filter((r) => {
    const fromOwn = state.planets[r.from]?.ownerId === playerId;
    const toOwn = state.planets[r.to]?.ownerId === playerId;
    return (fromOwn && known.has(r.to)) || (toOwn && known.has(r.from));
  });
}

/** Whether a flight from an own planet to a planet runs on a lane the player sees. */
export function isLaneFlight(
  state: Pick<GameState, "planets" | "routes" | "discovered">,
  playerId: string,
  fromPlanetId: string,
  toPlanetId: string
): boolean {
  if (!toPlanetId || state.planets[fromPlanetId]?.ownerId !== playerId) return false;
  return hasRoute(state.routes, fromPlanetId, toPlanetId) && knownPlanets(state, playerId).has(toPlanetId);
}

/** Initial knowledge: each player knows their own planets (DDR-012 §3). */
export function initialDiscovered(state: Pick<GameState, "planets" | "players">): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const id of Object.keys(state.players).sort()) {
    result[id] = Object.values(state.planets)
      .filter((p) => p.ownerId === id)
      .map((p) => p.id)
      .sort();
  }
  return result;
}

/** Adds planet ids to a player's known list (kept sorted, no duplicates). */
export function addDiscovered(discovered: Record<string, string[]>, playerId: string, ids: Iterable<string>): void {
  const set = new Set(discovered[playerId] ?? []);
  for (const id of ids) set.add(id);
  discovered[playerId] = [...set].sort();
}
