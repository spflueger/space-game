import { describe, it, expect } from "vitest";
import { CLASSIC_RULES, DEFAULT_CONFIG, NEW_RULES, validateConfig, type GameConfig } from "./config.js";

describe("GameConfig and validation", () => {
  it("validates DEFAULT_CONFIG without errors", () => {
    const errors = validateConfig(DEFAULT_CONFIG);
    expect(errors).toEqual([]);
  });

  it("rejects playerCount outside 2-4", () => {
    const tooLow = validateConfig({ ...DEFAULT_CONFIG, playerCount: 1 });
    expect(tooLow.some((e) => e.field === "playerCount")).toBe(true);

    const tooHigh = validateConfig({ ...DEFAULT_CONFIG, playerCount: 5, planetCount: 15 });
    expect(tooHigh.some((e) => e.field === "playerCount")).toBe(true);

    const floatCount = validateConfig({ ...DEFAULT_CONFIG, playerCount: 2.5 });
    expect(floatCount.some((e) => e.field === "playerCount")).toBe(true);
  });

  it("rejects planetCount not divisible by playerCount", () => {
    const errors = validateConfig({
      ...DEFAULT_CONFIG,
      playerCount: 3,
      planetCount: 10,
    });
    expect(errors.some((e) => e.field === "planetCount")).toBe(true);
  });

  it("rejects planetCount <= 0 or non-integer", () => {
    const zero = validateConfig({ ...DEFAULT_CONFIG, planetCount: 0 });
    expect(zero.some((e) => e.field === "planetCount")).toBe(true);

    const negative = validateConfig({ ...DEFAULT_CONFIG, planetCount: -4 });
    expect(negative.some((e) => e.field === "planetCount")).toBe(true);

    const float = validateConfig({ ...DEFAULT_CONFIG, planetCount: 12.5 });
    expect(float.some((e) => e.field === "planetCount")).toBe(true);
  });

  it("accepts 0–4 whole extra route groups and rejects anything else", () => {
    for (const bad of [-1, 5, 0.3, Number.NaN]) {
      const errors = validateConfig({ ...DEFAULT_CONFIG, extraRoutes: bad });
      expect(errors.some((e) => e.field === "extraRoutes"), String(bad)).toBe(true);
    }
    for (const ok of [0, 1, 2, 3, 4]) expect(validateConfig({ ...DEFAULT_CONFIG, extraRoutes: ok })).toEqual([]);
  });

  it("accepts the four capital placements, Inner Ring by default", () => {
    expect(DEFAULT_CONFIG.capitalPlacement).toBe("innerRing");
    for (const capitalPlacement of ["outerEdge", "innerRing", "nearCenter", "randomSymmetric"] as const) {
      expect(validateConfig({ ...DEFAULT_CONFIG, capitalPlacement })).toEqual([]);
    }
    const bad = validateConfig({ ...DEFAULT_CONFIG, capitalPlacement: "corner" as GameConfig["capitalPlacement"] });
    expect(bad.map((e) => e.field)).toEqual(["capitalPlacement"]);
  });

  it("rejects invalid distribution", () => {
    const invalid = validateConfig({
      ...DEFAULT_CONFIG,
      // @ts-expect-error test invalid distribution
      distribution: "spiral",
    });
    expect(invalid.some((e) => e.field === "distribution")).toBe(true);
  });

  it("rejects non-positive routeDistance, roundDurationSeconds, maxRounds, startingForces", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, routeDistance: 0 }).some((e) => e.field === "routeDistance")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, roundDurationSeconds: 0 }).some((e) => e.field === "roundDurationSeconds")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, roundDurationSeconds: -5 }).some((e) => e.field === "roundDurationSeconds")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, maxRounds: 0 }).some((e) => e.field === "maxRounds")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, startingForces: 0 }).some((e) => e.field === "startingForces")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, startingForces: -1 }).some((e) => e.field === "startingForces")).toBe(true);
  });

  it("rejects negative neutralForces, passiveProduction, generateBonus", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForces: -1 }).some((e) => e.field === "neutralForces")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, passiveProduction: -1 }).some((e) => e.field === "passiveProduction")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, generateBonus: -1 }).some((e) => e.field === "generateBonus")).toBe(true);

    // 0 is valid for these
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForces: 0, passiveProduction: 0, generateBonus: 0 })).toEqual([]);
  });

  it("rejects invalid actionsPerPlanet and scanRadius", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, actionsPerPlanet: 0 }).some((e) => e.field === "actionsPerPlanet")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, scanRadius: 0 }).some((e) => e.field === "scanRadius")).toBe(true);
  });

  it("rejects invalid scanDuration and fogHidesOwnership", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, scanDuration: 0 }).some((e) => e.field === "scanDuration")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, scanDuration: -1 }).some((e) => e.field === "scanDuration")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, scanDuration: 1.5 }).some((e) => e.field === "scanDuration")).toBe(true);
    // @ts-expect-error test non-boolean fogHidesOwnership
    expect(validateConfig({ ...DEFAULT_CONFIG, fogHidesOwnership: "yes" }).some((e) => e.field === "fogHidesOwnership")).toBe(true);
  });

  it("validates neutral distribution knobs", () => {
    // @ts-expect-error test invalid neutralDistribution
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistribution: "unknown" }).some((e) => e.field === "neutralDistribution")).toBe(true);
    // Valid strategies
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistribution: "uniform" })).toEqual([]);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistribution: "random" })).toEqual([]);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistribution: "distance" })).toEqual([]);

    // Min & Max bounds
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForcesMin: -1 }).some((e) => e.field === "neutralForcesMin")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForcesMax: -1 }).some((e) => e.field === "neutralForcesMax")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForcesMin: 8, neutralForcesMax: 4 }).some((e) => e.field === "neutralForcesMax")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralForcesMin: 5, neutralForcesMax: 5 })).toEqual([]);

    // Distance focus
    // @ts-expect-error test invalid focus
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistanceFocus: "invalid" }).some((e) => e.field === "neutralDistanceFocus")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistanceFocus: "center" })).toEqual([]);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralDistanceFocus: "home" })).toEqual([]);

    // Jitter
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralJitter: -1 }).some((e) => e.field === "neutralJitter")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralJitter: 1.5 }).some((e) => e.field === "neutralJitter")).toBe(true);
    expect(validateConfig({ ...DEFAULT_CONFIG, neutralJitter: 0 })).toEqual([]);
  });

  it("rejects non-integer seed", () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, seed: 1.5 }).some((e) => e.field === "seed")).toBe(true);
  });

  it("defaults to the New rules preset and accepts the Classic preset (DDR-003 §1)", () => {
    expect(DEFAULT_CONFIG).toMatchObject(NEW_RULES);
    expect(DEFAULT_CONFIG.productionTiming).toBe("beforeBattles");
    expect(CLASSIC_RULES.productionTiming).toBe("afterBattles");
    expect(DEFAULT_CONFIG.autoGenerate).toBe("farthestFromHome");
    expect(CLASSIC_RULES.autoGenerate).toBe("off");
    expect(validateConfig({ ...DEFAULT_CONFIG, ...CLASSIC_RULES })).toEqual([]);
  });

  it("validates the DDR-003 settings", () => {
    const fields = (c: Partial<GameConfig>) => validateConfig({ ...DEFAULT_CONFIG, ...c } as GameConfig).map((e) => e.field);
    expect(fields({ combatModel: "laser" as never })).toContain("combatModel");
    expect(fields({ dieSides: 1 })).toContain("dieSides");
    expect(fields({ dieSides: 2.5 })).toContain("dieSides");
    expect(fields({ dieSides: 2 })).toEqual([]);
    expect(fields({ exchangesPerRound: -1 })).toContain("exchangesPerRound");
    expect(fields({ exchangesPerRound: 0 })).toEqual([]);
    expect(fields({ retreatHitChance: 1.5 })).toContain("retreatHitChance");
    expect(fields({ retreatCostsAction: "yes" as never })).toContain("retreatCostsAction");
    expect(fields({ siegeBlocksPlanet: "no" as never })).toContain("siegeBlocksPlanet");
    expect(fields({ siegeBlocksPlanet: false })).toEqual([]);
    expect(fields({ conquestProductionDelayRounds: -1 })).toContain("conquestProductionDelayRounds");
    expect(fields({ maxGeneratePerPlanet: 0.5 })).toContain("maxGeneratePerPlanet");
    expect(fields({ productionTiming: "never" as never })).toContain("productionTiming");
    expect(fields({ productionTiming: "beforeBattles" })).toEqual([]);
    expect(fields({ autoGenerate: "nearest" as never })).toContain("autoGenerate");
    for (const mode of ["off", "random", "farthestFromHome"] as const) expect(fields({ autoGenerate: mode })).toEqual([]);
  });
});

