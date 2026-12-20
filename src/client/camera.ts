export interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

export const DEFAULT_CAMERA: CameraState = {
  zoom: 1,
  panX: 0,
  panY: 0,
};

/** Default camera on compact mobile layouts: slightly zoomed in to make planets finger-sized. */
export const COMPACT_DEFAULT_CAMERA: CameraState = {
  zoom: 1.15,
  panX: 400 - 400 * 1.15, // -60
  panY: 400 - 400 * 1.15, // -60
};

export function defaultCameraForLayout(compact: boolean): CameraState {
  return compact ? COMPACT_DEFAULT_CAMERA : DEFAULT_CAMERA;
}


export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3.5;

/** Zoom maximum of a map whose planets are drawn at `planetScale` (T181): they can be zoomed to the same size. */
export function maxZoomFor(planetScale = 1): number {
  return MAX_ZOOM / Math.max(0.05, Math.min(1, planetScale));
}

/** Pointer travel (screen px) before a press on the background becomes a pan instead of a click. */
export const PAN_DRAG_THRESHOLD_PX = 5;

const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;
/** Largest wheel delta (px) counted per event, so one notch or a fling can't jump the zoom. */
const WHEEL_MAX_DELTA_PX = 100;
/** Zoom sensitivity per px of wheel delta. A 100px mouse-wheel notch is about x1.16. */
const WHEEL_ZOOM_PER_PX = 0.0015;
/** Trackpad pinch arrives as ctrl+wheel with small deltas, so it needs more gain. */
const PINCH_ZOOM_PER_PX = 0.01;

/**
 * Converts one wheel event into a zoom factor (>1 zooms in, <1 zooms out).
 * The factor scales with the wheel delta, so a trackpad's stream of tiny events
 * adds up to a smooth zoom instead of one fixed step per event.
 */
export function wheelZoomFactor(
  deltaY: number,
  deltaMode: number = 0,
  ctrlKey = false
): number {
  const px =
    deltaMode === 1 ? deltaY * WHEEL_LINE_PX : deltaMode === 2 ? deltaY * WHEEL_PAGE_PX : deltaY;
  const clamped = Math.max(-WHEEL_MAX_DELTA_PX, Math.min(WHEEL_MAX_DELTA_PX, px));
  return Math.exp(-clamped * (ctrlKey ? PINCH_ZOOM_PER_PX : WHEEL_ZOOM_PER_PX));
}

/**
 * Calculates new camera state when zooming towards a focal point in SVG viewBox coordinates.
 * Keeps the world point under (focalSvgX, focalSvgY) stationary during the zoom.
 */
export function calculateZoom(
  current: CameraState,
  focalSvgX: number,
  focalSvgY: number,
  zoomFactor: number,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): CameraState {
  const newZoom = Math.max(minZoom, Math.min(maxZoom, current.zoom * zoomFactor));
  if (Math.abs(newZoom - current.zoom) < 1e-6) {
    return current;
  }

  // The world point under the focal point before zoom
  const worldX = (focalSvgX - current.panX) / current.zoom;
  const worldY = (focalSvgY - current.panY) / current.zoom;

  // New pan so the same world point remains under focal point
  const newPanX = focalSvgX - worldX * newZoom;
  const newPanY = focalSvgY - worldY * newZoom;

  return {
    zoom: newZoom,
    panX: newPanX,
    panY: newPanY,
  };
}

/**
 * Calculates new camera state when panning by delta screen pixels.
 */
export function calculatePan(
  current: CameraState,
  deltaScreenX: number,
  deltaScreenY: number,
  containerWidth: number,
  viewBoxWidth = 800
): CameraState {
  const scale = viewBoxWidth / (containerWidth || viewBoxWidth);
  return {
    ...current,
    panX: current.panX + deltaScreenX * scale,
    panY: current.panY + deltaScreenY * scale,
  };
}

export interface Point {
  x: number;
  y: number;
}

export function distance(p1: Point, p2: Point): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

export function midpoint(p1: Point, p2: Point): Point {
  return {
    x: (p1.x + p2.x) / 2,
    y: (p1.y + p2.y) / 2,
  };
}

/**
 * Calculates new camera state from a two-finger pinch gesture.
 * - Zooms by current distance / start distance around the current midpoint in SVG space.
 * - Pans by the movement of the midpoint.
 * - Clamps zoom to [minZoom, maxZoom].
 */
export function pinchCamera(
  startCamera: CameraState,
  startP1: Point,
  startP2: Point,
  currP1: Point,
  currP2: Point,
  containerWidth: number,
  viewBoxWidth = 800,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): CameraState {
  const startDist = distance(startP1, startP2);
  const currDist = distance(currP1, currP2);

  const scale = viewBoxWidth / (containerWidth || viewBoxWidth);

  // Fallback to pure pan if start points were identical / degenerate
  if (startDist < 1e-4 || currDist < 1e-4) {
    const startMid = midpoint(startP1, startP2);
    const currMid = midpoint(currP1, currP2);
    return {
      ...startCamera,
      panX: startCamera.panX + (currMid.x - startMid.x) * scale,
      panY: startCamera.panY + (currMid.y - startMid.y) * scale,
    };
  }

  const rawZoomFactor = currDist / startDist;
  const targetZoom = startCamera.zoom * rawZoomFactor;
  const clampedZoom = Math.max(minZoom, Math.min(maxZoom, targetZoom));
  const effectiveFactor = clampedZoom / startCamera.zoom;

  const startMidScreen = midpoint(startP1, startP2);
  const currMidScreen = midpoint(currP1, currP2);

  // SVG coordinates of the start midpoint relative to container
  const startMidSvg = {
    x: startMidScreen.x * scale,
    y: startMidScreen.y * scale,
  };
  const currMidSvg = {
    x: currMidScreen.x * scale,
    y: currMidScreen.y * scale,
  };

  // World coordinate under the start midpoint
  const worldX = (startMidSvg.x - startCamera.panX) / startCamera.zoom;
  const worldY = (startMidSvg.y - startCamera.panY) / startCamera.zoom;

  // New pan so the world point projects to currMidSvg after zoom
  return {
    zoom: clampedZoom,
    panX: currMidSvg.x - worldX * clampedZoom,
    panY: currMidSvg.y - worldY * clampedZoom,
  };
}

