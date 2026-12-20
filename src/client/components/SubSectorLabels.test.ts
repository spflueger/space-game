import { describe, it, expect } from "vitest";
import type { VNode } from "preact";
import { SubSectorLabels, SubSectorOverview, subSectorLabels } from "./SubSectorLabels.js";

describe("sub-sector labels (DDR-006)", () => {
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

  it("adds the bonus, the announced next bonus and the holder (DDR-006 §10)", () => {
    const points = { a: { x: 0, y: 0, radius: 5 } };
    const [label] = subSectorLabels([{ id: "s", name: "Vega Reach", planetIds: ["a"] }], points, {
      rotation: "announce",
      current: { s: "production" },
      next: { s: "scan" },
      holders: { s: "player-2" },
    });
    expect(label).toMatchObject({ bonus: { label: "+1 production" }, nextBonus: { label: "Scan" }, holderId: "player-2" });
    const [plain] = subSectorLabels([{ id: "s", name: "Vega Reach", planetIds: ["a"] }], points, {
      rotation: "surprise",
      current: { s: "defence" },
      holders: {},
    });
    expect(plain!.nextBonus).toBeUndefined();
    expect(plain!.holderId).toBeUndefined();
  });
});

describe("far overview (SPEC §3.9)", () => {
  const points = { a: { x: 0, y: 0, radius: 5 }, b: { x: 10, y: 0, radius: 5 }, c: { x: 20, y: 0, radius: 5 } };
  const ss = [{ id: "s", name: "Vega Reach", letter: "B", planetIds: ["a", "b", "c"] }];

  it("counts the planets each player owns, most first, without neutral or unknown owners", () => {
    const [label] = subSectorLabels(ss, points, undefined, {}, { a: "player-2", b: "player-1", c: "player-2" });
    expect(label!.owned).toEqual([
      { playerId: "player-2", count: 2 },
      { playerId: "player-1", count: 1 },
    ]);
    const [none] = subSectorLabels(ss, points, undefined, {}, { a: null, b: undefined });
    expect(none!.owned).toBeUndefined();
  });

  it("draws the letter and the counts only at the far level", () => {
    const labels = subSectorLabels(ss, points, undefined, {}, { a: "player-1" });
    const far = SubSectorLabels({ labels, scale: 1, detail: "far", pxScale: 2 }) as VNode;
    expect(far.type).toBe(SubSectorOverview);
    const overview = SubSectorOverview({ labels, pxScale: 2 }) as VNode<{ class: string }>;
    expect(overview.props.class).toContain("sub-sector-overview");
    const near = SubSectorLabels({ labels, scale: 1 }) as VNode<{ class: string }>;
    expect(near.type).toBe("g");
    expect(near.props.class).not.toContain("sub-sector-overview");
  });
});
