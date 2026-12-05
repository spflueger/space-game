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

/**
 * Geometry of an action bubble in its own local coordinates, with (0, 0) at the bubble centre.
 * The whole bubble (ring, icon, label, badge, steppers) is laid out from these values
 * and then placed on the map with a single translate.
 */
export const BUBBLE_GEOMETRY = {
  /** Radius of the filled bubble disc. */
  radius: 22,
  /** Radius of the hover/active glow ring around the disc. */
  glowRadius: 26,
  /** Icon centre, above the middle so the label fits underneath. */
  iconY: -7,
  iconScale: 0.8,
  /** Label centre line. */
  labelY: 10,
  /** Stack/check badge on the upper right of the disc. */
  badge: { x: 14, y: -13, radius: 8.5 },
  /** Radius of the mini stepper discs (their centres come from `MiniStepper.x/y`). */
  stepperRadius: 10.5,
  /** Gap between the bubble disc and a stepper disc. */
  stepperGap: 2,
} as const;

/** Distance from the bubble centre to a stepper centre: just outside the disc. */
export const STEPPER_OFFSET =
  BUBBLE_GEOMETRY.radius + BUBBLE_GEOMETRY.stepperGap + BUBBLE_GEOMETRY.stepperRadius;

export interface MiniStepper {
  type: "decrement" | "increment";
  x: number;
  y: number;
  label: string;
  tooltip: string;
}

export interface ActionBubble {
  type: "GENERATE" | "SCAN";
  x: number;
  y: number;
  label: string;
  sublabel: string;
  icon: string;
  tooltip: string;
  isActive: boolean;
  stackCount: number;
  steppers: MiniStepper[];
}

/**
 * Calculates positions and labels for quick action bubbles next to a selected owned planet.
 */
