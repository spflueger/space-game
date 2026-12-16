import { describe, it, expect } from "vitest";
import { spaceGeometry } from "./deepSpace.js";
import { createInitialState } from "../map/index.js";
import { DEFAULT_CONFIG, MODE_PRESETS, validateConfig, type GameConfig } from "../config.js";

/** Deep Space hit radius as a lobby setting in distance units (DDR-010 §2, owner Q23). */
describe("hit radius", () => {
  it("is given in distance units, 0.15 by default", () => {
    const planets = {
      a: { id: "a", name: "A", ownerId: null, forces: 1, productionRate: 1, position: { x: 0.3, y: 0.5 } },
      b: { id: "b", name: "B", ownerId: null, forces: 1, productionRate: 1, position: { x: 0.7, y: 0.5 } },
    };
    const routes = [{ from: "a", to: "b", distance: 1 }];
    expect(spaceGeometry(planets, routes).hitRadius).toBeCloseTo(0.4 * 0.15, 12);
    expect(spaceGeometry(planets, routes, 0.5).hitRadius).toBeCloseTo(0.4 * 0.5, 12);
  });

  it("comes from the room settings and is validated", () => {
    const base = { ...DEFAULT_CONFIG, ...MODE_PRESETS["Deep Space"], seed: 3 } as GameConfig;
    const normal = createInitialState(base).space!;
    const wide = createInitialState({ ...base, hitRadius: 0.3 }).space!;
    expect(wide.hitRadius / normal.hitRadius).toBeCloseTo(2, 9);
    expect(wide.hitRadius / wide.unit).toBeCloseTo(0.3, 9);
    expect(validateConfig({ ...base, hitRadius: 0.01 }).some((e) => e.field === "hitRadius")).toBe(true);
    expect(validateConfig({ ...base, hitRadius: 0.4 })).toEqual([]);
  });
});
