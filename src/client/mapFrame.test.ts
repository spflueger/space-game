import { describe, it, expect } from "vitest";
import { MAX_ZOOM, MIN_ZOOM } from "./camera.js";
import {
  BOARD_UNITS,
  boundsOf,
  cameraToFit,
  cameraToCentre,
  type MapFrame,
  clampCamera,
  frameSide,
  frameViewBox,
  PAN_MARGIN_SHARE,
  screenToSvg,
  squareOffset,
  unitsPerPx,
  visibleWorldBounds,
} from "./mapFrame.js";
import { fitMapArea, MIN_MAP_VIEWPORT_PX } from "./render.js";

const wide = { width: 1200, height: 600 };
const tall = { width: 500, height: 1000 };

describe("map frame filling the whole area (T97)", () => {
  it("takes the whole container minus padding, never below the minimum", () => {
    expect(fitMapArea(1216, 616, 16, 16)).toEqual(wide);
    expect(fitMapArea(100, 900, 0, 0)).toEqual({ width: MIN_MAP_VIEWPORT_PX, height: 900 });
  });

  it("shows the 800 board units on the shorter side and more space on the longer one", () => {
    expect(frameSide(wide)).toBe(600);
    expect(unitsPerPx(wide)).toBeCloseTo(800 / 600, 9);
    const vb = frameViewBox(wide);
    expect(vb.h).toBeCloseTo(BOARD_UNITS, 9);
    expect(vb.w).toBeCloseTo(1600, 9);
    // The board stays centred: the viewBox centre is the board centre
    expect(vb.x + vb.w / 2).toBeCloseTo(400, 9);
    expect(vb.y + vb.h / 2).toBeCloseTo(400, 9);
    const t = frameViewBox(tall);
    expect(t.w).toBeCloseTo(BOARD_UNITS, 9);
    expect(t.y + t.h / 2).toBeCloseTo(400, 9);
    expect(frameViewBox({ width: 700, height: 700 })).toEqual({ x: 0, y: 0, w: 800, h: 800 });
  });

  it("maps screen px to SVG units consistently with the Pixi square offset", () => {
    expect(squareOffset(wide)).toEqual({ x: 300, y: 0 });
    // The left edge of the centred square is SVG x = 0
    expect(screenToSvg(wide, 300, 0).x).toBeCloseTo(0, 9);
    expect(screenToSvg(wide, 900, 600).x).toBeCloseTo(800, 9);
    expect(screenToSvg(wide, 0, 300)).toEqual({ x: -400, y: 400 });
  });

  it("reports the board part on screen for the camera", () => {
    const b = visibleWorldBounds(wide, { zoom: 1, panX: 0, panY: 0 });
    expect(b).toEqual({ minX: -400, minY: 0, maxX: 1200, maxY: 800 });
    const zoomed = visibleWorldBounds({ width: 800, height: 800 }, { zoom: 2, panX: -400, panY: -400 });
    expect(zoomed).toEqual({ minX: 200, minY: 200, maxX: 600, maxY: 600 });
  });

  it("lets the view centre go past the board edge by a share of the visible size, no further", () => {
    const frame = { width: 800, height: 800 };
    const centred = { zoom: 1, panX: 0, panY: 0 };
    expect(clampCamera(centred, frame)).toBe(centred);
    // Centre an edge planet at world x = 60: pan = 400 - 60 = 340, inside the margin
    const edge = { zoom: 1, panX: 340, panY: -340 };
    expect(clampCamera(edge, frame)).toBe(edge);
    const tooFar = clampCamera({ zoom: 1, panX: 5000, panY: -5000 }, frame);
    const margin = PAN_MARGIN_SHARE * 800;
    expect(tooFar.panX).toBeCloseTo(400 + margin, 9);
    expect(tooFar.panY).toBeCloseTo(400 - 800 - margin, 9);
    // The board is still partly on screen
    const bounds = visibleWorldBounds(frame, tooFar);
    expect(bounds.maxX).toBeGreaterThan(0);
    expect(bounds.minY).toBeLessThan(800);
  });
});

