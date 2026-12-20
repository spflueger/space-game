import type { PlayerView } from "../engine/view.js";

/**
 * Gentle colours of the sub-sector tints (DDR-006 §5): the map shows each sub-sector as a faint
 * coloured area and each planet by its short name, so "B3" is the third planet of sub-sector B, in
 * its colour. Neighbouring sub-sectors get different colours.
 */
export const SECTOR_TINTS: readonly string[] = Object.freeze([
  "#a78bfa", // violet
  "#2dd4bf", // teal
  "#f472b6", // pink
  "#fbbf24", // amber
  "#38bdf8", // sky
  "#a3e635", // lime
  "#fb7185", // rose
]);

/** Map units: sub-sectors whose planets come closer than this would touch on the map. */
export const TINT_NEIGHBOUR_DISTANCE = 130;

/** Id of the Hill's own sub-sector (map/index.ts); it keeps its name on the map. */
const CORE_ID = "core";

export interface SectorTintArea {
  id: string;
  color: string;
  /** Centres of the sub-sector's planets that are on the map */
  points: Array<{ x: number; y: number }>;
}

/**
 * A colour per sub-sector, different from every neighbour (planets closer than
 * `TINT_NEIGHBOUR_DISTANCE`) where the palette allows it. DSatur colouring: the sub-sector with the
 * most differently coloured neighbours goes next (then the most neighbours, then list order), and
 * takes the free colour nearest its own place in the palette, so the colours spread around the map.
 * Where every colour is taken it takes the one its neighbours use least.
 */
export function subSectorTints(
  subSectors: PlayerView["subSectors"],
  points: Readonly<Record<string, { x: number; y: number }>>,
  palette: readonly string[] = SECTOR_TINTS
): Record<string, string> {
  const list = subSectors ?? [];
  const pts = list.map((ss) => ss.planetIds.map((id) => points[id]).filter((p): p is { x: number; y: number } => !!p));
  const neighbours = list.map((_, a) =>
    list
      .map((_, b) => b)
      .filter((b) => b !== a && pts[a]!.some((p) => pts[b]!.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < TINT_NEIGHBOUR_DISTANCE)))
  );
  const chosen: Array<number | undefined> = list.map(() => undefined);
  const saturation = (i: number) => new Set(neighbours[i]!.map((j) => chosen[j]).filter((c) => c !== undefined)).size;
  for (let step = 0; step < list.length; step++) {
    let i = -1;
    for (let k = 0; k < list.length; k++) {
      if (chosen[k] !== undefined) continue;
      if (i < 0 || saturation(k) > saturation(i) || (saturation(k) === saturation(i) && neighbours[k]!.length > neighbours[i]!.length)) i = k;
    }
    const used = new Map<number, number>();
    for (const j of neighbours[i]!) if (chosen[j] !== undefined) used.set(chosen[j]!, (used.get(chosen[j]!) ?? 0) + 1);
    let best = i % palette.length;
    for (let k = 1; k < palette.length && used.has(best); k++) {
      const c = (i + k) % palette.length;
      if ((used.get(c) ?? 0) < (used.get(best) ?? 0)) best = c;
    }
    chosen[i] = best;
  }
  return Object.fromEntries(list.map((ss, i) => [ss.id, palette[chosen[i]!]!]));
}

/** The sub-sector of every planet in the list, from its planet ids. */
export function planetSubSectors(subSectors: PlayerView["subSectors"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const ss of subSectors ?? []) for (const id of ss.planetIds) result[id] = ss.id;
  return result;
}

/**
 * The tinted areas to draw under the map: every sub-sector with at least one planet on the map.
 * The Core touches every sector and keeps its name, so it stays untinted.
 */
export function sectorTintAreas(
  subSectors: PlayerView["subSectors"],
  points: Readonly<Record<string, { x: number; y: number }>>
): SectorTintArea[] {
  const tinted = (subSectors ?? []).filter((ss) => ss.id !== CORE_ID);
  const tints = subSectorTints(tinted, points);
  const areas: SectorTintArea[] = [];
  for (const ss of tinted) {
    const ps = ss.planetIds.map((id) => points[id]).filter((p): p is { x: number; y: number } => !!p);
    if (ps.length > 0) areas.push({ id: ss.id, color: tints[ss.id]!, points: ps });
  }
  return areas;
}
