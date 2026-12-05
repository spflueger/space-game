import { describe, it, expect } from "vitest";
import {
  calculateZoom,
  calculatePan,
  DEFAULT_CAMERA,
  MIN_ZOOM,
  MAX_ZOOM,
  wheelZoomFactor,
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
