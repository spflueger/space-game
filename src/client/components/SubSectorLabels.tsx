import type { PlayerView } from "../../engine/view.js";
import { sectorBonusHandler } from "../../engine/sectorBonus.js";
import { PLAYER_COLORS } from "../render.js";
import type { MapDetailLevel } from "../mapDetail.js";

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
  /** Planets owned per player, most first (the far overview, SPEC §3.9) */
  owned?: { playerId: string; count: number }[];
  /** Bonus tier on a `clusters` map (DDR-014 §3): the numeric bonus counts this many times */
  tier?: number;
}

/** A bonus label for a tier: "+1 Credit" at tier 3 reads "+3 Credit"; labels without "+1" stay. */
export function tieredBonusLabel(label: string, tier: number | undefined): string {
  return tier && tier > 1 ? label.replace("+1", `+${tier}`) : label;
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
  tints: Readonly<Record<string, string>> = {},
  owners: Readonly<Record<string, string | null | undefined>> = {}
): SubSectorLabel[] {
  const labels: SubSectorLabel[] = [];
  for (const ss of subSectors ?? []) {
    const ps = ss.planetIds.map((id) => points[id]).filter((p): p is { x: number; y: number; radius: number } => !!p);
    if (ps.length === 0) continue;
    const x = ps.reduce((a, p) => a + p.x, 0) / ps.length;
    const y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    const label: SubSectorLabel = { id: ss.id, name: ss.name, x, y: ps.length === 1 ? y + ps[0]!.radius + 26 : y };
    if (ss.letter) label.letter = ss.letter;
    if (ss.tier) label.tier = ss.tier;
    const bonus = sectorBonusHandler(sectorBonus?.current[ss.id]);
    if (bonus) label.bonus = { icon: bonus.icon, label: tieredBonusLabel(bonus.label, ss.tier), text: bonus.text };
    const next = sectorBonusHandler(sectorBonus?.next?.[ss.id]);
    if (next) label.nextBonus = { icon: next.icon, label: tieredBonusLabel(next.label, ss.tier) };
    const tint = tints[ss.id];
    if (tint) label.tint = tint;
    const holderId = sectorBonus?.holders[ss.id];
    if (holderId) label.holderId = holderId;
    const counts = new Map<string, number>();
    for (const id of ss.planetIds) {
      const owner = owners[id];
      if (owner) counts.set(owner, (counts.get(owner) ?? 0) + 1);
    }
    if (counts.size > 0) {
      label.owned = [...counts]
        .map(([playerId, count]) => ({ playerId, count }))
        .sort((a, b) => b.count - a.count || a.playerId.localeCompare(b.playerId));
    }
    labels.push(label);
  }
  return labels;
}

/** On-screen px of a sub-sector's letter in the far overview */
export const FAR_LETTER_PX = 18;

/**
 * The far overview (SPEC §3.9): the planets are bare dots there, so every sub-sector shows its
 * letter large, the planets each player owns in it as coloured counts, and its bonus icon.
 * `pxScale` turns screen px into map units at the current zoom.
 */
export function SubSectorOverview({ labels, pxScale }: { labels: SubSectorLabel[]; pxScale: number }) {
  return (
    <g class="sub-sector-labels sub-sector-overview" style={{ pointerEvents: "none" }}>
      {labels.map((l) => {
        const holderColour = l.holderId ? (PLAYER_COLORS[l.holderId] ?? "#94a3b8") : undefined;
        const letterSize = FAR_LETTER_PX * pxScale;
        const lineSize = 12 * pxScale;
        return (
          <g key={l.id} data-sub-sector={l.id}>
            <text
              x={l.x}
              y={l.y}
              text-anchor="middle"
              font-size={letterSize}
              font-weight="700"
              fill={holderColour ?? l.tint ?? "#cbd5e1"}
              stroke="#030712"
              stroke-width={3 * pxScale}
              paint-order="stroke"
            >
              {l.letter ?? l.name.slice(0, 1).toUpperCase()}
              {l.bonus ? ` ${l.bonus.icon}` : ""}
              {l.tier && l.tier > 1 ? `×${l.tier}` : ""}
            </text>
            {l.owned && (
              <text
                class="sub-sector-owned"
                x={l.x}
                y={l.y + lineSize * 1.3}
                text-anchor="middle"
                font-size={lineSize}
                font-weight="700"
                stroke="#030712"
                stroke-width={3 * pxScale}
                paint-order="stroke"
              >
                {l.owned.map((o, i) => (
                  <tspan key={o.playerId} fill={PLAYER_COLORS[o.playerId] ?? "#94a3b8"}>
                    {`${i > 0 ? " " : ""}●${o.count}`}
                  </tspan>
                ))}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

/**
 * Subtle sub-sector names on the map, below the planets and markers, with the sector bonus. At the
 * far detail level the overview takes their place.
 */
export function SubSectorLabels({
  labels,
  scale,
  playerName,
  detail = "near",
  pxScale = 1,
}: {
  labels: SubSectorLabel[];
  scale: number;
  playerName?: (id: string) => string;
  detail?: MapDetailLevel;
  /** Map units per screen px at the current zoom (for the far overview) */
  pxScale?: number;
}) {
  if (labels.length === 0) return null;
  if (detail === "far") return <SubSectorOverview labels={labels} pxScale={pxScale} />;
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
              {l.tier ? ` · TIER ${l.tier}` : ""}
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
