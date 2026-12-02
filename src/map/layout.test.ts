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

  it("distributes planets homogeneously inside the circular disk (inner and outer radii)", () => {
    // With 12 planets across 2 players (6 per sector), planets should occupy interior and exterior radii
    const layout = generateLayout({ ...DEFAULT_CONFIG, playerCount: 2, planetCount: 12 });
    const radii = Object.values(layout.planets).map((p) =>
      Math.hypot(p.position!.x - 0.5, p.position!.y - 0.5)
    );

    const minRadius = Math.min(...radii);
    const maxRadius = Math.max(...radii);

    // In Cartesian unit coordinates centered at (0.5, 0.5) with radius factor 0.45:
    // Planets should span from interior (r < 0.30) to outer perimeter (r > 0.35)
    expect(minRadius).toBeLessThan(0.30);
    expect(maxRadius).toBeGreaterThan(0.35);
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
