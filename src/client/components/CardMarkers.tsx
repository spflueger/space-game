import type { CardMarker } from "../cards.js";

/**
 * Small map markers of this round's queued card plays (DDR-004): "+N" in green where a Produce
 * lands, "✦N" in red on an Assault target. Shown only to the player who queued them.
 */
export function CardMarkers({ markers, scale }: { markers: CardMarker[]; scale: number }) {
  if (markers.length === 0) return null;
  return (
    <g class="card-markers" style={{ pointerEvents: "none" }}>
      {markers.map((m) => (
        <g key={m.planetId} class="card-marker" data-planet={m.planetId} transform={`translate(${m.x + m.radius + 18}, ${m.y}) scale(${scale})`}>
          {m.produce > 0 && (
            <g transform={`translate(0, ${m.assault > 0 ? -9 : 0})`}>
              <rect x={-14} y={-8} width={28} height={16} rx={8} fill="rgba(15, 23, 42, 0.85)" stroke="#22c55e" />
              <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="700" fill="#4ade80">
                +{m.produce}
              </text>
            </g>
          )}
          {m.assault > 0 && (
            <g transform={`translate(0, ${m.produce > 0 ? 9 : 0})`}>
              <rect x={-14} y={-8} width={28} height={16} rx={8} fill="rgba(15, 23, 42, 0.85)" stroke="#ef4444" />
              <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="700" fill="#f87171">
                ✦{m.assault}
              </text>
            </g>
          )}
        </g>
      ))}
    </g>
  );
}

/** Crown above the King of the Hill planet (DDR-005 §2). */
export function HillMarker({ point, scale }: { point: { x: number; y: number; radius: number }; scale: number }) {
  return (
    <g class="hill-marker" style={{ pointerEvents: "none" }} transform={`translate(${point.x}, ${point.y - point.radius - 10}) scale(${scale})`}>
      <text x={0} y={0} text-anchor="middle" font-size="16" fill="#facc15" stroke="rgba(15, 23, 42, 0.9)" stroke-width="0.8">
        ♛
      </text>
    </g>
  );
}
