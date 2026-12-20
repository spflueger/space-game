import { describe, it, expect } from "vitest";
import {
  toRenderModel,
  PLAYER_COLORS,
  calculateForcePresets,
  calculateActionBubbles,
  actionPopupCloseAnchor,
  pairShift,
  zoomFollowScale,
  mapLabelScale,
  mapBubbleScale,
  MAP_LABEL_PX,
  BUBBLE_DISC_PX,
  getReachablePlanetIds,
  getPlanetDisplayName,
  formatOrderDisplay,
  BUBBLE_GEOMETRY,
  STEPPER_OFFSET,
  MAP_EDGE_MARGIN,
  MIN_MAP_VIEWPORT_PX,
  fitMapViewportSize,
  planetHitRadius,
  findClosestPlanetAtPoint,
  fontCounterScale,
} from "./render.js";
import type { PlayerView } from "../engine/view.js";

describe("toRenderModel", () => {
  const mockView: PlayerView = {
    round: 1,
    playerId: "player-1",
    actionBudget: 1,
    isGameOver: false,
    winnerId: null,
    players: {
      "player-1": { id: "player-1", name: "P1", isAlive: true },
      "player-2": { id: "player-2", name: "P2", isAlive: true },
    },
    fleets: [],
    planets: {
      "p-0": {
        id: "p-0",
        name: "Home 1",
        ownerId: "player-1",
        forces: 10,
        productionRate: 1,
        position: { x: 0.2, y: 0.2 },
      },
      "p-1": {
        id: "p-1",
        name: "Neutral 1",
        ownerId: null,
        forces: null, // fog hidden
        productionRate: 1,
        position: { x: 0.8, y: 0.8 },
      },
    },
    routes: [
      { from: "p-0", to: "p-1", distance: 1 },
      { from: "p-1", to: "p-0", distance: 1 },
    ],
  };

  it("converts normalized coordinates to pixel dimensions", () => {
    const model = toRenderModel(mockView, 500, 500);
    expect(model.width).toBe(500);
    expect(model.height).toBe(500);
    expect(model.planets).toHaveLength(2);

    const p0 = model.planets.find((p) => p.id === "p-0")!;
    expect(p0.isOwned).toBe(true);
    expect(p0.forcesDisplay).toBe("10");
    expect(p0.color).toBe(PLAYER_COLORS["player-1"]);

    const p1 = model.planets.find((p) => p.id === "p-1")!;
    expect(p1.isOwned).toBe(false);
    expect(p1.forcesDisplay).toBe("?");
    expect(p1.color).toBe(PLAYER_COLORS.neutral);
  });

  it("marks only the viewer's capital: the home planet, or where it was moved", () => {
    const home = { ...mockView, players: { ...mockView.players, "player-1": { ...mockView.players["player-1"]!, homePlanetId: "p-0" } } };
    expect(toRenderModel(home).planets.filter((p) => p.capital).map((p) => p.id)).toEqual(["p-0"]);
    const moved = { ...home, players: { ...home.players, "player-1": { ...home.players["player-1"]!, capitalPlanetId: "p-1" } } };
    expect(toRenderModel(moved).planets.filter((p) => p.capital).map((p) => p.id)).toEqual(["p-1"]);
    expect(toRenderModel(mockView).planets.some((p) => p.capital)).toBe(false);
  });

  it("deduplicates bidirectional routes into single render routes", () => {
    const model = toRenderModel(mockView, 500, 500);
    expect(model.routes).toHaveLength(1);
    expect(model.routes[0]!.fromId).toBe("p-0");
    expect(model.routes[0]!.toId).toBe("p-1");
  });

  it("scales planets outwards proportionally to fill the canvas with perimeter margins", () => {
    const model = toRenderModel(mockView, 800, 800);
    expect(model.width).toBe(800);
    expect(model.height).toBe(800);

    const p0 = model.planets.find((p) => p.id === "p-0")!;
    const p1 = model.planets.find((p) => p.id === "p-1")!;

    // Planets should be spaced comfortably across the 800x800 coordinate space
    const distance = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    expect(distance).toBeGreaterThan(400);

    // Both planets must remain inside the 800x800 boundary, no closer than MAP_EDGE_MARGIN
    for (const p of [p0, p1]) {
      expect(p.x).toBeGreaterThanOrEqual(MAP_EDGE_MARGIN);
      expect(p.x).toBeLessThanOrEqual(800 - MAP_EDGE_MARGIN);
      expect(p.y).toBeGreaterThanOrEqual(MAP_EDGE_MARGIN);
      expect(p.y).toBeLessThanOrEqual(800 - MAP_EDGE_MARGIN);
    }
  });

  it("puts the outermost planet exactly MAP_EDGE_MARGIN from the edge so the map fills its viewport", () => {
    const model = toRenderModel(mockView, 800, 800);
    const reach = Math.max(
      ...model.planets.map((p) => Math.hypot(p.x - 400, p.y - 400))
    );
    // x and y are rounded to whole pixels separately, so allow under 1px of drift
    expect(Math.abs(reach - (400 - MAP_EDGE_MARGIN))).toBeLessThan(1);
  });

  it("keeps action bubbles and their steppers inside the map for a planet anywhere on the margin ring", () => {
    const ring = 400 - MAP_EDGE_MARGIN;
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const px = Math.round(400 + ring * Math.cos(rad));
      const py = Math.round(400 + ring * Math.sin(rad));
      for (const generateCount of [0, 2]) {
        for (const bubble of calculateActionBubbles(px, py, 24, 2, 800, 800, null, generateCount)) {
          const discs = [
            { x: bubble.x, y: bubble.y, r: BUBBLE_GEOMETRY.glowRadius },
            ...bubble.steppers.map((s) => ({
              x: bubble.x + s.x,
              y: bubble.y + s.y,
              r: BUBBLE_GEOMETRY.stepperRadius,
            })),
          ];
          for (const d of discs) {
            const where = `${bubble.type} at ${deg}deg, planet (${px}, ${py}), stack ${generateCount}`;
            expect(d.x - d.r, where).toBeGreaterThanOrEqual(0);
            expect(d.y - d.r, where).toBeGreaterThanOrEqual(0);
            expect(d.x + d.r, where).toBeLessThanOrEqual(800);
            expect(d.y + d.r, where).toBeLessThanOrEqual(800);
          }
        }
      }
    }
  });

  it("keeps the planet body and its name label inside the map at the margin", () => {
    // Planet radius (max 24) plus the label below it (offset 4 + height 17) must fit in the margin
    expect(MAP_EDGE_MARGIN).toBeGreaterThanOrEqual(24 + 4 + 17);
  });

  describe("fitMapViewportSize", () => {
    it("uses the shorter side of the container minus padding", () => {
      expect(fitMapViewportSize(980, 848, 16, 16)).toBe(832);
      expect(fitMapViewportSize(600, 900, 16, 16)).toBe(584);
    });

    it("works with different horizontal and vertical padding", () => {
      expect(fitMapViewportSize(1000, 1000, 20, 40)).toBe(960);
    });

    it("floors fractional sizes to whole pixels", () => {
      expect(fitMapViewportSize(500.7, 700, 0, 0)).toBe(500);
    });

    it("never goes below the minimum size", () => {
      expect(fitMapViewportSize(100, 100, 16, 16)).toBe(MIN_MAP_VIEWPORT_PX);
      expect(fitMapViewportSize(0, 0)).toBe(MIN_MAP_VIEWPORT_PX);
    });
  });

  it("calculates force presets properly", () => {
    expect(calculateForcePresets(10)).toEqual({
      quarter: 2,
      half: 5,
      allMinusOne: 9,
      all: 10,
    });

    expect(calculateForcePresets(1)).toEqual({
      quarter: 1,
      half: 1,
      allMinusOne: 1,
      all: 1,
    });

    expect(calculateForcePresets(0)).toEqual({
      quarter: 1,
      half: 1,
      allMinusOne: 1,
      all: 0,
    });
  });

  it("resolves reachable planet ids correctly", () => {
    expect(getReachablePlanetIds(mockView, "p-0")).toEqual(["p-1"]);
    expect(getReachablePlanetIds(mockView, "p-1")).toEqual(["p-0"]);
    expect(getReachablePlanetIds(mockView, "unknown")).toEqual([]);
  });

  it("formats order display with planet names consistently", () => {
    expect(getPlanetDisplayName(mockView, "p-0")).toBe("Home 1");
    expect(getPlanetDisplayName(mockView, "p-1")).toBe("Neutral 1");
    expect(getPlanetDisplayName(mockView, "unknown")).toBe("unknown");

    expect(
      formatOrderDisplay(mockView, {
        type: "SEND_FORCES",
        planetId: "p-0",
        toPlanetId: "p-1",
        forces: 5,
      })
    ).toBe("SEND 5 from Home 1 → Neutral 1");

    expect(
      formatOrderDisplay(mockView, {
        type: "GENERATE",
        planetId: "p-0",
      })
    ).toBe("GENERATE on Home 1");

    expect(
      formatOrderDisplay(mockView, {
        type: "SCAN",
        planetId: "p-0",
      })
    ).toBe("SCAN from Home 1");
  });

  it("calculates quick action bubbles with correct labels and offset", () => {
    const bubbles = calculateActionBubbles(200, 200, 22, 3, 600, 600, "GENERATE");
    expect(bubbles).toHaveLength(2);

    const gen = bubbles.find((b) => b.type === "GENERATE")!;
    expect(gen).toBeDefined();
    expect(gen.label).toBe("+3");
    expect(gen.icon).toBe("⚙️");
    expect(gen.x).toBeLessThan(200);
    expect(gen.isActive).toBe(true);
    expect(gen.tooltip).toContain("Active");

    const scan = bubbles.find((b) => b.type === "SCAN")!;
    expect(scan).toBeDefined();
    expect(scan.label).toBe("Scan");
    expect(scan.icon).toBe("📡");
    expect(scan.x).toBeGreaterThan(200);
    expect(scan.isActive).toBe(false);

    // If near top, positions below planet
    const topBubbles = calculateActionBubbles(100, 20, 22, 2, 600, 600);
    const topGen = topBubbles.find((b) => b.type === "GENERATE")!;
    expect(topGen.y).toBeGreaterThan(20);
    expect(topGen.isActive).toBe(false);

    // Test stacking: 3 stacks of +2 bonus -> label is +6, stackCount is 3, includes decrement and increment steppers
    const stackedBubbles = calculateActionBubbles(200, 200, 22, 2, 600, 600, "GENERATE", 3);
    const stackedGen = stackedBubbles.find((b) => b.type === "GENERATE")!;
    expect(stackedGen.label).toBe("+6");
    expect(stackedGen.stackCount).toBe(3);
    expect(stackedGen.isActive).toBe(true);
    expect(stackedGen.tooltip).toContain("3x stacked");
    expect(stackedGen.steppers).toHaveLength(2);
    expect(stackedGen.steppers.some((s) => s.type === "decrement")).toBe(true);
    expect(stackedGen.steppers.some((s) => s.type === "increment")).toBe(true);

    // When 0 stacks, only '+' increment stepper is present
    const zeroBubbles = calculateActionBubbles(200, 200, 22, 2, 600, 600, null, 0);
    const zeroGen = zeroBubbles.find((b) => b.type === "GENERATE")!;
    expect(zeroGen.steppers).toHaveLength(1);
    expect(zeroGen.steppers[0]!.type).toBe("increment");

    // Both GENERATE and SCAN active simultaneously on the same planet
    const bothActive = calculateActionBubbles(200, 200, 22, 2, 600, 600, "GENERATE", 2, 1, true);
    const bothGen = bothActive.find((b) => b.type === "GENERATE")!;
    const bothScan = bothActive.find((b) => b.type === "SCAN")!;
    expect(bothGen.isActive).toBe(true);
    expect(bothGen.stackCount).toBe(2);
    expect(bothScan.isActive).toBe(true);
    expect(bothScan.stackCount).toBe(1);
  });
});


