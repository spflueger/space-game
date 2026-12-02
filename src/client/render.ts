import type { PlayerView, PlanetView } from "../engine/view.js";

export interface RenderPlanet {
  id: string;
  name: string;
  ownerId: string | null;
  forcesDisplay: string;
  isOwned: boolean;
  color: string;
  x: number; // pixel coord
  y: number; // pixel coord
  radius: number;
}

/**
 * Calculates quick force presets given available forces.
 */
export function calculateForcePresets(availableForces: number): {
  quarter: number;
  half: number;
  allMinusOne: number;
  all: number;
} {
  const max = Math.max(0, Math.floor(availableForces));
  return {
    quarter: Math.max(1, Math.floor(max * 0.25)),
    half: Math.max(1, Math.floor(max * 0.5)),
    allMinusOne: Math.max(1, max - 1),
    all: max,
  };
}

/**
 * Returns reachable planet IDs directly connected by a route from the origin planet.
 */
export function getReachablePlanetIds(view: PlayerView, originPlanetId: string): string[] {
  const targetIds = new Set<string>();
  for (const r of view.routes) {
    if (r.from === originPlanetId && r.to !== originPlanetId) {
      targetIds.add(r.to);
    }
  }
  return Array.from(targetIds);
}

/**
 * Returns the human-readable display name for a planet, falling back to planetId.
 */
export function getPlanetDisplayName(view: PlayerView | null, planetId: string): string {
  if (!view) return planetId;
  const p = view.planets[planetId];
  return p?.name || planetId;
}

/**
 * Formats an order for display using clear, human-readable planet names matching the map.
 */
export function formatOrderDisplay(view: PlayerView | null, order: {
  type: string;
  planetId: string;
  toPlanetId?: string;
  forces?: number;
}): string {
  const originName = getPlanetDisplayName(view, order.planetId);

  if (order.type === "SEND_FORCES") {
    const targetName = order.toPlanetId ? getPlanetDisplayName(view, order.toPlanetId) : "?";
    return `SEND ${order.forces ?? 0} from ${originName} → ${targetName}`;
  } else if (order.type === "GENERATE") {
    return `GENERATE on ${originName}`;
  } else if (order.type === "SCAN") {
    return `SCAN from ${originName}`;
  }

  return `${order.type} on ${originName}`;
}

export interface RenderRoute {
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RenderMapModel {
  width: number;
  height: number;
  planets: RenderPlanet[];
  routes: RenderRoute[];
}

export const PLAYER_COLORS: Record<string, string> = {
  "player-1": "#4a90e2", // blue
  "player-2": "#e74c3c", // red
  "player-3": "#2ecc71", // green
  "player-4": "#f39c12", // orange
  neutral: "#7f8c8d",    // gray
};

/**
 * Transforms a PlayerView into an absolute 2D coordinate model for canvas or SVG rendering.
 */
export function toRenderModel(view: PlayerView, width = 600, height = 600): RenderMapModel {
  const padding = 50;
  const renderPlanets: RenderPlanet[] = [];
  const planetPositions: Record<string, { x: number; y: number }> = {};

  for (const planet of Object.values(view.planets)) {
    const normX = planet.position?.x ?? 0.5;
    const normY = planet.position?.y ?? 0.5;

    const x = Math.round(padding + normX * (width - 2 * padding));
    const y = Math.round(padding + normY * (height - 2 * padding));
    planetPositions[planet.id] = { x, y };

    const isOwned = planet.ownerId === view.playerId;
    const color = planet.ownerId ? PLAYER_COLORS[planet.ownerId] || "#9b59b6" : PLAYER_COLORS.neutral!;
    const forcesDisplay = planet.forces !== null ? String(planet.forces) : "?";

    renderPlanets.push({
      id: planet.id,
      name: planet.name,
      ownerId: planet.ownerId,
      forcesDisplay,
      isOwned,
      color,
      x,
      y,
      radius: isOwned ? 22 : 18,
    });
  }

  // Deduplicate undirected edges
  const seenRoutes = new Set<string>();
  const renderRoutes: RenderRoute[] = [];

  for (const route of view.routes) {
    const key = route.from < route.to ? `${route.from}---${route.to}` : `${route.to}---${route.from}`;
    if (seenRoutes.has(key)) continue;
    seenRoutes.add(key);

    const pos1 = planetPositions[route.from];
    const pos2 = planetPositions[route.to];
    if (pos1 && pos2) {
      renderRoutes.push({
        fromId: route.from,
        toId: route.to,
        x1: pos1.x,
        y1: pos1.y,
        x2: pos2.x,
        y2: pos2.y,
      });
    }
  }

  return {
    width,
    height,
    planets: renderPlanets,
    routes: renderRoutes,
  };
}
