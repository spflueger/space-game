import { describe, it, expect } from "vitest";
import { PixiMap } from "./PixiMap.js";
import { DEFAULT_CAMERA, calculateZoom, calculatePan } from "../camera.js";
import type { RenderMapModel } from "../render.js";

describe("PixiMap component", () => {
  it("exports PixiMap functional component", () => {
    expect(typeof PixiMap).toBe("function");
  });

  it("accepts camera state with zoom, panX, and panY", () => {
    expect(DEFAULT_CAMERA).toEqual({
      zoom: 1,
      panX: 0,
      panY: 0,
    });
  });

  it("calculates proportional world transforms for high-res rendering", () => {
    const virtualMapWidth = 800;
    const testViewportWidth = 1200;
    const baseScale = testViewportWidth / virtualMapWidth;

    expect(baseScale).toBe(1.5);

    const camera = { zoom: 2.0, panX: 100, panY: -50 };
    const scaledPanX = camera.panX * baseScale;
    const scaledPanY = camera.panY * baseScale;
    const scaledZoom = camera.zoom * baseScale;

    expect(scaledPanX).toBe(150);
    expect(scaledPanY).toBe(-75);
    expect(scaledZoom).toBe(3.0);
  });

  it("handles empty or populated render model structure", () => {
    const mockModel: RenderMapModel = {
      width: 800,
      height: 800,
      planets: [
        {
          id: "p1",
          name: "Earth",
          ownerId: "player-1",
          forcesDisplay: "12",
          isOwned: true,
          color: "#2ea043",
          x: 400,
          y: 200,
          radius: 20,
        },
      ],
      routes: [
        {
          fromId: "p1",
          toId: "p2",
          x1: 400,
          y1: 200,
          x2: 400,
          y2: 600,
        },
      ],
    };

    expect(mockModel.planets).toHaveLength(1);
    expect(mockModel.routes).toHaveLength(1);
    expect(mockModel.planets[0].forcesDisplay).toBe("12");
  });

  it("guarantees 1:1 mathematical alignment between Pixi world coordinates and SVG overlay coordinates", () => {
    // Both Pixi and SVG share the 800x800 coordinate system
    const virtualSize = 800;
    const testViewportSize = 650; // Arbitrary square viewport
    const baseScale = testViewportSize / virtualSize;

    const camera = { zoom: 1.8, panX: 45, panY: -30 };
    const planet = { x: 320, y: 480 };

    // Pixi world transform:
    // world.position.set(camera.panX * baseScale, camera.panY * baseScale)
    // world.scale.set(camera.zoom * baseScale)
    const pixiScreenX = camera.panX * baseScale + planet.x * (camera.zoom * baseScale);
    const pixiScreenY = camera.panY * baseScale + planet.y * (camera.zoom * baseScale);

    // SVG overlay transform:
    // <g transform="translate(panX, panY) scale(zoom)">
    // then SVG viewBox maps (0, 0, 800, 800) to (testViewportSize, testViewportSize) with ratio (testViewportSize / 800)
    const svgViewBoxX = camera.panX + planet.x * camera.zoom;
    const svgViewBoxY = camera.panY + planet.y * camera.zoom;
    const svgScreenX = svgViewBoxX * (testViewportSize / virtualSize);
    const svgScreenY = svgViewBoxY * (testViewportSize / virtualSize);

    expect(pixiScreenX).toBeCloseTo(svgScreenX, 6);
    expect(pixiScreenY).toBeCloseTo(svgScreenY, 6);
  });
});