describe("action bubble geometry", () => {
  const { radius, stepperRadius } = BUBBLE_GEOMETRY;
  const bubbles = calculateActionBubbles(400, 400, 22, 2, 800, 800, "GENERATE", 2);

  it("places steppers outside their bubble disc, not overlapping it", () => {
    const gen = bubbles.find((b) => b.type === "GENERATE")!;
    expect(gen.steppers).toHaveLength(2);
    for (const s of gen.steppers) {
      expect(Math.hypot(s.x, s.y)).toBeGreaterThanOrEqual(radius + stepperRadius);
      expect(Math.abs(s.x)).toBe(STEPPER_OFFSET);
    }
  });

  it("keeps the two bubbles and the generate steppers from overlapping each other", () => {
    const gen = bubbles.find((b) => b.type === "GENERATE")!;
    const scan = bubbles.find((b) => b.type === "SCAN")!;
    expect(Math.hypot(gen.x - scan.x, gen.y - scan.y)).toBeGreaterThanOrEqual(2 * radius);
    for (const s of gen.steppers) {
      const d = Math.hypot(gen.x + s.x - scan.x, gen.y + s.y - scan.y);
      expect(d).toBeGreaterThanOrEqual(radius + stepperRadius);
    }
  });

  it("fits the icon above the label inside the disc", () => {
    const { iconY, labelY } = BUBBLE_GEOMETRY;
    expect(iconY).toBeLessThan(0);
    expect(labelY).toBeGreaterThan(0);
    expect(labelY + 6).toBeLessThan(radius); // 11px text, half-height ~6
  });

  it("keeps scaled bubbles and steppers clear of each other at scale > 1", () => {
    const scale = 1.6;
    const scaledBubbles = calculateActionBubbles(400, 400, 22, 2, 800, 800, "GENERATE", 2, scale);
    const gen = scaledBubbles.find((b) => b.type === "GENERATE")!;
    const scan = scaledBubbles.find((b) => b.type === "SCAN")!;
    for (const s of gen.steppers) {
      // Scaled world position of stepper centre
      const sx = gen.x + s.x * scale;
      const sy = gen.y + s.y * scale;
      const d = Math.hypot(sx - scan.x, sy - scan.y);
      expect(d).toBeGreaterThanOrEqual((radius + stepperRadius) * scale);
    }
  });

  it("keeps scaled bubbles and their steppers inside the map bounds on margin ring", () => {
    const ring = 400 - MAP_EDGE_MARGIN;
    const scale = 1.5;
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const px = Math.round(400 + ring * Math.cos(rad));
      const py = Math.round(400 + ring * Math.sin(rad));
      for (const bubble of calculateActionBubbles(px, py, 24, 2, 800, 800, null, 2, scale)) {
        const discs = [
          { x: bubble.x, y: bubble.y, r: BUBBLE_GEOMETRY.glowRadius * scale },
          ...bubble.steppers.map((s) => ({
            x: bubble.x + s.x * scale,
            y: bubble.y + s.y * scale,
            r: BUBBLE_GEOMETRY.stepperRadius * scale,
          })),
        ];
        for (const d of discs) {
          expect(d.x - d.r).toBeGreaterThanOrEqual(-0.01);
          expect(d.y - d.r).toBeGreaterThanOrEqual(-0.01);
          expect(d.x + d.r).toBeLessThanOrEqual(800.01);
          expect(d.y + d.r).toBeLessThanOrEqual(800.01);
        }
      }
    }
  });
});

