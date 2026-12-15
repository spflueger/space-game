import { describe, it, expect } from "vitest";
import { createInitialState, subSectorSizes, SUB_SECTOR_NAMES } from "./index.js";
import { resolveTurn } from "../engine/index.js";
import { getPlayerView } from "../engine/view.js";
import { DEFAULT_CONFIG, MODE_PRESETS, type GameConfig } from "../config.js";

describe("sub-sectors (DDR-006 draft)", () => {
  it("splits n planets into as few groups of 3–5 as possible", () => {
    expect(subSectorSizes(3)).toEqual([3]);
    expect(subSectorSizes(5)).toEqual([5]);
    expect(subSectorSizes(6)).toEqual([3, 3]);
    expect(subSectorSizes(7)).toEqual([4, 3]);
    expect(subSectorSizes(11)).toEqual([4, 4, 3]);
    for (let n = 3; n <= 40; n++) {
      const sizes = subSectorSizes(n);
      expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
      for (const k of sizes) expect(k >= 3 && k <= 5, `${n}: ${sizes}`).toBe(true);
    }
  });

  it("puts every planet in exactly one named sub-sector, symmetric for every player", () => {
    for (const players of [2, 3, 4]) {
      for (const perSector of [4, 6, 8, 10]) {
        for (const hill of [false, true]) {
          const config = {
            ...DEFAULT_CONFIG,
            ...(hill ? MODE_PRESETS["King of the Hill"] : {}),
            seed: perSector + players,
            playerCount: players,
            planetCount: players * perSector,
          } as GameConfig;
          const st = createInitialState(config);
          const all = st.subSectors!.flatMap((s) => s.planetIds);
          expect(all.sort()).toEqual(Object.keys(st.planets).sort());
          expect(new Set(st.subSectors!.map((s) => s.name)).size).toBe(st.subSectors!.length);
          // Same index grouping in every sector
          const shape = (s: number) =>
            st.subSectors!.filter((x) => x.id.startsWith(`ss-${s}-`)).map((x) => x.planetIds.map((id) => id.split("-")[2]).join(","));
          for (let s = 1; s < players; s++) expect(shape(s)).toEqual(shape(0));
          const core = st.subSectors!.find((x) => x.id === "core");
          expect(hill ? core?.planetIds : core).toEqual(hill ? ["hill"] : undefined);
          for (const ss of st.subSectors!) if (ss.id !== "core") expect(SUB_SECTOR_NAMES).toContain(ss.name);
        }
      }
    }
  });

  it("keeps the sub-sectors through the rounds and shows them in every view", () => {
    const st = createInitialState({ ...DEFAULT_CONFIG, seed: 5 });
    const next = resolveTurn(st, {}, DEFAULT_CONFIG).nextState;
    expect(next.subSectors).toEqual(st.subSectors);
    expect(getPlayerView(next, "player-2", DEFAULT_CONFIG).subSectors).toEqual(st.subSectors);
  });
});
