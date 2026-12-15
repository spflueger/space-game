import { describe, it, expect } from "vitest";
import { subSectorLabels } from "./SubSectorLabels.js";

describe("sub-sector labels (DDR-006 draft)", () => {
  it("puts a name at the centre of its planets, below a single planet, and skips unknown ones", () => {
    const points = { a: { x: 0, y: 0, radius: 5 }, b: { x: 10, y: 20, radius: 5 }, h: { x: 50, y: 50, radius: 8 } };
    expect(
      subSectorLabels(
        [
          { id: "ss-0-0", name: "Orion Belt", planetIds: ["a", "b"] },
          { id: "core", name: "Core", planetIds: ["h"] },
          { id: "x", name: "Gone", planetIds: ["zz"] },
        ],
        points
      )
    ).toEqual([
      { id: "ss-0-0", name: "Orion Belt", x: 5, y: 10 },
      { id: "core", name: "Core", x: 50, y: 84 },
    ]);
    expect(subSectorLabels(undefined, points)).toEqual([]);
  });
});
