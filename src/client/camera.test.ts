import { describe, it, expect } from "vitest";
import {
  calculateZoom,
  calculatePan,
  DEFAULT_CAMERA,
  COMPACT_DEFAULT_CAMERA,
  defaultCameraForLayout,
  MIN_ZOOM,
  MAX_ZOOM,
  wheelZoomFactor,
  pinchCamera,
} from "./camera.js";

describe("Camera zoom and pan calculations", () => {
  it("keeps focal point stationary during zoom at center (400, 400)", () => {
    const initial = { zoom: 1, panX: 0, panY: 0 };
    const zoomed = calculateZoom(initial, 400, 400, 2);

    expect(zoomed.zoom).toBe(2);
    // At center, panX = 400 - 400 * 2 = -400
    expect(zoomed.panX).toBe(-400);
    expect(zoomed.panY).toBe(-400);

    // Verify center point (400, 400) maps to (400, 400)
    const screenX = 400 * zoomed.zoom + zoomed.panX;
    const screenY = 400 * zoomed.zoom + zoomed.panY;
    expect(screenX).toBe(400);
    expect(screenY).toBe(400);
  });

  it("keeps an off-center focal point stationary during zoom", () => {
    const initial = { zoom: 1.5, panX: -100, panY: 50 };
    const focalX = 250;
    const focalY = 600;

    // World coordinate before zoom
    const worldX = (focalX - initial.panX) / initial.zoom;
    const worldY = (focalY - initial.panY) / initial.zoom;

    const zoomed = calculateZoom(initial, focalX, focalY, 1.2);

    // World coordinate after zoom should still project to focalX, focalY
    const projectedX = worldX * zoomed.zoom + zoomed.panX;
    const projectedY = worldY * zoomed.zoom + zoomed.panY;

    expect(projectedX).toBeCloseTo(focalX, 5);
    expect(projectedY).toBeCloseTo(focalY, 5);
  });

  it("clamps zoom to MIN_ZOOM and MAX_ZOOM bounds", () => {
    const zoomedOut = calculateZoom({ zoom: 0.6, panX: 0, panY: 0 }, 400, 400, 0.1);
    expect(zoomedOut.zoom).toBe(MIN_ZOOM);

    const zoomedIn = calculateZoom({ zoom: 3.0, panX: 0, panY: 0 }, 400, 400, 10);
    expect(zoomedIn.zoom).toBe(MAX_ZOOM);
  });

  it("returns unchanged state when zoom is already at limit", () => {
    const atMax = { zoom: MAX_ZOOM, panX: -50, panY: 20 };
    const result = calculateZoom(atMax, 400, 400, 1.5);
    expect(result).toBe(atMax);
  });

  it("calculates pan translation accurately scaled to container size", () => {
    const initial = { zoom: 1, panX: 0, panY: 0 };

    // When container width is 800 (1:1 with viewBox)
    const panned1 = calculatePan(initial, 30, -15, 800, 800);
    expect(panned1.panX).toBe(30);
    expect(panned1.panY).toBe(-15);

    // When container width is 400 (scaled 2:1)
    const panned2 = calculatePan(initial, 30, -15, 400, 800);
    expect(panned2.panX).toBe(60);
    expect(panned2.panY).toBe(-30);
  });
});

describe("wheelZoomFactor", () => {
  it("zooms in for negative deltaY and out for positive deltaY", () => {
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(0)).toBe(1);
  });

  it("is symmetric: zooming in then out by the same delta returns to the start", () => {
    expect(wheelZoomFactor(-40) * wheelZoomFactor(40)).toBeCloseTo(1, 10);
  });

  it("gives a mouse-wheel notch (100px) a moderate step of 10-25%", () => {
    const f = wheelZoomFactor(-100);
    expect(f).toBeGreaterThan(1.1);
    expect(f).toBeLessThan(1.25);
  });

  it("makes a trackpad's tiny events add up smoothly instead of one fixed step each", () => {
    // 10 events of 2px used to be 10 fixed x1.15 steps (x4.05). Now it is a ~3% change.
    let zoom = 1;
    for (let i = 0; i < 10; i++) zoom *= wheelZoomFactor(-2);
    expect(zoom).toBeGreaterThan(1);
    expect(zoom).toBeLessThan(1.05);
  });

  it("caps the per-event step so a fast fling can't jump the zoom", () => {
    expect(wheelZoomFactor(-5000)).toBe(wheelZoomFactor(-100));
    expect(wheelZoomFactor(5000)).toBe(wheelZoomFactor(100));
  });

  it("normalises line and page delta modes to pixels", () => {
    expect(wheelZoomFactor(-3, 1)).toBeCloseTo(wheelZoomFactor(-48, 0), 10);
    expect(wheelZoomFactor(-1, 2)).toBeCloseTo(wheelZoomFactor(-100, 0), 10);
  });

  it("applies a higher gain to ctrl+wheel (trackpad pinch)", () => {
    expect(wheelZoomFactor(-5, 0, true)).toBeGreaterThan(wheelZoomFactor(-5, 0, false));
  });
});

