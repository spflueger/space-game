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
