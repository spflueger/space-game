import { describe, it, expect } from "vitest";
import { planetSubSectors, sectorTintAreas, subSectorTints, SECTOR_TINTS, TINT_NEIGHBOUR_DISTANCE } from "./sectorTint.js";
import { toRenderModel } from "./render.js";
import { createInitialState } from "../map/index.js";
import { getPlayerView } from "../engine/view.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";

describe("sub-sector tints (DDR-006 §5)", () => {
  it("finds every planet's sub-sector", () => {
    const of = planetSubSectors([
      { id: "ss-0-0", name: "Orion Belt", letter: "A", planetIds: ["a", "b"] },
      { id: "core", name: "Core", planetIds: ["hill"] },
    ]);
    expect(of).toEqual({ a: "ss-0-0", b: "ss-0-0", hill: "core" });
  });

  it("gives neighbouring sub-sectors different colours", () => {
    // A row of sub-sectors, each close to the next
    const subSectors = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, planetIds: [`p${i}`] }));
    const points = Object.fromEntries(subSectors.map((_, i) => [`p${i}`, { x: i * 100, y: 0 }]));
    const tints = subSectorTints(subSectors, points);
    for (let i = 1; i < 10; i++) expect(tints[`s${i}`]).not.toBe(tints[`s${i - 1}`]);
    for (const c of Object.values(tints)) expect(SECTOR_TINTS).toContain(c);
  });

  it("colours every sub-sector of generated maps apart from its neighbours", () => {
    for (const players of [2, 3, 4]) {
      for (const perSector of [6, 10, 15]) {
        const config = { ...DEFAULT_CONFIG, seed: players * perSector, playerCount: players, planetCount: players * perSector } as GameConfig;
        const model = toRenderModel(getPlayerView(createInitialState(config), "player-1"));
        const areas = model.sectorTints!;
        expect(areas.length).toBe(players * Math.ceil(perSector / 5));
        for (const a of areas)
          for (const b of areas) {
            if (a.id >= b.id) continue;
            const touching = a.points.some((p) => b.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < TINT_NEIGHBOUR_DISTANCE));
            if (touching) expect(a.color, `${players}×${perSector}: ${a.id} / ${b.id}`).not.toBe(b.color);
          }
        // Every planet's short name is drawn in its sub-sector's colour
        for (const p of model.planets) {
          expect(p.name).toMatch(/^[A-Z]+\d+$/);
          expect(SECTOR_TINTS).toContain(p.tint);
        }
      }
    }
  });

  it("draws only the planets that are on the map", () => {
    const areas = sectorTintAreas([{ id: "s", name: "S", planetIds: ["a", "hidden"] }, { id: "t", name: "T", planetIds: ["gone"] }], {
      a: { x: 1, y: 2 },
    });
    expect(areas).toEqual([{ id: "s", color: SECTOR_TINTS[0], points: [{ x: 1, y: 2 }] }]);
  });
});