describe("planetHitRadius and findClosestPlanetAtPoint", () => {
  it("uses default hit radius on fine pointer (desktop mouse)", () => {
    expect(planetHitRadius(20, 800, 1, false)).toBe(28);
    expect(planetHitRadius(24, 400, 1, false)).toBe(32);
  });

  it("enlarges hit radius on coarse pointers for small viewports to reach ~22px screen size", () => {
    const hitR = planetHitRadius(20, 360, 1, true);
    // At 360px viewport, 800 units -> screen scale is 0.45. To get 22px on screen, world radius needs to be >= 48.8
    expect(hitR).toBeGreaterThan(45);
    expect(hitR * (360 / 800)).toBeGreaterThanOrEqual(21.9);
  });

  it("chooses the closer planet when hit circles overlap", () => {
    const planets = [
      { id: "p1", x: 100, y: 100, radius: 20 },
      { id: "p2", x: 140, y: 100, radius: 20 },
    ];
    // Tap at (115, 100) is closer to p1 (dist 15) than p2 (dist 25)
    const hit1 = findClosestPlanetAtPoint(planets, 115, 100, 360, 1, true);
    expect(hit1?.id).toBe("p1");

    // Tap at (125, 100) is closer to p2 (dist 15) than p1 (dist 25)
    const hit2 = findClosestPlanetAtPoint(planets, 125, 100, 360, 1, true);
    expect(hit2?.id).toBe("p2");
  });

  it("returns null if point is outside all planet hit circles", () => {
    const planets = [{ id: "p1", x: 100, y: 100, radius: 20 }];
    const hit = findClosestPlanetAtPoint(planets, 500, 500, 800, 1, false);
    expect(hit).toBeNull();
  });
});

