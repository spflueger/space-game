import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";
import { getPlayerView } from "../engine/view.js";
import { createInitialState } from "../map/index.js";
import { GALAXY_OUTLINE_PAD, galaxyOutlines, toRenderModel } from "./render.js";
import { subSectorLabels, tieredBonusLabel } from "./components/SubSectorLabels.js";
import { configToFormData, galaxyConfigFromForm } from "./components/AdminPanel.js";

const CLUSTERS: GameConfig = { ...DEFAULT_CONFIG, distribution: "clusters", playerCount: 2, planetCount: 24, seed: 5 };

describe("galaxy outlines (DDR-014 §1.5)", () => {
  it("circles the shown planets of each galaxy, padded by the planet scale", () => {
    const planets = [
      { id: "a", galaxy: 1 },
      { id: "b", galaxy: 1 },
      { id: "c", galaxy: 0 },
      { id: "d" },
      { id: "hidden", galaxy: 2 },
    ];
    const positions = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, c: { x: 500, y: 500 }, d: { x: 9, y: 9 } };
    expect(galaxyOutlines(planets, positions, 0.5)).toEqual([
      { id: 0, x: 500, y: 500, r: GALAXY_OUTLINE_PAD * 0.5 },
      { id: 1, x: 50, y: 0, r: 50 + GALAXY_OUTLINE_PAD * 0.5 },
    ]);
  });

  it("are in the render model of a clusters map only", () => {
    const view = getPlayerView(createInitialState(CLUSTERS), "player-1", CLUSTERS);
    expect(Object.values(view.planets).every((p) => p.galaxy !== undefined)).toBe(true);
    const model = toRenderModel(view);
    const galaxies = new Set(Object.values(view.planets).map((p) => p.galaxy)).size;
    expect(model.galaxyOutlines).toHaveLength(galaxies);
    const plain = getPlayerView(createInitialState(DEFAULT_CONFIG), "player-1", DEFAULT_CONFIG);
    expect(toRenderModel(plain).galaxyOutlines).toBeUndefined();
  });
});

describe("sector tiers on the map (DDR-014 §3)", () => {
  it("scales a +1 bonus label by the tier", () => {
    expect(tieredBonusLabel("+1 Credit", 3)).toBe("+3 Credit");
    expect(tieredBonusLabel("+1 defence", 1)).toBe("+1 defence");
    expect(tieredBonusLabel("Scan", 2)).toBe("Scan");
    expect(tieredBonusLabel("+1 card", undefined)).toBe("+1 card");
  });

  it("carries the tier and the scaled bonus in the label", () => {
    const [label] = subSectorLabels(
      [{ id: "ss-0-0", name: "Orion Belt", letter: "A", tier: 2, planetIds: ["a"] }],
      { a: { x: 0, y: 0, radius: 5 } },
      { current: { "ss-0-0": "production" }, holders: {} } as never
    );
    expect(label).toMatchObject({ tier: 2, bonus: { label: "+2 production" } });
  });
});

describe("galaxy settings in the lobby", () => {
  it("defaults the form fields", () => {
    expect(configToFormData({ distribution: "clusters" })).toMatchObject({ galaxyGap: 0.25, galaxyLinksMin: 2, galaxyLinksMax: 3 });
  });

  it("sends galaxy settings for clusters only, clamped and with max >= min", () => {
    expect(galaxyConfigFromForm({ distribution: "scatter", galaxyGap: 1 })).toEqual({});
    expect(galaxyConfigFromForm({ distribution: "clusters", galaxyGap: "0.5", galaxyLinksMin: "3", galaxyLinksMax: "2" })).toEqual({
      galaxyGap: 0.5,
      galaxyLinksMin: 3,
      galaxyLinksMax: 3,
    });
    expect(galaxyConfigFromForm({ distribution: "clusters", galaxyGap: "9", galaxyLinksMin: "0", galaxyLinksMax: "8" })).toEqual({
      galaxyGap: 2,
      galaxyLinksMin: 1,
      galaxyLinksMax: 5,
    });
    expect(galaxyConfigFromForm({ distribution: "clusters", galaxyGap: "" })).toEqual({ galaxyGap: 0.25, galaxyLinksMin: 2, galaxyLinksMax: 3 });
  });
});