describe("pinchCamera", () => {
  it("zooms in around stationary midpoint when fingers spread apart", () => {
    const startCamera = { zoom: 1, panX: 0, panY: 0 };
    // Start midpoint at (400, 400), distance 200
    const startP1 = { x: 300, y: 400 };
    const startP2 = { x: 500, y: 400 };
    // Double distance to 400, same midpoint
    const currP1 = { x: 200, y: 400 };
    const currP2 = { x: 600, y: 400 };

    const result = pinchCamera(startCamera, startP1, startP2, currP1, currP2, 800, 800);
    expect(result.zoom).toBe(2);
    // Center point (400, 400) remains invariant: pan = 400 - 400 * 2 = -400
    expect(result.panX).toBe(-400);
    expect(result.panY).toBe(-400);
  });

  it("handles simultaneous pinch-zoom and pan", () => {
    const startCamera = { zoom: 1, panX: 0, panY: 0 };
    const startP1 = { x: 100, y: 100 };
    const startP2 = { x: 300, y: 100 }; // mid = (200, 100), dist = 200

    // Zoom factor 1.5 (dist = 300), mid moves to (250, 150) (+50, +50 pan)
    const currP1 = { x: 100, y: 150 };
    const currP2 = { x: 400, y: 150 };

    const result = pinchCamera(startCamera, startP1, startP2, currP1, currP2, 800, 800);
    expect(result.zoom).toBe(1.5);
    // World point at start: (200 - 0)/1 = 200, (100 - 0)/1 = 100
    // After zoom and pan, projects to: 200 * 1.5 + panX = 250 => panX = -50
    // 100 * 1.5 + panY = 150 => panY = 0
    expect(result.panX).toBeCloseTo(-50, 5);
    expect(result.panY).toBeCloseTo(0, 5);
  });

  it("clamps zoom to MIN_ZOOM and MAX_ZOOM", () => {
    const startCamera = { zoom: 1, panX: 0, panY: 0 };
    const startP1 = { x: 300, y: 400 };
    const startP2 = { x: 500, y: 400 };

    // Huge spread (factor 10)
    const wideP1 = { x: 0, y: 400 };
    const wideP2 = { x: 2000, y: 400 };
    const clampedMax = pinchCamera(startCamera, startP1, startP2, wideP1, wideP2, 800, 800);
    expect(clampedMax.zoom).toBe(MAX_ZOOM);

    // Tiny pinch (factor 0.1)
    const tinyP1 = { x: 395, y: 400 };
    const tinyP2 = { x: 405, y: 400 };
    const clampedMin = pinchCamera(startCamera, startP1, startP2, tinyP1, tinyP2, 800, 800);
    expect(clampedMin.zoom).toBe(MIN_ZOOM);
  });

  it("handles degenerate zero distance gracefully as pure pan", () => {
    const startCamera = { zoom: 1.2, panX: -20, panY: 30 };
    const p1 = { x: 100, y: 100 };
    const p2 = { x: 100, y: 100 };
    const curr1 = { x: 150, y: 120 };
    const curr2 = { x: 150, y: 120 };

    const result = pinchCamera(startCamera, p1, p2, curr1, curr2, 800, 800);
    expect(result.zoom).toBe(1.2);
    expect(result.panX).toBe(startCamera.panX + 50);
    expect(result.panY).toBe(startCamera.panY + 20);
  });

  it("provides appropriate default camera per layout", () => {
    expect(defaultCameraForLayout(false)).toEqual(DEFAULT_CAMERA);
    expect(defaultCameraForLayout(true)).toEqual(COMPACT_DEFAULT_CAMERA);
    expect(COMPACT_DEFAULT_CAMERA.zoom).toBeGreaterThan(1);
    // Preserves center at (400, 400)
    expect(400 * COMPACT_DEFAULT_CAMERA.zoom + COMPACT_DEFAULT_CAMERA.panX).toBe(400);
    expect(400 * COMPACT_DEFAULT_CAMERA.zoom + COMPACT_DEFAULT_CAMERA.panY).toBe(400);
  });
});

