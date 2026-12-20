import { MIN_ZOOM, type CameraState } from "./camera.js";
import { cameraToCentre, clampCamera, unitsPerPx, type MapFrame } from "./mapFrame.js";

/**
 * Level of detail of the map (SPEC §3.9): how much of each planet is drawn depends on how far apart
 * the planets are on screen, so a zoomed-out or dense map shows the sub-sectors instead of a cloud
 * of overlapping badges and names.
 *
 * - `near`: everything (force badge, ring, name, markers),
 * - `mid`: a dot in its owner's colour with its short name,
 * - `far`: dots only; the sub-sector labels carry the overview.
 */
export type MapDetailLevel = "far" | "mid" | "near";

/** Screen px between neighbouring planets from which every detail fits (badge, name, markers). */
export const NEAR_DETAIL_PX = 70;
/** Screen px between neighbouring planets from which the short names still fit. */
export const MID_DETAIL_PX = 36;

/**
 * The typical distance between neighbouring planets, in map units: the median of every planet's
 * distance to its nearest neighbour. Fewer than 2 planets have no neighbour: `Infinity`.
 */
export function planetSpacing(points: readonly { x: number; y: number }[]): number {
  if (points.length < 2) return Infinity;
  const nearest = points.map((a) => {
    let best = Infinity;
    for (const b of points) {
      if (b === a) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < best) best = d;
    }
    return best;
  });
  nearest.sort((a, b) => a - b);
  const mid = nearest.length >> 1;
  return nearest.length % 2 === 1 ? nearest[mid]! : (nearest[mid - 1]! + nearest[mid]!) / 2;
}

/** The detail level for a planet spacing of `pxPerSpacing` screen px. */
export function mapDetailLevel(pxPerSpacing: number): MapDetailLevel {
  if (!(pxPerSpacing < NEAR_DETAIL_PX)) return "near";
  return pxPerSpacing >= MID_DETAIL_PX ? "mid" : "far";
}

/**
 * The detail level on screen: the spacing in map units times the screen px per map unit
 * (`unitsPerPx` of the map frame, inverted) times the zoom.
 */
export function mapDetailAt(spacingUnits: number, unitsPerPx: number, zoom: number): MapDetailLevel {
  return mapDetailLevel((spacingUnits / Math.max(1e-6, unitsPerPx)) * zoom);
}

/** Which parts of a planet the map draws (besides its coloured dot). */
export interface PlanetDetailParts {
  /** Force badge with the unit count, and the decorative ring */
  badge: boolean;
  /** Short name under the planet */
  name: boolean;
}

/**
 * The parts drawn for one planet at a detail level. The selected planet and the targets of the
 * current order keep every detail, so a player can always read what they are acting on.
 */
export function planetDetailParts(level: MapDetailLevel, focused = false): PlanetDetailParts {
  if (focused || level === "near") return { badge: true, name: true };
  return { badge: false, name: level === "mid" };
}

/** The point closest to (x, y) within `maxDist` map units, or null. */
export function nearestPlanetWithin<T extends { x: number; y: number }>(
  points: readonly T[],
  x: number,
  y: number,
  maxDist: number
): T | null {
  let best: T | null = null;
  let bestD = maxDist;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/** The zoom at which planets `spacingUnits` apart sit `px` screen px apart (T180). */
export function zoomForSpacingPx(spacingUnits: number, unitsPerPx: number, px: number): number {
  if (!Number.isFinite(spacingUnits) || spacingUnits <= 0) return 1;
  return (px * unitsPerPx) / spacingUnits;
}

export interface HomeCameraInput {
  /** The own capital, or null without one */
  home: { x: number; y: number } | null;
  spacingUnits: number;
  frame: MapFrame;
  /** The layout's default camera (whole board) */
  defaultCamera: CameraState;
  maxZoom: number;
}

/** Home zooms this much past the `near` limit. */
export const HOME_DETAIL_MARGIN = 1.1;

/** ⌂ Home (T180): the own capital in the middle, zoomed in at least to `near` detail. */
export function homeCamera({ home, spacingUnits, frame, defaultCamera, maxZoom }: HomeCameraInput): CameraState | null {
  if (!home) return null;
  // A little past the limit, so rounding never leaves Home one step short of full detail
  const zoom = Math.max(defaultCamera.zoom, zoomForSpacingPx(spacingUnits, unitsPerPx(frame), NEAR_DETAIL_PX * HOME_DETAIL_MARGIN));
  return clampCamera(cameraToCentre(home, zoom, frame, MIN_ZOOM, maxZoom), frame);
}

/**
 * The first camera of a game (T182): the whole board when its planets show every detail there,
 * otherwise (a dense map, a small screen) the Home view, so the player starts where they act.
 */
export function startCamera(input: HomeCameraInput): CameraState {
  const { spacingUnits, frame, defaultCamera } = input;
  if (mapDetailAt(spacingUnits, unitsPerPx(frame), defaultCamera.zoom) === "near") return defaultCamera;
  return homeCamera(input) ?? defaultCamera;
}

/** Planet spacings the shorter side of the map still shows at the zoom maximum (owner 2026-12-20). */
export const MIN_SPACINGS_ON_SCREEN = 3;

/**
 * The zoom maximum (owner 2026-12-20): zoom in only until the shorter side of the map shows
 * `MIN_SPACINGS_ON_SCREEN` planet spacings, a few planets; never below what the Home view and the
 * default camera need, never above `hardMax` (`maxZoomFor`). Without a spacing: `hardMax`.
 */
export function zoomInLimit(spacingUnits: number | undefined, frame: MapFrame, defaultZoom: number, hardMax: number): number {
  if (spacingUnits === undefined || !Number.isFinite(spacingUnits) || spacingUnits <= 0) return hardMax;
  // At zoom z the shorter side shows 800 / z map units (`mapFrame.ts`)
  const fewPlanets = 800 / (MIN_SPACINGS_ON_SCREEN * spacingUnits);
  const home = zoomForSpacingPx(spacingUnits, unitsPerPx(frame), NEAR_DETAIL_PX * HOME_DETAIL_MARGIN);
  return Math.min(hardMax, Math.max(fewPlanets, home, defaultZoom));
}
