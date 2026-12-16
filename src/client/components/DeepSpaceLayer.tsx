import type { FleetMarker, SpottedMarker } from "../deepSpace.js";
import { PLAYER_COLORS, UNKNOWN_OWNER_COLOR } from "../render.js";

interface Props {
  fleets: FleetMarker[];
  /** Enemy fleets seen in open space (Q20) */
  spotted: SpottedMarker[];
  /** Range rings around the selected own planet, in map units */
  rings: { x: number; y: number; oneRound: number; supplies: number } | null;
  /** Found planets whose owner is unknown: a "?" badge */
  unknownOwners: Array<{ id: string; x: number; y: number; radius: number }>;
  /** Drafted Fly orders: from the fleet to its new target */
  flyTargets: Array<{ fleetId: string; x: number; y: number }>;
  selectedFleetId: string | null;
  scale: number;
  onFleetClick: (evt: MouseEvent, fleetId: string) => void;
}

/**
 * Deep Space on the map (DDR-010): range rings of the selected planet, a "?" on planets of unknown
 * owner, and the player's fleets in space; a stranded fleet is clickable and then takes a new
 * target (a planet or a point).
 */
export function DeepSpaceLayer({ fleets, spotted, rings, unknownOwners, flyTargets, selectedFleetId, scale, onFleetClick }: Props) {
  const s = Math.max(1, scale) * 1.3;
  return (
    <g id="deep-space-layer">
      {rings && (
        <g class="deep-rings" style={{ pointerEvents: "none" }}>
          <circle cx={rings.x} cy={rings.y} r={rings.supplies} class="deep-ring deep-ring-supply" />
          <circle cx={rings.x} cy={rings.y} r={rings.oneRound} class="deep-ring deep-ring-one" />
          <text x={rings.x} y={rings.y - rings.oneRound - 4 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            1 round
          </text>
          <text x={rings.x} y={rings.y - rings.supplies - 4 * s} class="deep-ring-label" font-size={10 * s} text-anchor="middle">
            supplies run out
          </text>
        </g>
      )}
      {unknownOwners.map((p) => (
        <g key={p.id} class="deep-unknown-owner" style={{ pointerEvents: "none" }}>
          <title>Owner unknown: scan with a Decoder to see it</title>
          <circle cx={p.x + p.radius * 0.8} cy={p.y - p.radius * 0.8} r={7 * s} />
          <text x={p.x + p.radius * 0.8} y={p.y - p.radius * 0.8 + 3.5 * s} font-size={10 * s} text-anchor="middle">
            ?
          </text>
        </g>
      ))}
      {spotted.map((f) => {
        const r = 9 * s;
        const colour = f.ownerId ? (PLAYER_COLORS[f.ownerId] ?? "#9b59b6") : UNKNOWN_OWNER_COLOR;
        return (
          <g key={`spotted-${f.id}`} class="deep-fleet deep-fleet-enemy" style={{ pointerEvents: "all" }}>
            <title>{f.tooltip}</title>
            <polygon points={`${f.x},${f.y - r} ${f.x + r},${f.y} ${f.x},${f.y + r} ${f.x - r},${f.y}`} style={{ stroke: colour }} />
            <text x={f.x} y={f.y + 3.5 * s} font-size={9.5 * s} text-anchor="middle">
              {f.label}
            </text>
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
        const r = 9 * s;
        const cls = `deep-fleet${f.stranded ? " deep-fleet-stranded" : ""}${f.id === selectedFleetId ? " deep-fleet-selected" : ""}${f.supply === 0 ? " deep-fleet-starving" : ""}`;
        return (
          <g
            key={f.id}
            class={cls}
            data-fleet-id={f.id}
            style={{ pointerEvents: f.stranded ? "all" : "none", cursor: f.stranded ? "pointer" : "default" }}
            onClick={f.stranded ? (e) => onFleetClick(e as unknown as MouseEvent, f.id) : undefined}
          >
            <title>{f.tooltip}</title>
            <polygon points={`${f.x},${f.y - r} ${f.x + r},${f.y} ${f.x},${f.y + r} ${f.x - r},${f.y}`} />
            <text x={f.x} y={f.y + 3.5 * s} font-size={9.5 * s} text-anchor="middle">
              {f.forces}
            </text>
            {f.supply !== null && (
              <text x={f.x} y={f.y + r + 10 * s} font-size={8.5 * s} text-anchor="middle" class="deep-fleet-supply">
                {f.supply > 0 ? `⛽${f.supply}` : "⚠ 0"}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
