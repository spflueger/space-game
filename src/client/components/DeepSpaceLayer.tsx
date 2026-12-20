import { assaultChip, headingDeg, shipFormation, type FleetMarker, type SpottedMarker } from "../deepSpace.js";
import { fleetRef } from "../cards.js";
import { PLAYER_COLORS, UNKNOWN_OWNER_COLOR } from "../render.js";

/** The replay's ship shape (MapFeedback `replay-ship`), pointing right. */
const SHIP_PATH = "M6,0 L-5,-4 L-2.5,0 L-5,4 Z";
const STRANDED_ACCENT = "#f59e0b";

interface Props {
  fleets: FleetMarker[];
  /** Enemy fleets seen in open space (Q20) */
  spotted: SpottedMarker[];
  /** Range rings around the selected own planet, in map units */
  rings: { x: number; y: number; oneRound: number; supplies: number; scan: number; survey: number } | null;
  /** Found planets whose owner is unknown: a "?" badge */
  unknownOwners: Array<{ id: string; x: number; y: number; radius: number }>;
  /** Drafted Fly orders: from the fleet to its new target */
  flyTargets: Array<{ fleetId: string; x: number; y: number }>;
  selectedFleetId: string | null;
  scale: number;
  /** Scale of fleets and their badges (`deepFleetScale`); the label scale without it */
  fleetScale?: number;
  /** Smallest hit radius of a fleet (map units), so small fleets stay easy to tap */
  fleetMinHit?: number;
  /** The player's colour (own fleets) */
  ownColor: string;
  onFleetClick: (evt: MouseEvent, fleetId: string) => void;
  /** A press on a stranded fleet: the start of a drag to its new target */
  onFleetPointerDown: (evt: PointerEvent, fleetId: string) => void;
}

/** Three ships in a wedge, the fleet icon in space (owner 2026-12-16). */
function FleetShips({ x, y, heading, size, color, outline }: { x: number; y: number; heading: number; size: number; color: string; outline?: string }) {
  return (
    <g class="deep-fleet-ships">
      {shipFormation(x, y, heading, size).map((p, i) => (
        <path
          key={i}
          d={SHIP_PATH}
          fill={color}
          transform={`translate(${p.x}, ${p.y}) rotate(${p.angle}) scale(${size})`}
          class="deep-ship"
          style={outline ? { stroke: outline } : undefined}
        />
      ))}
    </g>
  );
}

interface FleetBadgeProps {
  x: number;
  y: number;
  /** Units, or "?" */
  label: string;
  /** Scale of the badge (map units per unit) */
  s: number;
  stroke: string;
  /** Chip of card bonuses on the fleet, e.g. "⚔−2" (Assault it carries, DDR-012 §7) */
  bonus?: string | null;
}

/** Round badge with a fleet's units; a separate element so card bonuses can sit next to it. */
export function FleetBadge({ x, y, label, s, stroke, bonus }: FleetBadgeProps) {
  const r = Math.max(8.5, [...label].length * 2.9 + 3.5) * s;
  return (
    <g class="deep-fleet-badge">
      <circle cx={x} cy={y} r={r} style={{ stroke }} />
      <text x={x} y={y + 3.5 * s} font-size={10 * s} text-anchor="middle">
        {label}
      </text>
      {bonus && (
        <g class="deep-fleet-bonus">
          <rect x={x + r - 1 * s} y={y - 6 * s} width={([...bonus].length * 5.5 + 6) * s} height={12 * s} rx={6 * s} />
          <text x={x + r + 2 * s} y={y + 3 * s} font-size={8.5 * s}>
            {bonus}
          </text>
        </g>
      )}
    </g>
  );
}

/** Radius (map units) of an own fleet's hit area at this fleet scale: click, drag and card drops. */
export function fleetHitRadius(fleetScale: number, minUnits = 0): number {
  return Math.max(11 * 1.3 * fleetScale, minUnits);
}

/** Fleet scale of a full-size planet: the formation is about as wide as the planet. */
const FLEET_SCALE_AT_FULL_PLANET = 1.69;
/** Smallest on-screen font (px) of a fleet's unit badge, so it stays readable far out. */
const MIN_FLEET_BADGE_PX = 7;

