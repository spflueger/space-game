import type { Fleet, Order, Point } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import { RANGE_PER_SCAN_STEP, flightLimit } from "../engine/deepSpace.js";
import { equipEffect } from "../engine/equip.js";
import { findClosestPlanetAtPoint, type RenderMapModel } from "./render.js";
import { fleetRef, queuedFleetAssault } from "./cards.js";

/**
 * Deep Space on the map (DDR-012): a flight to a point in space is drafted with a target id
 * `@x,y` (normalized map coordinates), so the order arrows and the order list treat it like a
 * planet; `toServerOrders` turns it into `toPoint` for the server.
 */
export const POINT_PREFIX = "@";

/** The draft target id of a point in space. */
export function pointTargetId(p: Point): string {
  return `${POINT_PREFIX}${p.x.toFixed(4)},${p.y.toFixed(4)}`;
}

/** The point of a draft target id, or null for a planet id. */
export function parsePointTarget(id: string | undefined): Point | null {
  if (!id || !id.startsWith(POINT_PREFIX)) return null;
  const [x, y] = id.slice(POINT_PREFIX.length).split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : null;
}

/** Map units of a normalized position. */
export function toWorld(model: RenderMapModel, p: Point): { x: number; y: number } {
  const pr = model.projection ?? { cx: model.width / 2, cy: model.height / 2, scale: 1 };
  return { x: pr.cx + (p.x - 0.5) * pr.scale, y: pr.cy + (p.y - 0.5) * pr.scale };
}

/** Normalized position of map units. */
export function toNormalized(model: RenderMapModel, x: number, y: number): Point {
  const pr = model.projection ?? { cx: model.width / 2, cy: model.height / 2, scale: 1 };
  return { x: (x - pr.cx) / pr.scale + 0.5, y: (y - pr.cy) / pr.scale + 0.5 };
}

