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

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3.5;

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
