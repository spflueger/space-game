import { describe, it, expect } from "vitest";
import {
  BOARD_UNITS,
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
