import { describe, expect, it } from "vitest";
import { MID_DETAIL_PX, NEAR_DETAIL_PX, mapDetailAt, mapDetailLevel, homeCamera, nearestPlanetWithin, startCamera, zoomInLimit, MIN_SPACINGS_ON_SCREEN, planetDetailParts, planetSpacing, zoomForSpacingPx } from "./mapDetail.js";
import { unitsPerPx } from "./mapFrame.js";
import { generateLayout } from "../map/layout.js";
import { DEFAULT_CONFIG } from "../config.js";
import { MAP_EDGE_MARGIN } from "./render.js";

function grid(n: number, step: number) {
  const ps: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) ps.push({ x: i * step, y: j * step });
  return ps;
}

/** Planet positions as `toRenderModel` places them on the 800-unit board */
function boardPoints(playerCount: number, planetCount: number) {
  const ps = Object.values(generateLayout({ ...DEFAULT_CONFIG, playerCount, planetCount, seed: 7 }).planets);
  const pos = ps.map((p) => ({ x: (p.position?.x ?? 0.5) - 0.5, y: (p.position?.y ?? 0.5) - 0.5 }));
  const max = Math.max(...pos.map((p) => Math.hypot(p.x, p.y)));
  const scale = (400 - MAP_EDGE_MARGIN) / max;
  return pos.map((p) => ({ x: 400 + p.x * scale, y: 400 + p.y * scale }));
}

describe("planetSpacing", () => {
  it("is the grid step on a regular grid", () => {
    expect(planetSpacing(grid(4, 50))).toBe(50);
  });

  it("is the distance of two planets, and Infinity for fewer", () => {
    expect(planetSpacing([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBe(5);
    expect(planetSpacing([{ x: 0, y: 0 }])).toBe(Infinity);
    expect(planetSpacing([])).toBe(Infinity);
  });

  it("takes the median, so one tight pair does not shrink it", () => {
    const ps = [...grid(3, 100), { x: 1, y: 0 }];
    expect(planetSpacing(ps)).toBe(100);
  });

  it("shrinks as the board holds more planets", () => {
    expect(planetSpacing(boardPoints(4, 100))).toBeLessThan(planetSpacing(boardPoints(4, 12)) / 2);
  });
});

describe("mapDetailLevel", () => {
  it("has limits at the constants", () => {
    expect(mapDetailLevel(NEAR_DETAIL_PX)).toBe("near");
    expect(mapDetailLevel(NEAR_DETAIL_PX - 0.1)).toBe("mid");
    expect(mapDetailLevel(MID_DETAIL_PX)).toBe("mid");
    expect(mapDetailLevel(MID_DETAIL_PX - 0.1)).toBe("far");
    expect(mapDetailLevel(Infinity)).toBe("near");
  });

  it("shows a 12-planet map in full at the default zoom on desktop and phone", () => {
    const spacing = planetSpacing(boardPoints(4, 12));
    expect(mapDetailAt(spacing, 800 / 900, 1)).toBe("near"); // desktop, 900 px map
    expect(mapDetailAt(spacing, 800 / 375, 1.15)).toBe("near"); // phone, compact default camera
  });

  it("drops details on a 100-planet phone map at zoom 1 and brings them back zoomed in", () => {
    const spacing = planetSpacing(boardPoints(4, 100));
    expect(mapDetailAt(spacing, 800 / 375, 1)).toBe("far");
    expect(mapDetailAt(spacing, 800 / 375, 3.5)).toBe("near");
  });
});

describe("planetDetailParts", () => {
  it("drops the badge at mid and the name too at far", () => {
    expect(planetDetailParts("near")).toEqual({ badge: true, name: true });
    expect(planetDetailParts("mid")).toEqual({ badge: false, name: true });
    expect(planetDetailParts("far")).toEqual({ badge: false, name: false });
  });

  it("keeps every detail of a focused planet", () => {
    expect(planetDetailParts("far", true)).toEqual({ badge: true, name: true });
  });
});

describe("nearestPlanetWithin", () => {
  const ps = [{ id: "a", x: 0, y: 0 }, { id: "b", x: 10, y: 0 }];
  it("takes the closest point within the distance", () => {
    expect(nearestPlanetWithin(ps, 7, 0, 5)?.id).toBe("b");
    expect(nearestPlanetWithin(ps, 2, 1, 5)?.id).toBe("a");
  });
  it("is null when nothing is close enough", () => {
    expect(nearestPlanetWithin(ps, 50, 50, 5)).toBeNull();
    expect(nearestPlanetWithin([], 0, 0, Infinity)).toBeNull();
  });
});

describe("zoomForSpacingPx", () => {
  it("is the zoom that puts the spacing at the wanted px", () => {
    const z = zoomForSpacingPx(50, 2, NEAR_DETAIL_PX);
    expect(mapDetailAt(50, 2, z)).toBe("near");
    expect(mapDetailAt(50, 2, z * 0.99)).toBe("mid");
  });
  it("is 1 without a spacing", () => {
    expect(zoomForSpacingPx(Infinity, 2, 70)).toBe(1);
  });
});

describe("startCamera (T182)", () => {
  const defaultCamera = { zoom: 1, panX: 0, panY: 0 };
  const phone = { width: 375, height: 700 };

  it("shows the whole board when its planets are at full detail", () => {
    const pts = boardPoints(4, 12);
    const input = { home: pts[0]!, spacingUnits: planetSpacing(pts), frame: phone, defaultCamera, maxZoom: 3.5 };
    expect(startCamera(input)).toBe(defaultCamera);
  });

  it("starts a dense map at the capital at near detail", () => {
    const pts = boardPoints(4, 100);
    const spacing = planetSpacing(pts);
    const input = { home: pts[0]!, spacingUnits: spacing, frame: phone, defaultCamera, maxZoom: 10 };
    const cam = startCamera(input);
    expect(cam).toEqual(homeCamera(input));
    expect(mapDetailAt(spacing, unitsPerPx(phone), cam.zoom)).toBe("near");
    // not right at the limit, where rounding could fall back to mid
    expect(mapDetailAt(spacing, unitsPerPx(phone), cam.zoom / 1.05)).toBe("near");
  });

  it("keeps the whole board without a capital", () => {
    const pts = boardPoints(4, 100);
    expect(startCamera({ home: null, spacingUnits: planetSpacing(pts), frame: phone, defaultCamera, maxZoom: 10 })).toBe(
      defaultCamera
    );
  });
});

describe("zoomInLimit (owner 2026-12-20)", () => {
  const desktop = { width: 1400, height: 900 };
  const phone = { width: 390, height: 800 };

  it("stops where the shorter side still shows a few planet spacings", () => {
    const z = zoomInLimit(100, desktop, 1, 10);
    expect(z).toBeCloseTo(800 / (MIN_SPACINGS_ON_SCREEN * 100));
  });

  it("still allows the Home view's zoom and the default camera", () => {
    // 50-unit spacing on a phone: the Home view needs more than the few-planets zoom
    const spacing = 50;
    const z = zoomInLimit(spacing, phone, 1.15, 20);
    expect(mapDetailAt(spacing, unitsPerPx(phone), z)).toBe("near");
    expect(zoomInLimit(1000, phone, 1.15, 20)).toBe(1.15);
  });

  it("never goes above the hard maximum, and is it without a spacing", () => {
    expect(zoomInLimit(1, desktop, 1, 3.5)).toBe(3.5);
    expect(zoomInLimit(undefined, desktop, 1, 3.5)).toBe(3.5);
    expect(zoomInLimit(Infinity, desktop, 1, 3.5)).toBe(3.5);
  });
});
