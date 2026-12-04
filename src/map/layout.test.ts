import { describe, it, expect } from "vitest";
import { generateLayout } from "./layout.js";
import { DEFAULT_CONFIG, type GameConfig } from "../config.js";

describe("generateLayout", () => {
  it("generates deterministic layout per seed", () => {
    const layout1 = generateLayout(DEFAULT_CONFIG);
    const layout2 = generateLayout(DEFAULT_CONFIG);
    expect(layout1).toEqual(layout2);

    const layoutDiffSeed = generateLayout({ ...DEFAULT_CONFIG, seed: 99 });
    expect(layout1).not.toEqual(layoutDiffSeed);
  });

  it("creates exact planetCount matching config", () => {
    const layout = generateLayout(DEFAULT_CONFIG);
    expect(Object.keys(layout.planets)).toHaveLength(DEFAULT_CONFIG.planetCount);
    expect(layout.sectorPlanets).toHaveLength(DEFAULT_CONFIG.playerCount);
  });

  it("gives each player exactly one home planet with startingForces", () => {
    for (const playerCount of [2, 3, 4]) {
      const config: GameConfig = {
        ...DEFAULT_CONFIG,
        playerCount,
        planetCount: playerCount * 4,
      };
      const { planets, sectorPlanets } = generateLayout(config);

      for (let s = 0; s < playerCount; s++) {
        const playerId = `player-${s + 1}`;
        const owned = Object.values(planets).filter((p) => p.ownerId === playerId);
        expect(owned).toHaveLength(1);
        const home = owned[0]!;
        expect(home.id).toBe(`p-${s}-0`);
        expect(home.forces).toBe(config.startingForces);
        expect(home.productionRate).toBe(config.passiveProduction);
        expect(home.sector).toBe(s);
        expect(sectorPlanets[s]![0]).toBe(home.id);
      }

      // Neutral planets
      const neutrals = Object.values(planets).filter((p) => p.ownerId === null);
      expect(neutrals).toHaveLength(config.planetCount - playerCount);
      for (const n of neutrals) {
        expect(n.forces).toBe(config.neutralForces);
        expect(n.productionRate).toBe(config.passiveProduction);
      }
    }
  });

  it("supports ring distribution", () => {
    const config: GameConfig = {
      ...DEFAULT_CONFIG,
      distribution: "ring",
      playerCount: 3,
      planetCount: 9,
    };
    const layout = generateLayout(config);
    expect(Object.keys(layout.planets)).toHaveLength(9);
    expect(layout.sectorPlanets).toHaveLength(3);
    for (const planet of Object.values(layout.planets)) {
      expect(planet.position).toBeDefined();
      expect(planet.position!.x).toBeGreaterThanOrEqual(0);
      expect(planet.position!.x).toBeLessThanOrEqual(1);
      expect(planet.position!.y).toBeGreaterThanOrEqual(0);
      expect(planet.position!.y).toBeLessThanOrEqual(1);
    }
  });

  it("ensures rotational symmetry across sectors", () => {
    // For any sector s and planet index i, distance from center (0.5, 0.5) must be identical to sector 0 planet i
    const layout = generateLayout({ ...DEFAULT_CONFIG, playerCount: 4, planetCount: 16 });
    const { planets } = layout;

    for (let i = 0; i < 4; i++) {
      const p0 = planets[`p-0-${i}`]!;
      const r0 = Math.hypot(p0.position!.x - 0.5, p0.position!.y - 0.5);

      for (let s = 1; s < 4; s++) {
        const ps = planets[`p-${s}-${i}`]!;
        const rs = Math.hypot(ps.position!.x - 0.5, ps.position!.y - 0.5);
        expect(rs).toBeCloseTo(r0, 3);
      }
    }
  });

  describe("geometry (sweep over seeds, player counts, planet counts, distributions)", () => {
    /** Mean area per planet in a disk of radius 0.45 gives the ideal spacing between neighbours. */
    const idealSpacing = (planetCount: number): number => Math.sqrt((Math.PI * 0.45 * 0.45) / planetCount);

    const sweep: GameConfig[] = [];
    for (const distribution of ["scatter", "ring"] as const) {
      for (const playerCount of [2, 3, 4]) {
        for (const perSector of [2, 3, 4, 6, 8]) {
          for (let seed = 1; seed <= 15; seed++) {
            sweep.push({ ...DEFAULT_CONFIG, distribution, playerCount, planetCount: playerCount * perSector, seed });
          }
        }
      }
    }

    it("keeps every planet inside the circular universe", () => {
      for (const config of sweep) {
        for (const p of Object.values(generateLayout(config).planets)) {
          const r = Math.hypot(p.position!.x - 0.5, p.position!.y - 0.5);
          expect(r, `${config.distribution} seed ${config.seed} ${p.id}`).toBeLessThanOrEqual(0.45 + 1e-6);
        }
      }
    });

    it("never stacks or crowds planets: neighbours keep at least half the ideal spacing", () => {
      for (const config of sweep) {
        const list = Object.values(generateLayout(config).planets);
        let min = Infinity;
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            min = Math.min(
              min,
              Math.hypot(list[i]!.position!.x - list[j]!.position!.x, list[i]!.position!.y - list[j]!.position!.y)
            );
          }
        }
        const label = `${config.distribution} players=${config.playerCount} planets=${config.planetCount} seed=${config.seed}`;
        expect(min / idealSpacing(config.planetCount), label).toBeGreaterThanOrEqual(0.5);
      }
    });

    it("fills the disk: no empty hole much larger than the typical spacing", () => {
      for (const config of sweep) {
        const list = Object.values(generateLayout(config).planets);
        let largestHole = 0;
        for (let gx = -0.45; gx <= 0.45; gx += 0.03) {
          for (let gy = -0.45; gy <= 0.45; gy += 0.03) {
            if (Math.hypot(gx, gy) > 0.45) continue;
            let nearest = Infinity;
            for (const p of list) {
              nearest = Math.min(nearest, Math.hypot(p.position!.x - 0.5 - gx, p.position!.y - 0.5 - gy));
            }
            largestHole = Math.max(largestHole, nearest);
          }
        }
        // 'ring' deliberately leaves the core open, so it gets a slightly looser bound.
        const limit = config.distribution === "ring" ? 2.2 : 1.8;
        const label = `${config.distribution} players=${config.playerCount} planets=${config.planetCount} seed=${config.seed}`;
        expect(largestHole / idealSpacing(config.planetCount), label).toBeLessThanOrEqual(limit);
      }
    });

    it("is rotationally symmetric for both distributions", () => {
      for (const distribution of ["scatter", "ring"] as const) {
        const { planets } = generateLayout({ ...DEFAULT_CONFIG, distribution, playerCount: 4, planetCount: 24 });
        for (let i = 0; i < 6; i++) {
          const p0 = planets[`p-0-${i}`]!;
          const r0 = Math.hypot(p0.position!.x - 0.5, p0.position!.y - 0.5);
          for (let s = 1; s < 4; s++) {
            const ps = planets[`p-${s}-${i}`]!;
            expect(Math.hypot(ps.position!.x - 0.5, ps.position!.y - 0.5)).toBeCloseTo(r0, 5);
            // Rotating the sector-0 planet by s quarter turns lands exactly on the sector-s planet.
            const a = Math.atan2(p0.position!.y - 0.5, p0.position!.x - 0.5) + (s * Math.PI) / 2;
            expect(ps.position!.x).toBeCloseTo(0.5 + r0 * Math.cos(a), 5);
            expect(ps.position!.y).toBeCloseTo(0.5 + r0 * Math.sin(a), 5);
          }
        }
      }
    });
  });

  describe("neutral force distributions", () => {
    it("preserves exact rotational symmetry of neutral forces across sectors", () => {
      for (const strategy of ["uniform", "random", "distance"] as const) {
        for (const focus of ["center", "home"] as const) {
          const config: GameConfig = {
            ...DEFAULT_CONFIG,
            playerCount: 3,
            planetCount: 15, // 5 per sector: 1 home + 4 neutrals
            neutralDistribution: strategy,
            neutralForcesMin: 2,
            neutralForcesMax: 9,
            neutralDistanceFocus: focus,
            neutralJitter: 2,
            seed: 77,
          };

          const { planets } = generateLayout(config);

          for (let i = 0; i < 5; i++) {
            const f0 = planets[`p-0-${i}`]!.forces;
            for (let s = 1; s < 3; s++) {
              const fs = planets[`p-${s}-${i}`]!.forces;
              expect(fs, `Strategy ${strategy} focus ${focus} planet index ${i} sector ${s}`).toBe(f0);
            }
          }
        }
      }
    });

    it("respects min and max bounds for random distribution", () => {
      const config: GameConfig = {
        ...DEFAULT_CONFIG,
        playerCount: 2,
        planetCount: 20,
        neutralDistribution: "random",
        neutralForcesMin: 3,
        neutralForcesMax: 7,
        seed: 42,
      };

      const { planets } = generateLayout(config);
      const neutrals = Object.values(planets).filter((p) => p.ownerId === null);
      expect(neutrals.length).toBe(18);

      const forces = neutrals.map((p) => p.forces);
      for (const f of forces) {
        expect(f).toBeGreaterThanOrEqual(3);
        expect(f).toBeLessThanOrEqual(7);
      }
      // Check that there is variance across neutrals
      const uniqueForces = new Set(forces);
      expect(uniqueForces.size).toBeGreaterThan(1);
    });

    it("scales neutral forces with distance (center focus)", () => {
      const config: GameConfig = {
        ...DEFAULT_CONFIG,
        distribution: "scatter",
        playerCount: 2,
        planetCount: 16,
        neutralDistribution: "distance",
        neutralDistanceFocus: "center",
        neutralForcesMin: 2,
        neutralForcesMax: 10,
        neutralJitter: 0,
        seed: 123,
      };

      const { planets } = generateLayout(config);
      const neutrals = Object.values(planets).filter((p) => p.ownerId === null);
      for (const n of neutrals) {
        expect(n.forces).toBeGreaterThanOrEqual(2);
        expect(n.forces).toBeLessThanOrEqual(10);
      }

      // Check correlation: planets closer to center should generally have higher forces than outer ones
      const sector0Neutrals = neutrals.filter((p) => p.id.startsWith("p-0-"));
      sector0Neutrals.sort((a, b) => {
        const ra = Math.hypot(a.position!.x - 0.5, a.position!.y - 0.5);
        const rb = Math.hypot(b.position!.x - 0.5, b.position!.y - 0.5);
        return ra - rb; // ascending distance from center
      });

      // The closest to center should have >= forces than the furthest from center
      const closest = sector0Neutrals[0]!;
      const furthest = sector0Neutrals[sector0Neutrals.length - 1]!;
      expect(closest.forces).toBeGreaterThanOrEqual(furthest.forces);
    });

    it("scales neutral forces with distance (home focus)", () => {
      const config: GameConfig = {
        ...DEFAULT_CONFIG,
        distribution: "scatter",
        playerCount: 2,
        planetCount: 16,
        neutralDistribution: "distance",
        neutralDistanceFocus: "home",
        neutralForcesMin: 2,
        neutralForcesMax: 10,
        neutralJitter: 0,
        seed: 123,
      };

      const { planets } = generateLayout(config);
      const home0 = planets["p-0-0"]!;
      const sector0Neutrals = Object.values(planets).filter((p) => p.id.startsWith("p-0-") && p.ownerId === null);

      sector0Neutrals.sort((a, b) => {
        const da = Math.hypot(a.position!.x - home0.position!.x, a.position!.y - home0.position!.y);
        const db = Math.hypot(b.position!.x - home0.position!.x, b.position!.y - home0.position!.y);
        return da - db; // ascending distance from home
      });

      const closestToHome = sector0Neutrals[0]!;
      const furthestFromHome = sector0Neutrals[sector0Neutrals.length - 1]!;
      // Further from home = stronger garrison
      expect(furthestFromHome.forces).toBeGreaterThanOrEqual(closestToHome.forces);
    });
  });

  it("throws error if planetCount is not divisible by playerCount", () => {
    expect(() =>
      generateLayout({
        ...DEFAULT_CONFIG,
        playerCount: 3,
        planetCount: 10,
      })
    ).toThrow();
  });
});
