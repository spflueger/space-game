import type { Fleet, Order, Point } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import type { RenderMapModel } from "./render.js";

/**
 * Deep Space on the map (DDR-010): a flight to a point in space is drafted with a target id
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
  tooltip: string;
}

/** Markers of the player's fleets in space (DDR-010 §4). */
export function fleetMarkers(view: PlayerView, model: RenderMapModel): FleetMarker[] {
  if (!view.deepSpace) return [];
  const out: FleetMarker[] = [];
  for (const f of view.fleets) {
    const at = fleetPoint(f);
    if (!at || f.ownerId !== view.playerId) continue;
    const w = toWorld(model, at);
    const to = toWorld(model, f.toPos ?? at);
    const target = f.to ? (view.planets[f.to]?.name ?? f.to) : "a point in deep space";
    const supply = f.onLane && !f.stranded ? null : (f.supply ?? 0);
    const supplyText =
      supply === null
        ? "on a lane, no supplies needed"
        : supply > 0
          ? `supplies for ${supply} more round${supply === 1 ? "" : "s"}`
          : "out of supplies: it loses units every round";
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
      tooltip: f.stranded
        ? `${f.forces} units stranded in deep space, ${supplyText}. Click, then pick a planet or a point to fly on.`
        : `${f.forces} units flying to ${target}, ${f.remainingDistance} round${f.remainingDistance === 1 ? "" : "s"} left, ${supplyText}`,
    });
  }
  return out;
}

/**
 * Range rings around an own planet, in map units (DDR-010 §2, §4): what a flight reaches in one
 * round, and how far it gets before its supplies run out.
 */
export function rangeRings(view: PlayerView, model: RenderMapModel): { oneRound: number; supplies: number } | null {
  const ds = view.deepSpace;
  const scale = model.projection?.scale;
  if (!ds || !scale) return null;
  return { oneRound: (ds.unit + ds.hitRadius) * scale, supplies: ((ds.supplyRounds + 1) * ds.unit + ds.hitRadius) * scale };
}

/** Rounds a flight from `from` to `to` (normalized) takes, as the engine counts them (DDR-010 §2). */
export function flightRoundsTo(view: PlayerView, from: Point, to: Point, toPlanet: boolean): number | null {
  const ds = view.deepSpace;
  if (!ds) return null;
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  const path = toPlanet ? Math.max(0, d - ds.hitRadius) : d;
  return Math.max(1, Math.ceil(path / ds.unit - 1e-9));
}

export interface SpottedMarker {
  id: string;
  x: number;
  y: number;
  /** Owner colour key, or null while the owner is unknown */
  ownerId: string | null;
  label: string;
  tooltip: string;
}

/** Enemy fleets the player saw in open space last round (DDR-010 §3, owner Q20). */
export function spottedMarkers(view: PlayerView, model: RenderMapModel): SpottedMarker[] {
  if (!view.deepSpace) return [];
  return (view.spottedFleets ?? []).map((f) => {
    const w = toWorld(model, f.at);
    const who = f.ownerId ? (view.players[f.ownerId]?.name ?? f.ownerId) : "Unknown";
    const size = f.forces === null ? "unknown size (Scan shows units)" : `${f.forces} units`;
    return {
      id: f.id,
      x: w.x,
      y: w.y,
      ownerId: f.ownerId,
      label: f.forces === null ? "?" : String(f.forces),
      tooltip: `${who} fleet${f.stranded ? ", stranded" : ""}: ${size}; seen at the end of last round`,
    };
  });
}
