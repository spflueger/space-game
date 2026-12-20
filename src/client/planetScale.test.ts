import { describe, expect, it } from "vitest";
import { createInitialState } from "../map/index.js";
import { getPlayerView } from "../engine/view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import {
  MIN_PLANET_SCALE,
  PLANET_MAX_SCREEN_RADIUS_PX,
  PLANET_SPACING_REFERENCE,
  planetScaleFor,
  planetZoomCap,
  toRenderModel,
  withPlanetCap,
} from "./render.js";
import { MAX_ZOOM, maxZoomFor } from "./camera.js";
import { planetSpacing } from "./mapDetail.js";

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
    expect(MIN_PLANET_SCALE).toBe(0.2);
    expect(planetScaleFor(Infinity)).toBe(1);
  });

  it("keeps planets at about 12 % of the spacing on a 12-planet map (T186)", () => {
    const m = model(4, 12);
    expect(m.planetScale).toBeGreaterThan(0.7);
    expect(m.planetScale).toBeLessThan(1);
    const spacing = planetSpacing(m.planets);
    const neutral = m.planets.find((p) => !p.isOwned)!;
    expect(neutral.radius / spacing).toBeLessThan(0.13);
  });

  it("draws a 100-planet map's planets smaller, and lets it zoom in as far as they shrank", () => {
    const m = model(4, 100);
    expect(m.planetScale).toBeGreaterThanOrEqual(MIN_PLANET_SCALE);
    expect(m.planetScale).toBeLessThan(0.35);
    expect(Math.max(...m.planets.map((p) => p.radius))).toBeCloseTo(24 * m.planetScale!);
    expect(maxZoomFor(m.planetScale) * m.planetScale!).toBeCloseTo(MAX_ZOOM);
    expect(maxZoomFor()).toBe(MAX_ZOOM);
  });

  it("scales Deep Space planets from the distance unit, not from the planets found so far", () => {
    const config: GameConfig = { ...DEFAULT_CONFIG, playerCount: 2, planetCount: 40, seed: 7, deepSpace: true, cardMode: "commandDeck" };
    const view = getPlayerView(createInitialState(config), "player-1", config);
    const m = toRenderModel(view, 800, 800);
    expect(view.deepSpace).toBeDefined();
    expect(m.planetScale ?? 1).toBeCloseTo(planetScaleFor(view.deepSpace!.unit * m.projection!.scale));
    expect(m.planetScale).toBeLessThan(1);
  });
});

describe("planet size cap when zoomed in (T186)", () => {
  it("is 1 while an own planet stays within the cap, and shrinks it beyond", () => {
    expect(planetZoomCap(1, 1, 1)).toBe(1); // 24 px
    const cap = planetZoomCap(1, 1, 4); // 96 px
    expect(cap).toBeLessThanOrEqual(PLANET_MAX_SCREEN_RADIUS_PX / 96);
    expect(cap).toBeGreaterThan(PLANET_MAX_SCREEN_RADIUS_PX / 96 - 0.05);
  });

  it("shrinks radii and the planet scale, and keeps the model below the cap", () => {
    const m = model(4, 12);
    expect(withPlanetCap(m, 1)).toBe(m);
    const capped = withPlanetCap(m, 0.5);
    expect(capped.planets[0]!.radius).toBeCloseTo(m.planets[0]!.radius / 2);
    expect(capped.planetScale).toBeCloseTo((m.planetScale ?? 1) / 2);
  });
});
