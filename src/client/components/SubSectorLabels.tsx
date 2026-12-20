import type { PlayerView } from "../../engine/view.js";
import { sectorBonusHandler } from "../../engine/sectorBonus.js";
import { PLAYER_COLORS } from "../render.js";

export interface SubSectorLabel {
  id: string;
  name: string;
  /** Its letter (A, B, …) that starts its planets' names */
  letter?: string;
  x: number;
  y: number;
  /** Sector bonus this round (DDR-006 §10): icon and short label */
  bonus?: { icon: string; label: string; text: string };
  /** With "announce", in the round before the change: next round's bonus */
  nextBonus?: { icon: string; label: string };
  /** Player who holds the sub-sector */
  holderId?: string;
  /** Colour of the sub-sector's tint on the map (DDR-006 §5) */
  tint?: string;
}

/**
 * Where to write each sub-sector's name (DDR-006): the centre of its planets; a sub-sector of one
 * planet (the Core) gets its name below the planet. With sector bonuses the label also carries the
 * bonus, the next one when it is announced, and the holder. The name takes its tint's colour.
 */
export function subSectorLabels(
  subSectors: PlayerView["subSectors"],
  points: Readonly<Record<string, { x: number; y: number; radius: number }>>,
  sectorBonus?: PlayerView["sectorBonus"],
  tints: Readonly<Record<string, string>> = {}
): SubSectorLabel[] {
  const labels: SubSectorLabel[] = [];
  for (const ss of subSectors ?? []) {
    const ps = ss.planetIds.map((id) => points[id]).filter((p): p is { x: number; y: number; radius: number } => !!p);
    if (ps.length === 0) continue;
    const x = ps.reduce((a, p) => a + p.x, 0) / ps.length;
    const y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    const label: SubSectorLabel = { id: ss.id, name: ss.name, x, y: ps.length === 1 ? y + ps[0]!.radius + 26 : y };
    if (ss.letter) label.letter = ss.letter;
    const bonus = sectorBonusHandler(sectorBonus?.current[ss.id]);
    if (bonus) label.bonus = { icon: bonus.icon, label: bonus.label, text: bonus.text };
    const next = sectorBonusHandler(sectorBonus?.next?.[ss.id]);
    if (next) label.nextBonus = { icon: next.icon, label: next.label };
    const tint = tints[ss.id];
    if (tint) label.tint = tint;
    const holderId = sectorBonus?.holders[ss.id];
    if (holderId) label.holderId = holderId;
    labels.push(label);
  }
  return labels;
}

/** Subtle sub-sector names on the map, below the planets and markers, with the sector bonus. */
export function SubSectorLabels({
  labels,
  scale,
  playerName,
}: {
  labels: SubSectorLabel[];
  scale: number;
  playerName?: (id: string) => string;
}) {
  if (labels.length === 0) return null;
  return (
    <g class="sub-sector-labels" style={{ pointerEvents: "none" }}>
      {labels.map((l) => {
        const holderColour = l.holderId ? (PLAYER_COLORS[l.holderId] ?? "#94a3b8") : undefined;
        return (
          <g key={l.id} data-sub-sector={l.id}>
            <text
              x={l.x}
              y={l.y}
              text-anchor="middle"
              font-size={11 * scale}
              letter-spacing={2 * scale}
              fill={holderColour ?? l.tint ?? "#94a3b8"}
              opacity={holderColour ? 0.7 : l.tint ? 0.5 : 0.35}
            >
              {l.letter ? `${l.letter} · ${l.name.toUpperCase()}` : l.name.toUpperCase()}
            </text>
            {l.bonus && (
              <text
                class="sub-sector-bonus"
                x={l.x}
                y={l.y + 13 * scale}
                text-anchor="middle"
                font-size={10 * scale}
                fill={holderColour ?? "#cbd5e1"}
                opacity={0.75}
              >
                <title>{`${l.name}: ${l.bonus.text}${l.holderId ? ` Held by ${playerName?.(l.holderId) ?? l.holderId}.` : ""}`}</title>
                {`${l.bonus.icon} ${l.bonus.label}`}
                {l.holderId ? ` · ${playerName?.(l.holderId) ?? l.holderId}` : ""}
                {l.nextBonus ? ` → next: ${l.nextBonus.icon} ${l.nextBonus.label}` : ""}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
