import { describe, it, expect } from "vitest";
import { PixiMap } from "./PixiMap.js";

describe("PixiMap component", () => {
  it("exports PixiMap functional component", () => {
    expect(typeof PixiMap).toBe("function");
  });
});
