import type { PlayerView } from "../../engine/view.js";

export interface SubSectorLabel {
  id: string;
  name: string;
  x: number;
  y: number;
}

/**
 * Where to write each sub-sector's name (DDR-006 draft): the centre of its planets; a sub-sector of
 * one planet (the Core) gets its name below the planet.
 */
export function subSectorLabels(
  subSectors: PlayerView["subSectors"],
  points: Readonly<Record<string, { x: number; y: number; radius: number }>>
): SubSectorLabel[] {
  const labels: SubSectorLabel[] = [];
  for (const ss of subSectors ?? []) {
    const ps = ss.planetIds.map((id) => points[id]).filter((p): p is { x: number; y: number; radius: number } => !!p);
    if (ps.length === 0) continue;
    const x = ps.reduce((a, p) => a + p.x, 0) / ps.length;
    const y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    labels.push({ id: ss.id, name: ss.name, x, y: ps.length === 1 ? y + ps[0]!.radius + 26 : y });
  }
  return labels;
}

/** Subtle sub-sector names on the map, below the planets and markers. */
export function SubSectorLabels({ labels, scale }: { labels: SubSectorLabel[]; scale: number }) {
  if (labels.length === 0) return null;
  return (
    <g class="sub-sector-labels" style={{ pointerEvents: "none" }}>
      {labels.map((l) => (
        <text
          key={l.id}
          data-sub-sector={l.id}
          x={l.x}
          y={l.y}
          text-anchor="middle"
          font-size={11 * scale}
          letter-spacing={2 * scale}
          fill="#94a3b8"
          opacity={0.35}
        >
          {l.name.toUpperCase()}
        </text>
      ))}
    </g>
  );
}
