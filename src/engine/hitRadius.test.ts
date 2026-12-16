import { describe, it, expect } from "vitest";
import { PLANET_SIZE_SHARE, spaceGeometry } from "./deepSpace.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, validateConfig, type GameConfig } from "../config.js";

/** Deep Space hit radius as a lobby setting (DDR-010 §2, owner Q23). */
describe("hit radius factor", () => {
  it("scales the hit radius with the drawn planet size, 1.1 by default", () => {
    const planets = {
      a: { id: "a", name: "A", ownerId: null, forces: 1, productionRate: 1, position: { x: 0.3, y: 0.5 } },
      b: { id: "b", name: "B", ownerId: null, forces: 1, productionRate: 1, position: { x: 0.7, y: 0.5 } },
    };
    const routes = [{ from: "a", to: "b", distance: 1 }];
    expect(spaceGeometry(planets, routes).hitRadius).toBeCloseTo(0.2 * 1.1 * PLANET_SIZE_SHARE, 12);
    expect(spaceGeometry(planets, routes, 2).hitRadius).toBeCloseTo(0.2 * 2 * PLANET_SIZE_SHARE, 12);
  });

  it("comes from the room settings and is validated", () => {
    const base = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 3 } as GameConfig;
    const normal = createInitialState(base).space!;
    const wide = createInitialState({ ...base, hitRadiusFactor: 2.2 }).space!;
    expect(wide.hitRadius / normal.hitRadius).toBeCloseTo(2, 9);
    expect(validateConfig({ ...base, hitRadiusFactor: 0.2 }).some((e) => e.field === "hitRadiusFactor")).toBe(true);
    expect(validateConfig({ ...base, hitRadiusFactor: 1.5 })).toEqual([]);
  });
});
