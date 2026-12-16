import { describe, it, expect } from "vitest";
import { rangeOverlay } from "./deepSpace.js";
import { toRenderModel } from "./render.js";
import { normalizePlayerOptions } from "./playerOptions.js";
import type { PlayerView } from "../engine/view.js";

/** Deep Space hit circles and vision bands on the map (owner Q23). */
describe("range overlay", () => {
  const view = {
    playerId: "p1",
    planets: {
      a: { id: "a", name: "A", ownerId: "p1", forces: 5, productionRate: 1, position: { x: 0.5, y: 0.5 } },
    },
    routes: [],
    players: {},
    fleets: [
      { id: "f", ownerId: "p1", from: "a", to: "", forces: 3, remainingDistance: 2, fromPos: { x: 0.5, y: 0.5 }, toPos: { x: 0.5, y: 0.8 }, totalRounds: 3, supply: 2 },
    ],
    deepSpace: { unit: 0.1, hitRadius: 0.03, mapRadius: 0.4, supplyRounds: 2, fleetVision: 0.2, surveyRange: 2, scanRange: 1.5, strandedOrderCostsAction: false },
  } as unknown as PlayerView;

  it("draws the hit circles and next round's vision band in map units", () => {
    const model = toRenderModel(view, 800, 800);
    const scale = model.projection!.scale;
    const o = rangeOverlay(view, model)!;
    expect(o.hits[0]!.r).toBeCloseTo(0.03 * scale);
    const c = o.corridors[0]!;
    expect(c.r).toBeCloseTo(0.02 * scale);
    // From 1/3 of the way (now) to 2/3 (after next round)
    expect((c.y1 - model.projection!.cy) / scale + 0.5).toBeCloseTo(0.6);
    expect((c.y2 - model.projection!.cy) / scale + 0.5).toBeCloseTo(0.7);
  });

  it("is off by default and saved as a player option", () => {
    expect(normalizePlayerOptions({}).showRanges).toBe(false);
    expect(normalizePlayerOptions({ showRanges: true }).showRanges).toBe(true);
  });
});