export function calculateActionBubbles(
  planetX: number,
  planetY: number,
  planetRadius: number,
  generateBonus = 2,
  mapWidth = 800,
  mapHeight = 800,
  activeAction?: "GENERATE" | "SCAN" | null,
  generateCount = 0
): ActionBubble[] {
  // Bubble offset: place them above-left and above-right of the planet
  // If too close to the top boundary, place them below
  const offsetDistance = planetRadius + 34;
  const isNearTop = planetY - offsetDistance < 40;
  const yDir = isNearTop ? 1 : -1;

  // Horizontal spread: left bubble and right bubble with clear clearance from planet reticle
  const dx = 42;
  const dy = (isNearTop ? planetRadius + 38 : planetRadius + 28) * yDir;

  let genX = planetX - dx;
  let genY = planetY + dy;
  let scanX = planetX + dx;
  let scanY = planetY + dy;

  // Clamp within map bounds. The horizontal clamp leaves room for a stepper disc on either side
  // of the bubble, so the "-" / "+" steppers are not cut off for planets near the left or right edge.
  const padX = STEPPER_OFFSET + BUBBLE_GEOMETRY.stepperRadius + 4;
  genX = Math.max(padX, Math.min(mapWidth - padX, genX));
  genY = Math.max(25, Math.min(mapHeight - 25, genY));
  scanX = Math.max(padX, Math.min(mapWidth - padX, scanX));
  scanY = Math.max(25, Math.min(mapHeight - 25, scanY));

  const isGenActive = activeAction === "GENERATE" || generateCount > 0;
  const isScanActive = activeAction === "SCAN";
  const totalGenUnits = generateCount > 0 ? generateCount * generateBonus : generateBonus;
  const genLabel = `+${totalGenUnits}`;

  let genTooltip = `Generate: produce +${generateBonus} units on this planet (scroll up to add, click to toggle)`;
  if (generateCount > 1) {
    genTooltip = `Generate (${generateCount}x stacked): +${totalGenUnits} units. Click to add more / reset; Scroll down or click '-' to -1.`;
  } else if (generateCount === 1 || isGenActive) {
    genTooltip = `Generate (Active): +${totalGenUnits} units. Click to stack; Scroll down or click '-' to cancel.`;
  }

  // Stepper bubbles: show '-' when generateCount >= 1, and '+' stepper
  const genSteppers: MiniStepper[] = [];
  if (generateCount >= 1) {
    genSteppers.push({
      type: "decrement",
      x: -STEPPER_OFFSET,
      y: 0,
      label: "−",
      tooltip: "Decrement Generate (-1 stack, refunds action budget)",
    });
  }
  genSteppers.push({
    type: "increment",
    x: STEPPER_OFFSET,
    y: 0,
    label: "+",
    tooltip: `Increment Generate (+1 stack, adds +${generateBonus} forces)`,
  });

  return [
    {
      type: "GENERATE",
      x: genX,
      y: genY,
      label: genLabel,
      sublabel: "Gen",
      icon: "⚙️",
      tooltip: genTooltip,
      isActive: isGenActive,
      stackCount: generateCount,
      steppers: genSteppers,
    },
    {
      type: "SCAN",
      x: scanX,
      y: scanY,
      label: "Scan",
      sublabel: "Intel",
      icon: "📡",
      tooltip: isScanActive
        ? "Scan (Active - click to cancel): reveals adjacent forces next round"
        : "Scan: reveal forces on adjacent connected planets next round",
      isActive: isScanActive,
      stackCount: isScanActive ? 1 : 0,
      steppers: [],
    },
  ];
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
 * Distance (map units, of the 800x800 virtual map) from the map edge to the centre of the
 * outermost planet. It leaves room for the planet body (radius 24) and the name label under it
 * (about 21 units), plus a small breathing gap.
 */
export const MAP_EDGE_MARGIN = 60;

/** Smallest side (px) the square map viewport is ever given, so a tiny window can't collapse it. */
export const MIN_MAP_VIEWPORT_PX = 300;

/**
 * Side length (px) of the square map viewport that fits a container: the largest square that
 * fits both dimensions once the container's padding is taken off, never below `minSize`.
 */
export function fitMapViewportSize(
  containerWidth: number,
  containerHeight: number,
  paddingX = 0,
  paddingY = 0,
  minSize = MIN_MAP_VIEWPORT_PX
): number {
  const availW = containerWidth - paddingX;
  const availH = containerHeight - paddingY;
  return Math.max(minSize, Math.floor(Math.min(availW, availH)));
}

/**
 * Transforms a PlayerView into an absolute 2D coordinate model for canvas or SVG rendering.
 * Scales the galaxy outwards to `MAP_EDGE_MARGIN` from the edge so the map fills its viewport.
 */
export function toRenderModel(view: PlayerView, width = 800, height = 800): RenderMapModel {
  const cx = width / 2;
  const cy = height / 2;
  const targetRadius = Math.max(50, Math.min(width, height) / 2 - MAP_EDGE_MARGIN);

  // Find max distance of any planet from center (0.5, 0.5) in normalized coordinates
  let maxNormRadius = 0;
  for (const planet of Object.values(view.planets)) {
    const nx = (planet.position?.x ?? 0.5) - 0.5;
    const ny = (planet.position?.y ?? 0.5) - 0.5;
    const dist = Math.hypot(nx, ny);
    if (dist > maxNormRadius) {
      maxNormRadius = dist;
    }
  }

  // Scale factor: expands the planets outwards proportionally so the outermost planet sits at targetRadius
  const scale = maxNormRadius > 0.001 ? targetRadius / maxNormRadius : 1;

  const renderPlanets: RenderPlanet[] = [];
  const planetPositions: Record<string, { x: number; y: number }> = {};

  for (const planet of Object.values(view.planets)) {
    const normX = planet.position?.x ?? 0.5;
    const normY = planet.position?.y ?? 0.5;

    const x = Math.round(cx + (normX - 0.5) * scale);
    const y = Math.round(cy + (normY - 0.5) * scale);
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
      radius: isOwned ? 24 : 20,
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