/**
 * Scale of the fleets in space (owner 2026-12-20): they grow and shrink with the planets
 * (`planetScale` of the drawn model, the zoom cap included) and so with the zoom, instead of
 * keeping one screen size; far out the unit badge keeps `MIN_FLEET_BADGE_PX`.
 */
export function deepFleetScale(planetScale: number, unitsPerPx: number, zoom: number): number {
  const minScale = (MIN_FLEET_BADGE_PX / 10) * (unitsPerPx / Math.max(1e-6, zoom));
  return Math.max(FLEET_SCALE_AT_FULL_PLANET * planetScale, minScale);
}

/** Where a fleet's badge sits: behind the formation, so it never covers the path ahead. */
function badgeAnchor(x: number, y: number, heading: number, size: number, r: number): { x: number; y: number } {
  const rad = (heading * Math.PI) / 180;
  const back = 8.5 * size + r + 1;
  return { x: x - Math.cos(rad) * back, y: y - Math.sin(rad) * back };
}

/**
 * Info popup of the selected own fleet (target, rounds, supplies); drawn above the order arrows.
 */
export function FleetInfoPopup({ fleet, flyTo, scale }: { fleet: FleetMarker | null; flyTo?: { x: number; y: number } | null; scale: number }) {
  if (!fleet) return null;
  const s = Math.max(1, scale) * 1.3;
  // The badge sits behind the ships: the popup goes on the other side (above, unless the ships point down)
  const heading = flyTo ? headingDeg(fleet.x, fleet.y, flyTo.x, flyTo.y, fleet.heading) : fleet.heading;
  const below = Math.sin((heading * Math.PI) / 180) > 0.3;
  return <FleetInfo x={fleet.x} y={below ? fleet.y + 17 * s : fleet.y - 17 * s} below={below} lines={fleet.info} s={s} />;
}

function FleetInfo({ x, y, below, lines, s }: { x: number; y: number; below: boolean; lines: string[]; s: number }) {
  const lineH = 12 * s;
  const w = Math.max(...lines.map((l) => [...l].length)) * 5.4 * s + 16 * s;
  const h = lines.length * lineH + 10 * s;
  const top = below ? y : y - h;
  return (
    <g class="deep-fleet-info" style={{ pointerEvents: "none" }}>
      <rect x={x - w / 2} y={top} width={w} height={h} rx={6 * s} />
      {lines.map((l, i) => (
        <text key={i} x={x} y={top + 6 * s + (i + 0.8) * lineH} font-size={(i === 0 ? 10 : 9) * s} text-anchor="middle" class={i === 0 ? "deep-fleet-info-title" : ""}>
          {l}
        </text>
      ))}
    </g>
  );
}

/**
 * Planets that get the "?" owner badge: owner unknown but units known (a Scan without Decoder).
 * After a Survey the units are unknown too: the "?" in the planet and its dark colour say it all,
 * a second "?" would only repeat it (owner 2026-12-20).
 */
export function ownerBadgePlanets<T extends { ownerUnknown?: boolean; forcesDisplay: string }>(planets: readonly T[]): T[] {
  return planets.filter((p) => p.ownerUnknown && p.forcesDisplay !== "?");
}

/**
 * The "?" badge of a planet of unknown owner, on the planet's upper right edge. It follows the
 * label scale `s`, but never outgrows the planet: at most 45 % of its radius, so it shrinks with
 * the planets on dense maps and when zoomed in (T186).
 */
export function unknownOwnerBadge(p: { x: number; y: number; radius: number }, s: number) {
  const r = Math.min(7 * s, p.radius * 0.45);
  return { cx: p.x + p.radius * 0.8, cy: p.y - p.radius * 0.8, r };
}

/**
 * Deep Space on the map (DDR-012): range rings of the selected planet, a "?" on planets of unknown
 * owner, and fleets in space as small ship formations with a unit badge. Every own fleet is
 * clickable (shows its info); a stranded one can be dragged to its new target.
 */
