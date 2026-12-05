import { describe, it, expect } from "vitest";
import { PixiMap } from "./PixiMap.js";
import { DEFAULT_CAMERA } from "../camera.js";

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
});
