import { describe, expect, it } from "vitest";
import { ownerBadgePlanets, unknownOwnerBadge } from "./DeepSpaceLayer.js";

describe("unknown-owner badge (T186)", () => {
  it("keeps its label size next to a big planet", () => {
    expect(unknownOwnerBadge({ x: 0, y: 0, radius: 24 }, 1).r).toBe(7);
  });

  it("never outgrows a small planet", () => {
    const b = unknownOwnerBadge({ x: 100, y: 100, radius: 6 }, 2);
    expect(b.r).toBeCloseTo(2.7);
    expect(b.cx).toBeCloseTo(104.8);
    expect(b.cy).toBeCloseTo(95.2);
  });
});

describe("owner badge planets (owner 2026-12-20)", () => {
  it("badges only planets whose owner is unknown but units are known", () => {
    const planets = [
      { id: "scanned", ownerUnknown: true, forcesDisplay: "4" },
      { id: "surveyed", ownerUnknown: true, forcesDisplay: "?" },
      { id: "own", forcesDisplay: "10" },
    ];
    expect(ownerBadgePlanets(planets).map((p) => p.id)).toEqual(["scanned"]);
  });
});