export function DeepSpaceLayer({
  fleets,
  spotted,
  rings,
  unknownOwners,
  flyTargets,
  selectedFleetId,
  scale,
  fleetScale,
  fleetMinHit = 0,
  ownColor,
  onFleetClick,
  onFleetPointerDown,
}: Props) {
  const s = Math.max(1, scale) * 1.3;
  // Fleets follow the planets' size and the zoom (owner 2026-12-20), see `deepFleetScale`
  const fs = fleetScale ?? s;
  const fsize = 1.3 * fs;
  return (
    <g id="deep-space-layer">
      {rings && (
        <g class="deep-rings" style={{ pointerEvents: "none" }}>
          <circle cx={rings.x} cy={rings.y} r={rings.supplies} class="deep-ring deep-ring-supply" />
          <circle cx={rings.x} cy={rings.y} r={rings.oneRound} class="deep-ring deep-ring-one" />
          <circle cx={rings.x} cy={rings.y} r={rings.scan} class="deep-ring deep-ring-scan" />
          <circle cx={rings.x} cy={rings.y} r={rings.survey} class="deep-ring deep-ring-survey" />
          <text x={rings.x} y={rings.y + rings.scan + 12 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            scan
          </text>
          <text x={rings.x} y={rings.y + rings.survey + 12 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            survey
          </text>
          <text x={rings.x} y={rings.y - rings.oneRound - 4 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            1 round
          </text>
          <text x={rings.x} y={rings.y - rings.supplies - 4 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            supplies run out
          </text>
        </g>
      )}
      {unknownOwners.map((p) => {
        const b = unknownOwnerBadge(p, s);
        return (
          <g key={p.id} class="deep-unknown-owner" style={{ pointerEvents: "none" }}>
            <title>Owner unknown: play a Decoder on the planet you scan from to see it</title>
            <circle cx={b.cx} cy={b.cy} r={b.r} />
            <text x={b.cx} y={b.cy + b.r / 2} font-size={(b.r * 10) / 7} text-anchor="middle">
              ?
            </text>
          </g>
        );
      })}
      {spotted.map((f) =>
        f.target ? (
          <line
            key={`spotted-path-${f.id}`}
            x1={f.x}
            y1={f.y}
            x2={f.target.x}
            y2={f.target.y}
            class="deep-spotted-path"
            style={{ pointerEvents: "none", stroke: f.ownerId ? (PLAYER_COLORS[f.ownerId] ?? "#9b59b6") : UNKNOWN_OWNER_COLOR }}
          />
        ) : null
      )}
      {spotted.map((f) => {
        const colour = f.ownerId ? (PLAYER_COLORS[f.ownerId] ?? "#9b59b6") : UNKNOWN_OWNER_COLOR;
        const r = Math.max(8.5, [...f.label].length * 2.9 + 3.5) * fs;
        const badge = badgeAnchor(f.x, f.y, f.heading, fsize, r);
        return (
          <g key={`spotted-${f.id}`} class="deep-fleet deep-fleet-enemy" style={{ pointerEvents: "all" }}>
            <title>{f.tooltip}</title>
            <circle cx={f.x} cy={f.y} r={fleetHitRadius(fs, fleetMinHit)} fill="rgba(0,0,0,0.001)" />
            <FleetShips x={f.x} y={f.y} heading={f.heading} size={fsize} color={colour} />
            <FleetBadge x={badge.x} y={badge.y} label={f.label} s={fs} stroke={colour} />
          </g>
        );
      })}
      {fleets.map((f) =>
        f.stranded ? null : (
          <line key={`path-${f.id}`} x1={f.x} y1={f.y} x2={f.toX} y2={f.toY} class="deep-fleet-path" style={{ pointerEvents: "none" }} />
        )
      )}
      {flyTargets.map((t) => {
        const f = fleets.find((m) => m.id === t.fleetId);
        return f ? (
          <line key={`fly-${t.fleetId}`} x1={f.x} y1={f.y} x2={t.x} y2={t.y} class="deep-fly-path" style={{ pointerEvents: "none" }} />
        ) : null;
      })}
      {fleets.map((f) => {
        const fly = flyTargets.find((t) => t.fleetId === f.id);
        const heading = fly ? headingDeg(f.x, f.y, fly.x, fly.y, f.heading) : f.heading;
        const label = String(f.forces);
        const r = Math.max(8.5, [...label].length * 2.9 + 3.5) * fs;
        const badge = badgeAnchor(f.x, f.y, heading, fsize, r);
        const isSelected = f.id === selectedFleetId;
        const cls = `deep-fleet${f.stranded ? " deep-fleet-stranded" : ""}${isSelected ? " deep-fleet-selected" : ""}${f.supply === 0 ? " deep-fleet-starving" : ""}`;
        const badgeStroke = f.supply === 0 ? "#ef4444" : f.stranded ? STRANDED_ACCENT : ownColor;
        return (
          <g
            key={f.id}
            class={cls}
            data-fleet-id={f.id}
            data-card-target={fleetRef(f.id)}
            style={{ pointerEvents: "all", cursor: f.stranded ? "grab" : "pointer" }}
            onPointerDown={f.stranded ? (e) => onFleetPointerDown(e as unknown as PointerEvent, f.id) : undefined}
            onClick={(e) => onFleetClick(e as unknown as MouseEvent, f.id)}
          >
            <title>{f.tooltip}</title>
            {/* Hit area over the formation and its badge */}
            <circle cx={f.x} cy={f.y} r={fleetHitRadius(fs, fleetMinHit)} fill="rgba(0,0,0,0.001)" />
            {isSelected && <circle cx={f.x} cy={f.y} r={13 * fsize} class="deep-fleet-ring" />}
            <FleetShips x={f.x} y={f.y} heading={heading} size={fsize} color={ownColor} outline={f.stranded ? STRANDED_ACCENT : undefined} />
            <FleetBadge x={badge.x} y={badge.y} label={label} s={fs} stroke={badgeStroke} bonus={assaultChip(f.assault)} />
            {f.supply !== null && (
              // On the far side of the badge from the ships, so it never covers them
              <text
                x={badge.x + ((badge.x - f.x) / Math.hypot(badge.x - f.x, badge.y - f.y)) * (r + 7 * fs)}
                y={badge.y + ((badge.y - f.y) / Math.hypot(badge.x - f.x, badge.y - f.y)) * (r + 7 * fs) + 3 * fs}
                font-size={8.5 * fs}
                text-anchor="middle"
                class="deep-fleet-supply"
              >
                {f.supply > 0 ? `⛽${f.supply}` : "⚠ 0"}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

export interface PointOrderHandle {
  /** Unique key: `send:<origin>-><target>` or `fly:<fleetId>` */
  key: string;
  x: number;
  y: number;
  /** Radius of the target (a planet's, or 0 for a point), so the label sits outside it */
  radius: number;
  /** Rounds of the flight, e.g. "2 rounds" */
  label: string;
  /** The supplies run out on the way */
  warn: boolean;
  /** A point target can be dragged; a planet target only shows its rounds */
  draggable: boolean;
  /** The send's fleet as a card target (`send:<tag>`, DDR-012 §7) */
  cardTarget?: string;
}

interface HandleProps {
  handles: PointOrderHandle[];
  scale: number;
  /** The handle being dragged */
  activeKey: string | null;
  onHandlePointerDown: (evt: PointerEvent, key: string) => void;
  /** A click on a handle (an Assault card waiting for its fleet takes it, DDR-012 §7) */
  onHandleClick?: (handle: PointOrderHandle) => void;
}

/**
 * Ends of queued Deep Space flights to points (DDR-012 §4): a handle to drag the target around,
 * and the flight's rounds next to it.
 */
export function PointOrderHandles({ handles, scale, activeKey, onHandlePointerDown, onHandleClick }: HandleProps) {
  if (handles.length === 0) return null;
  const s = Math.max(1, scale) * 1.2;
  return (
    <g class="point-order-handles">
      {handles.map((h) => (
        <g
          key={h.key}
          class={`point-handle${h.key === activeKey ? " point-handle-active" : ""}${h.warn ? " point-handle-warn" : ""}`}
          style={{ pointerEvents: h.draggable ? "all" : "none", cursor: h.draggable ? "grab" : "default" }}
          onPointerDown={h.draggable ? (e) => onHandlePointerDown(e as unknown as PointerEvent, h.key) : undefined}
          data-card-target={h.cardTarget}
          onClick={(e) => {
            e.stopPropagation();
            onHandleClick?.(h);
          }}
        >
          {h.draggable && (
            <>
              <title>Drag to move the target</title>
              <circle cx={h.x} cy={h.y} r={13 * s} fill="rgba(0,0,0,0.001)" />
              <circle cx={h.x} cy={h.y} r={6 * s} class="point-handle-knob" />
            </>
          )}
          <text x={h.x + Math.max(10 * s, h.radius + 4)} y={h.y - Math.max(8 * s, h.radius * 0.75)} font-size={9.5 * s} class="point-handle-label">
            {h.label}
          </text>
        </g>
      ))}
    </g>
  );
}