describe("fontCounterScale", () => {
  it("returns 1 on desktop at zoom 1", () => {
    expect(fontCounterScale(800, 1, 11, 11)).toBe(1);
    expect(fontCounterScale(1000, 1, 11, 11)).toBe(1);
  });

  it("counter-scales on small viewports so on-screen font size is >= 11px", () => {
    const scale = fontCounterScale(360, 1, 11, 11);
    expect(scale).toBeGreaterThan(1);
    expect(11 * (360 / 800) * scale).toBeGreaterThanOrEqual(10.9);
  });
});

describe("action popup placement (T94)", () => {
  it("pairShift moves a pair inwards as one and leaves a fitting pair alone", () => {
    expect(pairShift(10, 90, 0, 100)).toBe(0);
    expect(pairShift(-20, 60, 0, 100)).toBe(20);
    expect(pairShift(40, 130, 0, 100)).toBe(-30);
    expect(pairShift(-10, 200, 0, 100)).toBe(0); // wider than the room
  });

  it("keeps both bubbles apart near a side edge of the visible area instead of squeezing them", () => {
    const bounds = { minX: 300, minY: 0, maxX: 800, maxY: 800 };
    const free = calculateActionBubbles(500, 400, 22, 2, 800, 800, null, 1, 1);
    const edge = calculateActionBubbles(305, 400, 22, 2, 800, 800, null, 1, 1, false, bounds);
    const gap = (bs: typeof free) => bs[1]!.x - bs[0]!.x;
    expect(gap(edge)).toBeCloseTo(gap(free), 5);
    expect(edge[0]!.x).toBeGreaterThan(300);
  });

  it("flips the bubbles below the planet near the top of the visible area", () => {
    const top = { minX: 0, minY: 200, maxX: 800, maxY: 800 };
    const bubbles = calculateActionBubbles(400, 230, 22, 2, 800, 800, null, 0, 1, false, top);
    for (const b of bubbles) expect(b.y).toBeGreaterThan(230);
    const free = calculateActionBubbles(400, 600, 22, 2, 800, 800, null, 0, 1, false, top);
    for (const b of free) expect(b.y).toBeLessThan(600);
  });

  it("puts the ✓ centred on the far side of the bubbles from the planet, inside the visible area", () => {
    for (let planetY = 40; planetY <= 760; planetY += 10) {
      const bubbles = calculateActionBubbles(400, planetY, 22, 2, 800, 800, null, 0, 1);
      const anchor = actionPopupCloseAnchor(bubbles, planetY, 1)!;
      expect(anchor.x).toBeCloseTo(400, 5);
      const above = bubbles[0]!.y < planetY;
      if (above) expect(anchor.y).toBeLessThan(Math.min(...bubbles.map((b) => b.y)));
      else expect(anchor.y).toBeGreaterThan(Math.max(...bubbles.map((b) => b.y)));
      expect(anchor.y - 12).toBeGreaterThanOrEqual(0);
    }
    expect(actionPopupCloseAnchor([], 100)).toBeNull();
  });
});

