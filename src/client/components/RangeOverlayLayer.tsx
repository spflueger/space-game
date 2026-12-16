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

/**
 * Deep Space ruler (owner 2026-12-16): one distance unit (= one round of flight) at the current
 * zoom, with ticks every 0.1 unit, so the range settings (all in units) can be checked on the map.
 * Drawn in screen-fixed SVG units: `x`, `y` is its left end, `length` the unit's length, `px` the
 * SVG units of one screen pixel.
 */
export function UnitRuler({ x, y, length, px }: { x: number; y: number; length: number; px: number }) {
  const ticks = Array.from({ length: 11 }, (_, i) => i);
  const font = 10 * px;
  const width = Math.max(length, 104 * px);
  return (
    <g id="deep-unit-ruler" class="deep-unit-ruler" style={{ pointerEvents: "none" }}>
      <title>1 distance unit = 1 round of flight. Fleet Vision, Hit Radius, Survey and Scan Range use this unit.</title>
      <rect x={x - 8 * px} y={y - 36 * px} width={width + 16 * px} height={44 * px} rx={4 * px} class="deep-unit-ruler-bg" />
      <text x={x} y={y - 24 * px} font-size={font} class="deep-unit-ruler-text">
        1 unit = 1 round of flight
      </text>
      <line x1={x} y1={y} x2={x + length} y2={y} class="deep-unit-ruler-line" />
      {ticks.map((i) => {
        const h = (i % 5 === 0 ? 7 : 3.5) * px;
        const tx = x + (length * i) / 10;
        return <line key={i} x1={tx} y1={y} x2={tx} y2={y - h} class="deep-unit-ruler-line" />;
      })}
      {[0, 0.5, 1].map((v) => (
        <text key={v} x={x + length * v} y={y - 10 * px} font-size={font} text-anchor="middle" class="deep-unit-ruler-text">
          {v}
        </text>
      ))}
    </g>
  );
}