describe("map frame with a covered bottom (floating card bar)", () => {
  // 1200 × 800 area, the bottom 200 px under the bar: the board fits the 600 px above it
  const covered = { width: 1200, height: 800, insetBottom: 200 };

  it("fits the board into the uncovered part", () => {
    expect(frameSide(covered)).toBe(600);
    expect(unitsPerPx(covered)).toBeCloseTo(800 / 600, 9);
  });

  it("centres the board above the bar while the view still covers the whole area", () => {
    const vb = frameViewBox(covered);
    expect(vb.h).toBeCloseTo(800 * (800 / 600), 9);
    // Screen y = 300 (middle of the uncovered part) is the board centre
    expect(screenToSvg(covered, 600, 300).y).toBeCloseTo(400, 9);
    expect(screenToSvg(covered, 600, 0).y).toBeCloseTo(0, 9);
    expect(screenToSvg(covered, 600, 600).y).toBeCloseTo(800, 9);
  });

  it("keeps the SVG and the Pixi square offset in step", () => {
    const off = squareOffset(covered);
    expect(off).toEqual({ x: 300, y: 0 });
    expect(screenToSvg(covered, off.x, off.y).x).toBeCloseTo(0, 9);
    expect(screenToSvg(covered, off.x, off.y).y).toBeCloseTo(0, 9);
  });

  it("never lets the cover take more than 60 % of the height", () => {
    expect(frameSide({ width: 1200, height: 800, insetBottom: 5000 })).toBeCloseTo(320, 9);
    expect(frameSide({ width: 1200, height: 800, insetBottom: -50 })).toBe(800);
  });
});

describe("cameraToFit (T179)", () => {
  /** Screen px of a world point under a camera */
  const toScreen = (frame: MapFrame, cam: { zoom: number; panX: number; panY: number }, x: number, y: number) => {
    const vb = frameViewBox(frame);
    const u = unitsPerPx(frame);
    return { x: (cam.panX + x * cam.zoom - vb.x) / u, y: (cam.panY + y * cam.zoom - vb.y) / u };
  };

  it("centres the bounds and fills the shorter fit on a wide frame", () => {
    const frame = { width: 1600, height: 800 };
    const cam = cameraToFit({ minX: 300, minY: 300, maxX: 500, maxY: 400 }, frame);
    const c = toScreen(frame, cam, 400, 350);
    expect(c.x).toBeCloseTo(800);
    expect(c.y).toBeCloseTo(400);
    // height 100 units on 800 px: zoom 8 hits the maximum
    expect(cam.zoom).toBe(MAX_ZOOM);
  });

  it("fits a large area by its wider side on a tall frame", () => {
    const frame = { width: 400, height: 900 };
    const cam = cameraToFit({ minX: 0, minY: 0, maxX: 600, maxY: 300 }, frame);
    const left = toScreen(frame, cam, 0, 150);
    const right = toScreen(frame, cam, 600, 150);
    expect(left.x).toBeCloseTo(0);
    expect(right.x).toBeCloseTo(400);
    expect(left.y).toBeCloseTo(450);
  });

  it("keeps the zoom within its limits, also for a single point", () => {
    const frame = { width: 800, height: 800 };
    expect(cameraToFit({ minX: 0, minY: 0, maxX: 8000, maxY: 8000 }, frame).zoom).toBe(MIN_ZOOM);
    const one = cameraToFit(boundsOf([{ x: 100, y: 100 }])!, frame);
    expect(one.zoom).toBe(MAX_ZOOM);
    expect(toScreen(frame, one, 100, 100).x).toBeCloseTo(400);
  });

  it("centres in the part above a covered bottom", () => {
    const frame = { width: 800, height: 1000, insetBottom: 200 };
    const cam = cameraToFit({ minX: 350, minY: 350, maxX: 450, maxY: 450 }, frame, 0.5, 2);
    expect(toScreen(frame, cam, 400, 400).y).toBeCloseTo(400);
  });

  it("boundsOf pads the points and is null without points", () => {
    expect(boundsOf([{ x: 0, y: 5 }, { x: 10, y: -5 }], 2)).toEqual({ minX: -2, minY: -7, maxX: 12, maxY: 7 });
    expect(boundsOf([])).toBeNull();
  });
});

describe("cameraToCentre (T180)", () => {
  it("puts the point in the middle of the uncovered area at the clamped zoom", () => {
    const frame = { width: 1200, height: 900, insetBottom: 100 };
    const cam = cameraToCentre({ x: 650, y: 200 }, 9, frame);
    expect(cam.zoom).toBe(MAX_ZOOM);
    const vb = frameViewBox(frame);
    const u = unitsPerPx(frame);
    expect((cam.panX + 650 * cam.zoom - vb.x) / u).toBeCloseTo(600);
    expect((cam.panY + 200 * cam.zoom - vb.y) / u).toBeCloseTo(400);
  });
});
