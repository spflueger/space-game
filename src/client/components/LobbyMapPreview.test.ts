import { describe, it, expect } from "vitest";
import {
  projectPreviewPlanets,
  deduplicatePreviewRoutes,
  type LobbyMapPlanet,
  type LobbyMapRoute,
} from "./LobbyMapPreview.js";

describe("LobbyMapPreview", () => {
  const samplePlanets: LobbyMapPlanet[] = [
    { id: "p-0", name: "Home 1", ownerId: "player-1", position: { x: 0.85, y: 0.5 } },
    { id: "p-1", name: "Neutral 1", ownerId: null, position: { x: 0.5, y: 0.5 } },
    { id: "p-2", name: "Home 2", ownerId: "player-2", position: { x: 0.15, y: 0.5 } },
  ];

  const sampleRoutes: LobbyMapRoute[] = [
    { from: "p-0", to: "p-1" },
    { from: "p-1", to: "p-0" }, // duplicate reverse
    { from: "p-1", to: "p-2" },
  ];

  it("projects normalized planet coordinates into centered 800x800 SVG space", () => {
    const projected = projectPreviewPlanets(samplePlanets, 800, 330);

    expect(projected["p-1"]).toBeDefined();
    // Center planet (0.5, 0.5) maps to (400, 400)
    expect(projected["p-1"]!.x).toBe(400);
    expect(projected["p-1"]!.y).toBe(400);
    expect(projected["p-1"]!.isHome).toBe(false);

    // Home 1 (0.85, 0.5) is to the right
    expect(projected["p-0"]!.x).toBeGreaterThan(400);
    expect(projected["p-0"]!.isHome).toBe(true);
    expect(projected["p-0"]!.radius).toBeGreaterThan(projected["p-1"]!.radius);

    // Home 2 (0.15, 0.5) is to the left
    expect(projected["p-2"]!.x).toBeLessThan(400);
    expect(projected["p-2"]!.isHome).toBe(true);
  });

  it("deduplicates undirected routes for clean rendering", () => {
    const unique = deduplicatePreviewRoutes(sampleRoutes);
    expect(unique).toHaveLength(2);
    expect(unique.some((r) => (r.from === "p-0" && r.to === "p-1") || (r.from === "p-1" && r.to === "p-0"))).toBe(true);
    expect(unique.some((r) => r.from === "p-1" && r.to === "p-2")).toBe(true);
  });

  it("handles empty planets gracefully without throwing", () => {
    const projected = projectPreviewPlanets([]);
    expect(projected).toEqual({});
  });
});
