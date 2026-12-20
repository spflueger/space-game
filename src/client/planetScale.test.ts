import { describe, expect, it } from "vitest";
import { createInitialState } from "../map/index.js";
import { getPlayerView } from "../engine/view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import { MIN_PLANET_SCALE, PLANET_SPACING_REFERENCE, planetScaleFor, toRenderModel } from "./render.js";
import { MAX_ZOOM, maxZoomFor } from "./camera.js";

function model(playerCount: number, planetCount: number) {
  const config: GameConfig = { ...DEFAULT_CONFIG, playerCount, planetCount, seed: 7 };
  const state = createInitialState(config);
  return toRenderModel(getPlayerView(state, "player-1", config), 800, 800);
}

describe("fixed planet spacing (T181)", () => {
  it("planetScaleFor is 1 on roomy maps and shrinks with the spacing down to a minimum", () => {
    expect(planetScaleFor(PLANET_SPACING_REFERENCE * 2)).toBe(1);
    expect(planetScaleFor(PLANET_SPACING_REFERENCE / 2)).toBe(0.5);
    expect(planetScaleFor(1)).toBe(MIN_PLANET_SCALE);
    expect(planetScaleFor(Infinity)).toBe(1);
  });

  it("keeps a 12-planet map at full size", () => {
    const m = model(4, 12);
    expect(m.planetScale).toBeUndefined();
    expect(Math.max(...m.planets.map((p) => p.radius))).toBe(24);
  });

  it("draws a 100-planet map's planets smaller, and lets it zoom in as far as they shrank", () => {
    const m = model(4, 100);
    expect(m.planetScale).toBeGreaterThan(MIN_PLANET_SCALE);
    expect(m.planetScale).toBeLessThan(0.6);
    expect(Math.max(...m.planets.map((p) => p.radius))).toBeCloseTo(24 * m.planetScale!);
    expect(maxZoomFor(m.planetScale) * m.planetScale!).toBeCloseTo(MAX_ZOOM);
    expect(maxZoomFor()).toBe(MAX_ZOOM);
  });
});