describe("Deep Space lobby settings (DDR-012 §1)", () => {
  const fields = (patch: Partial<GameConfig>) => validateConfig({ ...DEFAULT_CONFIG, ...patch }).map((e) => e.field);

  it("checks the flight limit (0–5 rounds) and the ruler toggle", () => {
    expect(fields({ maxFlightRounds: 0 })).toEqual([]);
    expect(fields({ maxFlightRounds: 5 })).toEqual([]);
    expect(fields({ maxFlightRounds: 6 })).toContain("maxFlightRounds");
    expect(fields({ maxFlightRounds: 1.5 })).toContain("maxFlightRounds");
    expect(fields({ showRuler: false })).toEqual([]);
    expect(fields({ showRuler: "no" as never })).toContain("showRuler");
    expect(fields({ contactRadius: 0.05 })).toEqual([]);
    expect(fields({ contactRadius: 1.5 })).toContain("contactRadius");
    expect(DEFAULT_CONFIG.contactRadius).toBe(0.2);
  });
  it("creditsExpire is off by default and must be a boolean (DDR-010 §10)", () => {
    expect(DEFAULT_CONFIG.creditsExpire).toBe(false);
    expect(validateConfig({ ...DEFAULT_CONFIG, creditsExpire: true })).toEqual([]);
    expect(validateConfig({ ...DEFAULT_CONFIG, creditsExpire: "yes" as unknown as boolean }).map((e) => e.field)).toContain("creditsExpire");
  });
});

describe("Market phase length (DDR-013 §1)", () => {
  it("defaults to 30 seconds", () => {
    expect(DEFAULT_CONFIG.marketDurationSeconds).toBe(30);
    expect(validateConfig(DEFAULT_CONFIG)).toEqual([]);
  });

  it("rejects values outside 1–600 seconds", () => {
    for (const bad of [0, -5, 601, 2.5]) {
      const errors = validateConfig({ ...DEFAULT_CONFIG, marketDurationSeconds: bad } as GameConfig);
      expect(errors.map((e) => e.field)).toContain("marketDurationSeconds");
    }
    expect(validateConfig({ ...DEFAULT_CONFIG, marketDurationSeconds: 600 })).toEqual([]);
  });
});
