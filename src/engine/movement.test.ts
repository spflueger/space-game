import { describe, it, expect } from "vitest";
import { executeDepartures, advanceFleets, groupArrivalsByPlanet } from "./movement.js";
import type { Fleet, Planet, Route, SendForcesOrder } from "../types.js";

describe("Movement and arrivals", () => {
  const planets: Record<string, Planet> = {
    p1: { id: "p1", name: "P1", ownerId: "player-1", forces: 10, productionRate: 1 },
    p2: { id: "p2", name: "P2", ownerId: "player-2", forces: 8, productionRate: 1 },
    p3: { id: "p3", name: "P3", ownerId: null, forces: 5, productionRate: 1 },
  };

  const routes: Route[] = [
    { from: "p1", to: "p2", distance: 1 },
    { from: "p2", to: "p1", distance: 1 },
    { from: "p1", to: "p3", distance: 2 },
    { from: "p3", to: "p1", distance: 2 },
  ];

  it("deducts forces and creates fleets on departure without mutating input", () => {
    const orders: SendForcesOrder[] = [
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p1", toPlanetId: "p2", forces: 4 },
      { type: "SEND_FORCES", playerId: "player-1", planetId: "p1", toPlanetId: "p3", forces: 3 },
    ];

    const result = executeDepartures(planets, routes, orders, 100);

    // Original planet is not mutated
    expect(planets.p1!.forces).toBe(10);

    // Updated planet deducted forces
    expect(result.updatedPlanets.p1!.forces).toBe(3); // 10 - 4 - 3 = 3

    // Created fleets
    expect(result.launchedFleets).toHaveLength(2);
    expect(result.launchedFleets[0]).toEqual({
      id: "fleet-100",
      ownerId: "player-1",
      from: "p1",
      to: "p2",
      forces: 4,
      remainingDistance: 1,
    });
    expect(result.launchedFleets[1]).toEqual({
      id: "fleet-101",
      ownerId: "player-1",
      from: "p1",
      to: "p3",
      forces: 3,
      remainingDistance: 2,
    });
  });

  it("advances fleets and classifies in-transit vs arrived", () => {
    const initialFleets: Fleet[] = [
      { id: "f1", ownerId: "player-1", from: "p1", to: "p2", forces: 4, remainingDistance: 1 },
      { id: "f2", ownerId: "player-1", from: "p1", to: "p3", forces: 3, remainingDistance: 2 },
    ];

    const step1 = advanceFleets(initialFleets);

    // f1 had remainingDistance 1, decrements to 0 => arrives
    expect(step1.arrivingFleets).toHaveLength(1);
    expect(step1.arrivingFleets[0]!.id).toBe("f1");
    expect(step1.arrivingFleets[0]!.remainingDistance).toBe(0);

    // f2 had remainingDistance 2, decrements to 1 => still in transit
    expect(step1.inTransitFleets).toHaveLength(1);
    expect(step1.inTransitFleets[0]!.id).toBe("f2");
    expect(step1.inTransitFleets[0]!.remainingDistance).toBe(1);

    // Next step: f2 advances and arrives
    const step2 = advanceFleets(step1.inTransitFleets);
    expect(step2.arrivingFleets).toHaveLength(1);
    expect(step2.arrivingFleets[0]!.id).toBe("f2");
    expect(step2.inTransitFleets).toHaveLength(0);
  });

  it("groups arrivals by destination and classifies friendly vs hostile", () => {
    const arrivingFleets: Fleet[] = [
      // Friendly reinforcement to p1 (owner: player-1)
      { id: "f1", ownerId: "player-1", from: "p2", to: "p1", forces: 3, remainingDistance: 0 },
      // Hostile attack on p2 (owner: player-2) by player-1
      { id: "f2", ownerId: "player-1", from: "p1", to: "p2", forces: 4, remainingDistance: 0 },
      // Hostile attack on p2 by player-3
      { id: "f3", ownerId: "player-3", from: "p4", to: "p2", forces: 2, remainingDistance: 0 },
      // Another fleet from player-1 to p2
      { id: "f4", ownerId: "player-1", from: "p5", to: "p2", forces: 2, remainingDistance: 0 },
      // Attack on neutral p3
      { id: "f5", ownerId: "player-1", from: "p1", to: "p3", forces: 5, remainingDistance: 0 },
    ];

    const grouped = groupArrivalsByPlanet(planets, arrivingFleets);

    // p1 friendly reinforcement
    expect(grouped.p1!.friendlyFleets).toHaveLength(1);
    expect(grouped.p1!.totalFriendlyForces).toBe(3);
    expect(grouped.p1!.hostileFleetsByPlayer).toEqual({});

    // p2 hostile attacks
    expect(grouped.p2!.friendlyFleets).toHaveLength(0);
    expect(grouped.p2!.hostileFleetsByPlayer["player-1"]).toHaveLength(2);
    expect(grouped.p2!.totalHostileForcesByPlayer["player-1"]).toBe(6); // 4 + 2
    expect(grouped.p2!.hostileFleetsByPlayer["player-3"]).toHaveLength(1);
    expect(grouped.p2!.totalHostileForcesByPlayer["player-3"]).toBe(2);

    // p3 neutral (all arrivals are hostile relative to neutral garrison)
    expect(grouped.p3!.friendlyFleets).toHaveLength(0);
    expect(grouped.p3!.totalHostileForcesByPlayer["player-1"]).toBe(5);
  });
});