describe("map elements follow the zoom within limits (T98)", () => {
  const px = (scale: number, units: number, viewport: number, zoom: number) => scale * units * (viewport / 800) * zoom;

  it("follows the zoom exactly between the limits", () => {
    expect(zoomFollowScale(800, 1, 11, 7, 17)).toBe(1);
    expect(zoomFollowScale(800, 1.4, 11, 7, 17)).toBe(1);
  });

  it("labels shrink when zooming out and grow when zooming in, but stay readable and not huge", () => {
    const sizes = [0.3, 0.5, 0.8, 1, 1.5, 2.5, 3.5].map((z) => px(mapLabelScale(800, z), 11, 800, z));
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]!).toBeGreaterThanOrEqual(sizes[i - 1]! - 1e-9);
    expect(sizes[0]!).toBeLessThan(11); // smaller than at zoom 1
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(MAP_LABEL_PX.min - 1e-9);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAP_LABEL_PX.max + 1e-9);
  });

  it("bubbles keep a finger-sized disc on touch screens and a smaller minimum with a mouse", () => {
    const disc = 44;
    expect(px(mapBubbleScale(800, 0.3, true), disc, 800, 0.3)).toBeCloseTo(BUBBLE_DISC_PX.minCoarse, 6);
    expect(px(mapBubbleScale(800, 0.3, false), disc, 800, 0.3)).toBeCloseTo(BUBBLE_DISC_PX.min, 6);
    expect(px(mapBubbleScale(800, 3.5, true), disc, 800, 3.5)).toBeCloseTo(BUBBLE_DISC_PX.max, 6);
    expect(mapBubbleScale(800, 1, false)).toBe(1);
  });
});
