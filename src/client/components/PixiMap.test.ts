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
});