/** Whether a normalized point lies on the map (the server rejects others). */
export function pointOnMap(p: Point): boolean {
  return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

/** The orders as the server takes them: point targets as `toPoint`. */
export function toServerOrders(orders: readonly Order[]): Order[] {
  return orders.map((o) => {
    if (o.type !== "SEND_FORCES" && o.type !== "FLY") return o;
    const point = parsePointTarget(o.toPlanetId);
    return point ? { ...o, toPlanetId: "", toPoint: point } : o;
  });
}

/** Current position of a fleet in normalized coordinates (as the engine's `fleetPosition`). */
export function fleetPoint(f: Fleet): Point | null {
  if (!f.fromPos || !f.toPos) return null;
  if (f.stranded) return { ...f.toPos };
  const total = Math.max(1, f.totalRounds ?? 1);
  const done = Math.min(1, Math.max(0, (total - f.remainingDistance) / total));
  return { x: f.fromPos.x + (f.toPos.x - f.fromPos.x) * done, y: f.fromPos.y + (f.toPos.y - f.fromPos.y) * done };
}

export interface FleetMarker {
  id: string;
  x: number;
  y: number;
  /** Where it flies to (map units), unless stranded */
  toX: number;
  toY: number;
  forces: number;
  stranded: boolean;
  /** Rounds until arrival (0 when stranded) */
  roundsLeft: number;
  /** Rounds of supplies left; null on a lane (no supplies needed) */
  supply: number | null;
  /** Direction the ships point (degrees, 0 = right): the flight direction, for a stranded fleet the one it arrived in */
  heading: number;
  /** Assault the fleet carries plus the Assault queued on it this round, Ally bonuses included (DDR-012 §7) */
  assault: number;
  tooltip: string;
  /** Lines of the info popup of a selected fleet */
  info: string[];
}

/** Direction (degrees, 0 = right, clockwise on screen) from one point to another, or `fallback` for no length. */
export function headingDeg(x1: number, y1: number, x2: number, y2: number, fallback = 0): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.hypot(dx, dy) < 1e-9 ? fallback : (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** "1 round", "3 rounds". */
export function roundsLabel(rounds: number): string {
  return `${rounds} round${rounds === 1 ? "" : "s"}`;
}

/** "⚔−2": the defenders an Assault destroys before the battle, for a fleet badge or an arrow. */
export function assaultChip(n: number): string | null {
  return n > 0 ? `⚔−${n}` : null;
}

/**
 * Markers of the player's fleets in space (DDR-012 §4); `orders` (the draft) add this round's
 * Assault plays on a fleet to what it carries (§7).
 */
export function fleetMarkers(view: PlayerView, model: RenderMapModel, orders: readonly Order[] = []): FleetMarker[] {
  if (!view.deepSpace) return [];
  const out: FleetMarker[] = [];
  const queued = queuedFleetAssault(orders);
  for (const f of view.fleets) {
    const at = fleetPoint(f);
    if (!at || f.ownerId !== view.playerId) continue;
    const w = toWorld(model, at);
    const to = toWorld(model, f.toPos ?? at);
    const target = f.to ? (view.planets[f.to]?.name ?? f.to) : "a point in deep space";
    const supply = f.onLane && !f.stranded ? null : (f.supply ?? 0);
    const from = toWorld(model, f.fromPos ?? at);
    const heading = f.stranded ? headingDeg(from.x, from.y, to.x, to.y) : headingDeg(w.x, w.y, to.x, to.y, headingDeg(from.x, from.y, to.x, to.y));
    const left = roundsLabel(f.remainingDistance);
    const supplyLine =
      supply === null ? "On a lane: no supplies needed" : supply > 0 ? `Supplies: ${roundsLabel(supply)}` : "Out of supplies: loses units every round";
    const supplyText =
      supply === null
        ? "on a lane, no supplies needed"
        : supply > 0
          ? `supplies for ${supply} more round${supply === 1 ? "" : "s"}`
          : "out of supplies: it loses units every round";
    const assault = (f.assault ?? 0) + (queued.get(fleetRef(f.id)) ?? 0);
    const assaultLine = assault > 0 ? `⚔ Assault ${assault}: ${assault} defenders die before its battle` : null;
    out.push({
      id: f.id,
      x: w.x,
      y: w.y,
      toX: to.x,
      toY: to.y,
      forces: f.forces,
      stranded: f.stranded === true,
      roundsLeft: f.stranded ? 0 : f.remainingDistance,
      supply,
      heading,
      assault,
      tooltip: (assaultLine ? `${assaultLine}. ` : "") + (f.stranded
        ? `${f.forces} units stranded in deep space, ${supplyText}. Drag it to a planet or a point to fly on.`
        : `${f.forces} units flying to ${target}, ${left} left, ${supplyText}`),
      info: [
        ...(f.stranded
          ? [`${f.forces} units stranded`, supplyLine, "Drag it to a new target to fly on"]
          : [`${f.forces} units → ${target}`, `Arrives in ${left}`, supplyLine]),
        ...(assaultLine ? [assaultLine] : []),
      ],
    });
  }
  return out;
}

export interface RangeRings {
  /** What a flight reaches in one round */
  oneRound: number;
  /** How far a flight gets before its supplies run out */
  supplies: number;
  /** What a Scan and a Survey from the planet reach, the Long-range Scanner included */
  scan: number;
  survey: number;
}

/**
 * Range rings around an own planet, in map units (DDR-012 §2–§4): what a flight reaches in one
 * round, how far it gets before its supplies run out, and what a Scan and a Survey from it reach
 * (a planet counts when its centre is inside, as the engine measures it).
 */
export function rangeRings(view: PlayerView, model: RenderMapModel, planetId?: string): RangeRings | null {
  const ds = view.deepSpace;
  const scale = model.projection?.scale;
  if (!ds || !scale) return null;
  const eq = planetId ? view.planets[planetId]?.equipment : undefined;
  const steps = eq && eq.ownerId === view.playerId ? (equipEffect(eq.cardId)?.scanRadius ?? 0) : 0;
  const bonus = steps * RANGE_PER_SCAN_STEP;
  return {
    oneRound: (ds.unit + ds.hitRadius) * scale,
    supplies: ((ds.supplyRounds + 1) * ds.unit + ds.hitRadius) * scale,
    scan: (ds.scanRange + bonus) * ds.unit * scale,
    survey: (ds.surveyRange + bonus) * ds.unit * scale,
  };
}

/** Rounds a flight from `from` to `to` (normalized) takes, as the engine counts them (DDR-012 §2). */
export function flightRoundsTo(view: PlayerView, from: Point, to: Point, toPlanet: boolean): number | null {
  const ds = view.deepSpace;
  if (!ds) return null;
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  const path = toPlanet ? Math.max(0, d - ds.hitRadius) : d;
  return Math.max(1, Math.ceil(path / ds.unit - 1e-9));
}

/** The room's limit of rounds per flight (owner Q30), or 0 for none. */
export function maxFlightRounds(view: PlayerView): number {
  return view.deepSpace?.maxFlightRounds ?? 0;
}

/**
 * Why a flight from `from` to a target id (planet or "@x,y") is longer than the room allows
 * (DDR-012 §4, owner Q30), or null; the server rejects such orders.
 */
export function flightTooFar(view: PlayerView, from: Point | null | undefined, targetId: string, originId?: string): string | null {
  const point = parsePointTarget(targetId);
  // A flight along a shown lane may take up to 2 rounds (DDR-014 §4)
  const max = flightLimit(maxFlightRounds(view), !point && originId !== undefined && isLaneFlight(view, originId, targetId));
  if (max <= 0 || !from) return null;
  const to = point ?? view.planets[targetId]?.position;
  const rounds = to ? flightRoundsTo(view, from, to, !point) : null;
  return rounds !== null && rounds > max ? `Too far: ${roundsLabel(rounds)}, at most ${roundsLabel(max)} per flight` : null;
}

export interface FlightPreview {
  rounds: number;
  /** "2 rounds", plus a warning when the supplies run out on the way or the flight is too long */
  label: string;
  /** The fleet runs out of supplies before it gets there and starts losing units */
  outOfSupplies: boolean;
  /** Longer than the room's limit per flight (owner Q30): the order is refused */
  tooFar: boolean;
}

/**
 * What a flight would take, for the live label while dragging a target (DDR-012 §2, §4).
 * A fleet uses one supply round at the end of every round in open space; arriving on a planet ends
 * the trip, a fleet at an empty point is still in space. `supply` defaults to a new flight's
 * supplies; a flight along a shown lane uses none.
 */
export function flightPreview(
  view: PlayerView,
  from: Point,
  to: Point,
  toPlanet: boolean,
  opts: { supply?: number; onLane?: boolean } = {}
): FlightPreview | null {
  const rounds = flightRoundsTo(view, from, to, toPlanet);
  if (rounds === null || !view.deepSpace) return null;
  const supply = opts.supply ?? view.deepSpace.supplyRounds;
  const roundsInSpace = toPlanet ? rounds - 1 : rounds;
  const outOfSupplies = !opts.onLane && roundsInSpace > supply;
  const max = flightLimit(maxFlightRounds(view), opts.onLane === true);
  const tooFar = max > 0 && rounds > max;
  const label = tooFar
    ? `${roundsLabel(rounds)} · too far (max ${roundsLabel(max)})`
    : outOfSupplies
      ? `${roundsLabel(rounds)} · supplies run out`
      : roundsLabel(rounds);
  return { rounds, label, outOfSupplies, tooFar };
}

/** Whether a send from an own planet to a planet follows a lane the player sees (uses no supplies). */
export function isLaneFlight(view: PlayerView, originId: string, targetId: string): boolean {
  return view.routes.some((r) => (r.from === originId && r.to === targetId) || (r.from === targetId && r.to === originId));
}

export interface DeepTarget {
  /** A planet id, or a point's draft id `@x,y` */
  id: string;
  toPlanet: boolean;
  /** Normalized position of the target (the planet's centre for a planet) */
  point: Point;
  /** Map units of the target */
  x: number;
  y: number;
  /** A point target lies on the map (planets always do) */
  onMap: boolean;
}

/**
 * The flight target under a map position (map units): the closest found planet whose hit circle
 * covers it, else the point in space there (DDR-012 §4).
 */
export function deepTargetAt(
  view: PlayerView,
  model: RenderMapModel,
  x: number,
  y: number,
  viewportSize: number,
  zoom: number,
  coarsePointer: boolean
): DeepTarget {
  const planet = findClosestPlanetAtPoint(model.planets, x, y, viewportSize, zoom, coarsePointer);
  const pos = planet ? view.planets[planet.id]?.position : undefined;
  if (planet && pos) return { id: planet.id, toPlanet: true, point: { x: pos.x, y: pos.y }, x: planet.x, y: planet.y, onMap: true };
  const point = toNormalized(model, x, y);
  return { id: pointTargetId(point), toPlanet: false, point, x, y, onMap: pointOnMap(point) };
}

export interface ShipPose {
  x: number;
  y: number;
  /** Degrees, 0 = pointing right */
  angle: number;
}

/**
 * A fleet's icon: three ships in a wedge pointing along `heading` (degrees), centred on (cx, cy):
 * the leader ahead, two wingmen behind it on both sides. `size` is the map units of one step.
 */
export function shipFormation(cx: number, cy: number, heading: number, size: number): ShipPose[] {
  const rad = (heading * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const local: Array<[number, number]> = [
    [4.5, 0],
    [-3.5, -5.5],
    [-3.5, 5.5],
  ];
  return local.map(([lx, ly]) => ({
    x: cx + (lx * cos - ly * sin) * size,
    y: cy + (lx * sin + ly * cos) * size,
    angle: heading,
  }));
}

export interface SpottedMarker {
  id: string;
  x: number;
  y: number;
  /** Owner colour key, or null while the owner is unknown */
  ownerId: string | null;
  label: string;
  tooltip: string;
  /** Pointing direction of the ships (degrees) */
  heading: number;
  /** DEV and spectator views only: where the fleet flies (map units) */
  target: { x: number; y: number } | null;
}

/**
 * Enemy fleets the player saw in open space last round (DDR-012 §3, owner Q20). In the DEV and
 * spectator views these are every other player's fleets as they are now, with their targets.
 */
export function spottedMarkers(view: PlayerView, model: RenderMapModel): SpottedMarker[] {
  if (!view.deepSpace) return [];
  return (view.spottedFleets ?? []).map((f) => {
    const w = toWorld(model, f.at);
    const target = f.target ? toWorld(model, f.target.at) : null;
    const who = f.ownerId ? (view.players[f.ownerId]?.name ?? f.ownerId) : "Unknown";
    const size = f.forces === null ? "unknown size (Scan shows units)" : `${f.forces} units`;
    const goal = f.target
      ? `; flying to ${f.target.planetId ? (view.planets[f.target.planetId]?.name ?? f.target.planetId) : "a point in space"}`
      : "";
    return {
      id: f.id,
      x: w.x,
      y: w.y,
      ownerId: f.ownerId,
      label: f.forces === null ? "?" : String(f.forces),
      tooltip: `${who} fleet${f.stranded ? ", stranded" : ""}: ${size}${goal || "; seen at the end of last round"}`,
      heading: target ? headingDeg(w.x, w.y, target.x, target.y) : 0,
      target,
    };
  });
}

export interface RangeOverlay {
  /** Hit circles of the found planets (map units) */
  hits: Array<{ id: string; x: number; y: number; r: number }>;
  /** Next round's vision corridor of each own fleet: from now to where it will be (a point when it waits) */
  corridors: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; r: number }>;
}

/**
 * What the engine measures (DDR-012 §2–§3), to see it on the map (owner Q23): every found
 * planet's hit circle (a point inside lands there) and, per own fleet, the band its vision sweeps
 * next round (a planet is found when its hit circle touches the band).
 */
export function rangeOverlay(view: PlayerView, model: RenderMapModel): RangeOverlay | null {
  const ds = view.deepSpace;
  const scale = model.projection?.scale;
  if (!ds || !scale) return null;
  const hitR = ds.hitRadius * scale;
  const hits = Object.values(view.planets)
    .filter((p) => p.position)
    .map((p) => ({ id: p.id, ...toWorld(model, p.position!), r: hitR }));
  const corridors: RangeOverlay["corridors"] = [];
  for (const f of view.fleets) {
    const now = fleetPoint(f);
    if (!now || f.ownerId !== view.playerId) continue;
    const next = f.stranded ? now : (fleetPoint({ ...f, remainingDistance: Math.max(0, f.remainingDistance - 1) }) ?? now);
    const a = toWorld(model, now);
    const b = toWorld(model, next);
    corridors.push({ id: f.id, x1: a.x, y1: a.y, x2: b.x, y2: b.y, r: ds.fleetVision * ds.unit * scale });
  }
  return { hits, corridors };
}

/**
 * The map points plus every "@x,y" id the given ids use (Deep Space replay: flights from and to
 * points in space), so arrows and ships can find them.
 */
export function withPointIds<T extends { x: number; y: number; radius: number }>(
  points: Readonly<Record<string, T>>,
  ids: Iterable<string>,
  model: RenderMapModel | null
): Record<string, T | { x: number; y: number; radius: number }> {
  const out: Record<string, T | { x: number; y: number; radius: number }> = { ...points };
  if (!model) return out;
  for (const id of ids) {
    if (out[id]) continue;
    const p = parsePointTarget(id);
    if (p) out[id] = { ...toWorld(model, p), radius: 2 };
  }
  return out;
}
