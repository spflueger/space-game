import type { RangeOverlay } from "../deepSpace.js";

/**
 * Deep Space ranges on the map (owner Q23, ⚙ "Show hit and vision ranges", on in the DEV view):
 * dashed hit circles around the found planets and the vision band each own fleet sweeps next round.
 */
export function RangeOverlayLayer({ overlay }: { overlay: RangeOverlay }) {
  return (
    <g id="deep-range-overlay" style={{ pointerEvents: "none" }}>
      {overlay.corridors.map((c) => (
        <g key={`vision-${c.id}`} class="deep-vision">
          <title>Vision of this fleet next round: planets whose hit circle touches the band are found</title>
          <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke-width={Math.max(1, c.r * 2)} stroke-linecap="round" />
        </g>
      ))}
      {overlay.hits.map((h) => (
        <circle key={`hit-${h.id}`} class="deep-hit-circle" cx={h.x} cy={h.y} r={h.r} />
      ))}
    </g>
  );
}
