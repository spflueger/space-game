import { describe, it, expect } from "vitest";
import { applyProduction, resolveScans } from "./production.js";
import type { GenerateOrder, Planet, Route, ScanOrder } from "../types.js";

describe("Production and Generate", () => {
  const planets: Record<string, Planet> = {
    p1: { id: "p1", name: "P1", ownerId: "player-1", forces: 10, productionRate: 1 },
    p2: { id: "p2", name: "P2", ownerId: "player-2", forces: 5, productionRate: 2 },
    p3: { id: "p3", name: "P3", ownerId: null, forces: 3, productionRate: 1 },
  };

  it("applies passive production to owned planets only without mutating input", () => {
    const result = applyProduction(planets, [], new Set(), { passiveProduction: 1, generateBonus: 2 });

    expect(planets.p1!.forces).toBe(10); // input unchanged
    expect(result.updatedPlanets.p1!.forces).toBe(11);
    expect(result.updatedPlanets.p2!.forces).toBe(7); // 5 + 2
    expect(result.updatedPlanets.p3!.forces).toBe(3); // neutral unchanged
  });

  it("applies GENERATE bonus stacking per order", () => {
    const orders: GenerateOrder[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "p1" },
      { type: "GENERATE", playerId: "player-1", planetId: "p1" },
    ];

    const result = applyProduction(planets, orders, new Set(), { passiveProduction: 1, generateBonus: 2 });
    // p1: 10 + 1 passive + (2 * 2) generate = 15
    expect(result.updatedPlanets.p1!.forces).toBe(15);
    expect(result.productionGainedByPlanet.p1).toBe(5);
  });

  it("voids GENERATE on planets that changed ownership in combat", () => {
    const orders: GenerateOrder[] = [
      { type: "GENERATE", playerId: "player-1", planetId: "p1" },
    ];

    // p1 was conquered by player-2
    const conquered = new Set(["p1"]);
    const modifiedPlanets: Record<string, Planet> = {
      ...planets,
      p1: { ...planets.p1!, ownerId: "player-2" },
    };

    const result = applyProduction(modifiedPlanets, orders, conquered, { passiveProduction: 1, generateBonus: 2 });
    // New owner gets passive production (10 + 1 = 11), but previous owner's GENERATE is void
    expect(result.updatedPlanets.p1!.forces).toBe(11);
    expect(result.productionGainedByPlanet.p1).toBe(1);
  });
});

describe("resolveScans", () => {
  const planets: Record<string, Planet> = {
    p1: { id: "p1", name: "P1", ownerId: "player-1", forces: 10, productionRate: 1 },
    p2: { id: "p2", name: "P2", ownerId: "player-2", forces: 8, productionRate: 1 },
    p3: { id: "p3", name: "P3", ownerId: null, forces: 4, productionRate: 1 },
    p4: { id: "p4", name: "P4", ownerId: null, forces: 6, productionRate: 1 },
  };

  const routes: Route[] = [
    { from: "p1", to: "p2", distance: 1 },
    { from: "p2", to: "p1", distance: 1 },
    { from: "p2", to: "p3", distance: 1 },
    { from: "p3", to: "p2", distance: 1 },
    { from: "p3", to: "p4", distance: 1 },
    { from: "p4", to: "p3", distance: 1 },
  ];

  it("reveals planets within scanRadius hops", () => {
    const orders: ScanOrder[] = [
      { type: "SCAN", playerId: "player-1", planetId: "p1" },
    ];

    // scanRadius: 1 from p1 => p1 (dist 0), p2 (dist 1)
    const intelRadius1 = resolveScans(planets, routes, orders, new Set(), 1, { scanRadius: 1 });
    expect(intelRadius1["player-1"]).toBeDefined();
    expect(intelRadius1["player-1"]!.round).toBe(1);
    expect(intelRadius1["player-1"]!.planetForces).toEqual({
      p1: 10,
      p2: 8,
    });

    // scanRadius: 2 from p1 => p1, p2, p3
    const intelRadius2 = resolveScans(planets, routes, orders, new Set(), 1, { scanRadius: 2 });
    expect(intelRadius2["player-1"]!.planetForces).toEqual({
      p1: 10,
      p2: 8,
      p3: 4,
    });
  });

  it("voids SCAN from a planet conquered this round", () => {
    const orders: ScanOrder[] = [
      { type: "SCAN", playerId: "player-1", planetId: "p1" },
    ];

    const conquered = new Set(["p1"]);
    const intel = resolveScans(planets, routes, orders, conquered, 1, { scanRadius: 1 });
    expect(intel["player-1"]).toBeUndefined();
  });
});
