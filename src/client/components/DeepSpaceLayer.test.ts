import { describe, expect, it } from "vitest";
import { deepFleetScale, fleetHitRadius, ownerBadgePlanets, unknownOwnerBadge } from "./DeepSpaceLayer.js";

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

describe("fleet scale (owner 2026-12-20)", () => {
  it("grows and shrinks with the planets", () => {
    expect(deepFleetScale(1, 1, 1)).toBeCloseTo(1.69);
    expect(deepFleetScale(0.5, 1, 1)).toBeCloseTo(0.845);
  });

  it("keeps the unit badge readable far out", () => {
    // 4 map units per px at zoom 0.5: 7 px of badge font need a scale of 5.6
    expect(deepFleetScale(0.5, 4, 0.5)).toBeCloseTo(5.6);
  });

  it("hit radius follows the fleet but keeps a minimum", () => {
    expect(fleetHitRadius(1)).toBeCloseTo(14.3);
    expect(fleetHitRadius(0.1, 20)).toBe(20);
  });
});
