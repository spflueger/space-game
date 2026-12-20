import { MAX_ZOOM, MIN_ZOOM, type CameraState } from "./camera.js";
import type { VisibleBounds } from "./render.js";

/**
 * The map fills its whole area (T97), not just a centred square. The board keeps its 800×800
 * map units; `side` is the shorter screen side, which shows exactly those 800 units at zoom 1,
 * and the longer side shows more of the space around the board. SVG overlay and Pixi canvas both
 * derive their transform from this frame, so they stay in step.
 */

/** Board size in map units (the SVG viewBox and render model are built for it). */
export const BOARD_UNITS = 800;

/** How far past the board edge the centre of the view may go, as a share of the visible size. */
export const PAN_MARGIN_SHARE = 0.4;

export interface MapFrame {
  /** Screen px of the map area */
  width: number;
  height: number;
  /**
   * Px at the bottom covered by an overlay (the floating card bar, owner feedback 2026-12-17):
   * the map still draws there, but the board fits and centres in the part above it.
   */
  insetBottom?: number;
}

/** The covered bottom px, kept below 60 % of the height so the board never vanishes. */
export function frameInset(frame: MapFrame): number {
  return Math.max(0, Math.min(frame.insetBottom ?? 0, frame.height * 0.6));
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The shorter screen side (px) of the uncovered area: the old square map size, used for all
 * scale calculations.
 */
export function frameSide(frame: MapFrame): number {
  return Math.max(1, Math.min(frame.width, frame.height - frameInset(frame)));
}

/** Map units per screen px. */
export function unitsPerPx(frame: MapFrame): number {
  return BOARD_UNITS / frameSide(frame);
}

/**
 * The SVG viewBox: the board's 800 units centred in the uncovered area, extended on the longer
 * side (and over the covered bottom).
 */
export function frameViewBox(frame: MapFrame): ViewBox {
  const u = unitsPerPx(frame);
  const w = Math.max(1, frame.width) * u;
  const h = Math.max(1, frame.height) * u;
  const visibleH = Math.max(1, frame.height - frameInset(frame)) * u;
  return { x: (BOARD_UNITS - w) / 2, y: (BOARD_UNITS - visibleH) / 2, w, h };
}

/** A point given in px relative to the map area's top left, in SVG (viewBox) units. */
export function screenToSvg(frame: MapFrame, px: number, py: number): { x: number; y: number } {
  const vb = frameViewBox(frame);
  const u = unitsPerPx(frame);
  return { x: vb.x + px * u, y: vb.y + py * u };
}

/** Screen px offset of the centred square inside the area (where SVG unit 0 lies at zoom 1, pan 0). */
export function squareOffset(frame: MapFrame): { x: number; y: number } {
  const side = frameSide(frame);
  return { x: (frame.width - side) / 2, y: (frame.height - frameInset(frame) - side) / 2 };
}

/** The part of the board (map units, before the camera) that is on screen. */
export function visibleWorldBounds(frame: MapFrame, camera: CameraState): VisibleBounds {
  const vb = frameViewBox(frame);
  const z = camera.zoom || 1;
  return {
    minX: (vb.x - camera.panX) / z,
    minY: (vb.y - camera.panY) / z,
    maxX: (vb.x + vb.w - camera.panX) / z,
    maxY: (vb.y + vb.h - camera.panY) / z,
  };
}

/**
 * Keeps the centre of the view within the board plus a margin of `PAN_MARGIN_SHARE` of the
 * visible size, so an edge planet can be centred but the board never gets lost off screen.
 * Returns the same object when nothing changes.
 */
export function clampCamera(camera: CameraState, frame: MapFrame, share = PAN_MARGIN_SHARE): CameraState {
  const vb = frameViewBox(frame);
  const z = camera.zoom || 1;
  const centreX = vb.x + vb.w / 2;
  const centreY = vb.y + vb.h / 2;
  const clampAxis = (pan: number, centre: number, visible: number) => {
    const margin = share * visible;
    const lo = centre - BOARD_UNITS * z - margin;
    const hi = centre + margin;
    return Math.max(lo, Math.min(hi, pan));
  };
  const panX = clampAxis(camera.panX, centreX, vb.w);
  const panY = clampAxis(camera.panY, centreY, vb.h);
  return panX === camera.panX && panY === camera.panY ? camera : { ...camera, panX, panY };
}

/** A rectangle in map units (before the camera). */
export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** The bounds of some points, grown by `pad` map units on every side. */
export function boundsOf(points: readonly { x: number; y: number }[], pad = 0): WorldBounds | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    minX: Math.min(...xs) - pad,
    minY: Math.min(...ys) - pad,
    maxX: Math.max(...xs) + pad,
    maxY: Math.max(...ys) + pad,
  };
}

/**
 * The camera that shows `bounds` as large as possible in the uncovered part of the map area,
 * centred there, with the zoom kept within [minZoom, maxZoom] (T179: fly into a sub-sector).
 */
export function cameraToFit(
  bounds: WorldBounds,
  frame: MapFrame,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): CameraState {
  const vb = frameViewBox(frame);
  const visibleH = Math.max(1, frame.height - frameInset(frame)) * unitsPerPx(frame);
  const w = Math.max(1e-6, bounds.maxX - bounds.minX);
  const h = Math.max(1e-6, bounds.maxY - bounds.minY);
  const zoom = Math.max(minZoom, Math.min(maxZoom, vb.w / w, visibleH / h));
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { zoom, panX: vb.x + vb.w / 2 - cx * zoom, panY: vb.y + visibleH / 2 - cy * zoom };
}

/** The camera at `zoom` (kept within its limits) with `point` in the middle of the uncovered area (T180). */
export function cameraToCentre(
  point: { x: number; y: number },
  zoom: number,
  frame: MapFrame,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): CameraState {
  const vb = frameViewBox(frame);
  const visibleH = Math.max(1, frame.height - frameInset(frame)) * unitsPerPx(frame);
  const z = Math.max(minZoom, Math.min(maxZoom, zoom));
  return { zoom: z, panX: vb.x + vb.w / 2 - point.x * z, panY: vb.y + visibleH / 2 - point.y * z };
}
