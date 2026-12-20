import { flightLimit } from "../engine/deepSpace.js";
import type { PlayerView, PlanetView } from "../engine/view.js";
import { planetSpacing } from "./mapDetail.js";
import type { Order } from "../types.js";
import { cardDef } from "../engine/cards.js";
import { keywordHandler } from "../engine/keywords.js";
import { CAPITAL_RELOCATION_COST, capitalOf } from "../engine/capital.js";
import { fleetRefLabel } from "./cards.js";
import { planetSubSectors, sectorTintAreas, type SectorTintArea } from "./sectorTint.js";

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
  /** Warp planet: drawn with a violet Warp ring */
  warp?: boolean;
  /** Deep Space (DDR-012 §3): a found planet whose owner the player has not seen */
  ownerUnknown?: boolean;
  /** Colour of its sub-sector's tint (sectorTint.ts) */
  tint?: string;
  /** The viewer's capital (their home planet unless moved): marked with a star on the map */
  capital?: boolean;
}

/** Colour of a Deep Space planet whose owner is unknown (DDR-012 §3) */
export const UNKNOWN_OWNER_COLOR = "#3f4a5a";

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
  // Deep Space (DDR-012 §4): every known planet is a target, lanes or not
  // and within the room's rounds per flight (owner Q30; planets count their hit radius)
  if (view.deepSpace) {
    const ds = view.deepSpace;
    const from = view.planets[originPlanetId]?.position;
    const reachOf = (rounds: number) => (rounds > 0 ? rounds * ds.unit + ds.hitRadius : Infinity);
    // A shown lane may take up to 2 rounds (DDR-014 §4)
    const lanes = new Set(view.routes.filter((r) => r.from === originPlanetId).map((r) => r.to));
    return Object.keys(view.planets).filter((id) => {
      if (id === originPlanetId) return false;
      const to = view.planets[id]?.position;
      const reach = reachOf(flightLimit(ds.maxFlightRounds, lanes.has(id)));
      return !from || !to || Math.hypot(from.x - to.x, from.y - to.y) <= reach + 1e-9;
    });
  }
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
  if (planetId.startsWith("@")) return "deep space";
  if (!view) return planetId;
  const p = view.planets[planetId];
  return p?.name || planetId;
}

/**
 * Formats an order for display using clear, human-readable planet names matching the map.
 * `orders` (the whole draft) lets a card play on a send's fleet name where it flies (DDR-012 §7).
 */
export function formatOrderDisplay(
  view: PlayerView | null,
  order: {
    type: string;
    planetId: string;
    toPlanetId?: string;
    forces?: number;
    cardId?: string;
    targets?: Record<string, string>;
  },
  orders: readonly Order[] = []
): string {
  // Command Deck orders (DDR-004)
  if (order.type === "PLAY_CARD" || order.type === "BUY_CARD") {
    const def = order.cardId ? cardDef(order.cardId) : undefined;
    const name = def?.name ?? order.cardId ?? "?";
    if (order.type === "BUY_CARD") return `BUY ${name} (${def?.cost ?? "?"})`;
    const parts = Object.entries(order.targets ?? {}).map(([k, t]) => {
      const label = (keywordHandler(k)?.label ?? k).toLowerCase();
      const fleet = view ? fleetRefLabel(view, orders, t) : null;
      return `${label} ${fleet ?? (view?.planets[t] ? getPlanetDisplayName(view, t) : (cardDef(t)?.name ?? t))}`;
    });
    return `PLAY ${name}${parts.length > 0 ? `: ${parts.join(", ")}` : ""}`;
  }
  const originName = getPlanetDisplayName(view, order.planetId);

  if (order.type === "SEND_FORCES") {
    const targetName = order.toPlanetId ? getPlanetDisplayName(view, order.toPlanetId) : "?";
    return `SEND ${order.forces ?? 0} from ${originName} → ${targetName}`;
  } else if (order.type === "GENERATE") {
    return `GENERATE on ${originName}`;
  } else if (order.type === "SCAN") {
    return `SCAN from ${originName}`;
  } else if (order.type === "RETREAT") {
    const targetName = order.toPlanetId ? getPlanetDisplayName(view, order.toPlanetId) : "?";
    return `RETREAT from ${originName} → ${targetName}`;
  } else if (order.type === "RELOCATE_CAPITAL") {
    return `MOVE CAPITAL to ${originName} (${CAPITAL_RELOCATION_COST} Credits)`;
  } else if (order.type === "SURVEY") {
    return `SURVEY from ${originName}`;
  } else if (order.type === "FLY") {
    // Deep Space (DDR-012 §4): a stranded fleet flies on
    const targetName = order.toPlanetId ? getPlanetDisplayName(view, order.toPlanetId) : "?";
    return `FLY stranded fleet → ${targetName}`;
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
  /** Warp route between two Warp planets: drawn as a dashed violet lane */
  warp?: boolean;
  /** One of the extra route groups */
  extra?: boolean;
}

/** Colour of Warp planets and Warp routes on the maps. */
export const WARP_COLOR = "#a855f7";

/**
 * Dash segments of a straight line from (x1, y1) to (x2, y2): `dash` long, `gap` apart. Used for
 * the Warp routes, so the map shows them as a lane of their own.
 */
export function dashSegments(x1: number, y1: number, x2: number, y2: number, dash = 10, gap = 7): Array<[number, number, number, number]> {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length <= 0) return [];
  const ux = (x2 - x1) / length;
  const uy = (y2 - y1) / length;
  const result: Array<[number, number, number, number]> = [];
  for (let at = 0; at < length; at += dash + gap) {
    const end = Math.min(length, at + dash);
    result.push([x1 + ux * at, y1 + uy * at, x1 + ux * end, y1 + uy * end]);
  }
  return result;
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

/**
 * Calculates the hit area radius in world units for a planet.
 * On coarse pointers (touch), guarantees a minimum on-screen radius of ~22px.
 */
export function planetHitRadius(
  baseRadius: number,
  viewportSize: number,
  zoom: number,
  coarsePointer: boolean,
  minScreenRadiusPx = 22
): number {
  const defaultHit = baseRadius + 8;
  if (!coarsePointer) return defaultHit;

  const screenScale = (Math.max(200, viewportSize) / 800) * Math.max(0.2, zoom);
  const minWorldRadius = minScreenRadiusPx / screenScale;
  return Math.max(defaultHit, minWorldRadius);
}

/**
 * Given a click/tap point in world coordinates, finds the closest planet whose hit circle covers it.
 * Where multiple planet hit circles overlap, the closer planet to the touch point wins.
 */
export function findClosestPlanetAtPoint<T extends { id: string; x: number; y: number; radius: number }>(
  planets: T[],
  worldX: number,
  worldY: number,
  viewportSize: number,
  zoom: number,
  coarsePointer: boolean
): T | null {
  let closest: T | null = null;
  let minDistance = Infinity;

  for (const p of planets) {
    const hitR = planetHitRadius(p.radius, viewportSize, zoom, coarsePointer);
    const d = Math.hypot(p.x - worldX, p.y - worldY);
    if (d <= hitR && d < minDistance) {
      minDistance = d;
      closest = p;
    }
  }

  return closest;
}

/**
 * Counter-scale for text elements in Pixi so font sizes stay legible (>= minScreenPx)
 * on small viewports and zoomed-out views, without growing on desktop.
 */
export function fontCounterScale(
  viewportSize: number,
  zoom: number,
  minScreenPx = 11,
  baseWorldPx = 11,
  maxScale = 2.5
): number {
  const screenScale = (Math.max(200, viewportSize) / 800) * Math.max(0.2, zoom);
  const currentPx = baseWorldPx * screenScale;
  if (currentPx >= minScreenPx) return 1;
  return Math.min(maxScale, Math.max(1, minScreenPx / currentPx));
}

/**
 * Scale for an on-map element that grows and shrinks WITH the zoom (T98), within limits: its
 * on-screen size is `baseUnits` map units at the current zoom, clamped to [minPx, maxPx]. The
 * element lives in the camera group, so 1 means "follows the zoom exactly".
 */
export function zoomFollowScale(
  viewportSize: number,
  zoom: number,
  baseUnits: number,
  minPx: number,
  maxPx: number
): number {
  const screenScale = (Math.max(200, viewportSize) / 800) * Math.max(0.2, zoom);
  const px = baseUnits * screenScale;
  const target = Math.max(minPx, Math.min(maxPx, px));
  return target / px;
}

/** On-screen limits (px) of an 11-unit label: still readable far out, not huge far in. */
export const MAP_LABEL_PX = { base: 11, min: 7, max: 17 };
/** On-screen limits (px) of an action bubble disc; touch screens keep a finger-sized minimum. */
export const BUBBLE_DISC_PX = { min: 30, minCoarse: 44, max: 64 };

/** Scale for badges, arrow numbers and replay labels (T98). */
export function mapLabelScale(viewportSize: number, zoom: number): number {
  return zoomFollowScale(viewportSize, zoom, MAP_LABEL_PX.base, MAP_LABEL_PX.min, MAP_LABEL_PX.max);
}

/** Scale for the action bubbles and their ✓ (T98). */
export function mapBubbleScale(viewportSize: number, zoom: number, coarsePointer: boolean): number {
  const min = coarsePointer ? BUBBLE_DISC_PX.minCoarse : BUBBLE_DISC_PX.min;
  return zoomFollowScale(viewportSize, zoom, BUBBLE_GEOMETRY.radius * 2, min, Math.max(min, BUBBLE_DISC_PX.max));
}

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
  type: "GENERATE" | "SCAN" | "SURVEY";
  x: number;
  y: number;
  label: string;
  sublabel: string;
  icon: string;
  tooltip: string;
  isActive: boolean;
  stackCount: number;
  steppers: MiniStepper[];
  /** Greyed out: the action is not possible on this planet right now (DDR-003) */
  disabled?: boolean;
}

/** The part of the board (map units) the player currently sees, for placing popups (T94). */
export interface VisibleBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * How far to move a left/right pair as one so both fit in [lo, hi]: towards the inside when one
 * sticks out, 0 when both fit or the pair is wider than the room.
 */
export function pairShift(left: number, right: number, lo: number, hi: number): number {
  if (right - left > hi - lo) return 0;
  if (left < lo) return lo - left;
  if (right > hi) return hi - right;
  return 0;
}

/**
 * Where the ✓ that closes the action popup goes (T94): centred between the bubbles, on the side
 * away from the planet, so it never covers a bubble or its steppers.
 */
export function actionPopupCloseAnchor(
  bubbles: readonly Pick<ActionBubble, "x" | "y">[],
  planetY: number,
  scale = 1
): { x: number; y: number } | null {
  if (bubbles.length === 0) return null;
  const x = bubbles.reduce((sum, b) => sum + b.x, 0) / bubbles.length;
  const above = bubbles.every((b) => b.y < planetY);
  const y = above
    ? Math.min(...bubbles.map((b) => b.y)) - (BUBBLE_GEOMETRY.radius + 16) * scale
    : Math.max(...bubbles.map((b) => b.y)) + (BUBBLE_GEOMETRY.radius + 16) * scale;
  return { x, y };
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
  generateCount = 0,
  scale = 1,
  hasScan = false,
  bounds?: VisibleBounds
): ActionBubble[] {
  // The popup stays inside what the player sees (T94); without bounds, inside the board
  const minX = bounds?.minX ?? 0;
  const minY = bounds?.minY ?? 0;
  const maxX = bounds?.maxX ?? mapWidth;
  const maxY = bounds?.maxY ?? mapHeight;

  // Bubble offset: place them above-left and above-right of the planet
  // If too close to the top boundary, place them below
  const offsetDistance = planetRadius + 34 * scale;
  // Room above for the bubbles and the ✓ that closes the popup (actionPopupCloseAnchor)
  const isNearTop = planetY - offsetDistance < minY + 50 * scale;
  const yDir = isNearTop ? 1 : -1;

  // Horizontal spread: ensure the right stepper on Generate doesn't overlap the Scan bubble when scaled
  const minSeparation = (STEPPER_OFFSET + BUBBLE_GEOMETRY.stepperRadius + BUBBLE_GEOMETRY.radius + 6) * scale;
  const dx = Math.max(42 * scale, minSeparation / 2);
  const dy = (isNearTop ? planetRadius + 38 * scale : planetRadius + 28 * scale) * yDir;

  let genX = planetX - dx;
  let genY = planetY + dy;
  let scanX = planetX + dx;
  let scanY = planetY + dy;

  // Keep the popup inside the bounds. The horizontal padding leaves room for a stepper disc on
  // either side of a bubble. Near a side edge both bubbles move inwards together, so they keep
  // their spacing instead of being squeezed onto each other (T94).
  const padX = (STEPPER_OFFSET + BUBBLE_GEOMETRY.stepperRadius + 4) * scale;
  const padY = Math.max(25, (BUBBLE_GEOMETRY.radius + 3) * scale);
  const shiftX = pairShift(genX, scanX, minX + padX, maxX - padX);
  genX += shiftX;
  scanX += shiftX;
  genX = Math.max(minX + padX, Math.min(maxX - padX, genX));
  scanX = Math.max(minX + padX, Math.min(maxX - padX, scanX));
  genY = Math.max(minY + padY, Math.min(maxY - padY, genY));
  scanY = Math.max(minY + padY, Math.min(maxY - padY, scanY));

  const isGenActive = activeAction === "GENERATE" || generateCount > 0;
  const isScanActive = hasScan || activeAction === "SCAN";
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
        ? "Scan (Active - click to cancel): shows live forces and owners of planets in scan range for the next rounds"
        : "Scan: show live forces and owners of planets in scan range for the next rounds",
      isActive: isScanActive,
      stackCount: isScanActive ? 1 : 0,
      steppers: [],
    },
  ];
}

/** A galaxy's outline: a circle around the shown planets of one galaxy, in map units */
export interface GalaxyOutline {
  id: number;
  x: number;
  y: number;
  r: number;
}

/** Map units an outline keeps around its outermost planet centre, at full planet size */
export const GALAXY_OUTLINE_PAD = 46;

/**
 * Outline circles of the galaxies (DDR-014 §1.5): the centre of each galaxy's shown planets, out to
 * the farthest of them plus a pad. In Deep Space only found planets count, so an outline grows as
 * the galaxy is explored.
 */
export function galaxyOutlines(
  planets: ReadonlyArray<{ id: string; galaxy?: number }>,
  positions: Readonly<Record<string, { x: number; y: number }>>,
  planetScale = 1
): GalaxyOutline[] {
  const groups = new Map<number, { x: number; y: number }[]>();
  for (const p of planets) {
    const pos = positions[p.id];
    if (p.galaxy === undefined || !pos) continue;
    groups.set(p.galaxy, [...(groups.get(p.galaxy) ?? []), pos]);
  }
  return [...groups]
    .sort((a, b) => a[0] - b[0])
    .map(([id, pts]) => {
      const x = pts.reduce((t, p) => t + p.x, 0) / pts.length;
      const y = pts.reduce((t, p) => t + p.y, 0) / pts.length;
      const r = Math.max(...pts.map((p) => Math.hypot(p.x - x, p.y - y))) + GALAXY_OUTLINE_PAD * planetScale;
      return { id, x, y, r };
    });
}

export interface RenderMapModel {

  width: number;
  height: number;
  planets: RenderPlanet[];
  routes: RenderRoute[];
  /** Faint coloured areas of the sub-sectors (DDR-006 §5), drawn under the routes */
  sectorTints?: SectorTintArea[];
  /** Faint outline circles of the galaxies on a `clusters` map (DDR-014 §1.5), from the planets shown */
  galaxyOutlines?: GalaxyOutline[];
  /** Normalized map position → map units: x = cx + (nx − 0.5) × scale (Deep Space needs it for points) */
  projection?: { cx: number; cy: number; scale: number };
  /**
   * Size of the planets and their markers relative to full size (T181, T186, `planetScaleFor`):
   * about 0.85 on a 12-planet map, smaller on denser maps; the zoom maximum grows by its inverse
   */
  planetScale?: number;
  /** The planet spacing behind `planetScale` (map units; Deep Space: its distance unit) */
  spacing?: number;
}

/**
 * Planet spacing (map units) from which planets are drawn at full size (T181): a planet's radius
 * is about 15 % of the spacing (T186, owner 2026-12-20: a bit larger than 12 %), so planets never crowd out the fleets and arrows between
 * them, and a big map looks like a small one zoomed out.
 */
export const PLANET_SPACING_REFERENCE = 160;
/** Smallest planet scale, so even a crowded map keeps tappable planets when zoomed in. */
export const MIN_PLANET_SCALE = 0.25;

/** The planet scale for a planet spacing in map units (T181). */
export function planetScaleFor(spacingUnits: number): number {
  if (!Number.isFinite(spacingUnits)) return 1;
  return Math.max(MIN_PLANET_SCALE, Math.min(1, spacingUnits / PLANET_SPACING_REFERENCE));
}

/**
 * The Survey bubble of Deep Space (DDR-012 §3), centred below (or above) the Generate and Scan
 * bubbles, one bubble further away from the planet.
 */
export function surveyBubble(
  bubbles: readonly ActionBubble[],
  planetY: number,
  isActive: boolean,
  scale = 1
): ActionBubble | null {
  if (bubbles.length === 0) return null;
  const x = bubbles.reduce((sum, b) => sum + b.x, 0) / bubbles.length;
  const y0 = bubbles.reduce((sum, b) => sum + b.y, 0) / bubbles.length;
  const dir = y0 >= planetY ? 1 : -1;
  return {
    type: "SURVEY",
    x,
    y: y0 + dir * (BUBBLE_GEOMETRY.radius * 2 + 10) * scale,
    label: "Survey",
    sublabel: "Find",
    icon: "🔭",
    tooltip: isActive
      ? "Survey (Active - click to cancel): finds the planets around this planet, without units or owners"
      : "Survey: find the planets around this planet (1 action); no units or owners",
    isActive,
    stackCount: isActive ? 1 : 0,
    steppers: [],
  };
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
 * Size (px) of the map area that fills a container (T97): the whole box once the container's
 * padding is taken off, each side never below `minSize`.
 */
export function fitMapArea(
  containerWidth: number,
  containerHeight: number,
  paddingX = 0,
  paddingY = 0,
  minSize = MIN_MAP_VIEWPORT_PX
): { width: number; height: number } {
  return {
    width: Math.max(minSize, Math.floor(containerWidth - paddingX)),
    height: Math.max(minSize, Math.floor(containerHeight - paddingY)),
  };
}

/**
 * Transforms a PlayerView into an absolute 2D coordinate model for canvas or SVG rendering.
 * Scales the galaxy outwards to `MAP_EDGE_MARGIN` from the edge so the map fills its viewport.
 */
export function toRenderModel(view: PlayerView, width = 800, height = 800): RenderMapModel {
  const cx = width / 2;
  const cy = height / 2;
  const targetRadius = Math.max(50, Math.min(width, height) / 2 - MAP_EDGE_MARGIN);

  // Find max distance of any planet from center (0.5, 0.5) in normalized coordinates. Deep Space
  // (DDR-012): the whole map's radius, so finding planets never rescales the board.
  let maxNormRadius = view.deepSpace?.mapRadius ?? 0;
  for (const planet of view.deepSpace ? [] : Object.values(view.planets)) {
    const nx = (planet.position?.x ?? 0.5) - 0.5;
    const ny = (planet.position?.y ?? 0.5) - 0.5;
    const dist = Math.hypot(nx, ny);
    if (dist > maxNormRadius) {
      maxNormRadius = dist;
    }
  }

  // Scale factor: expands the planets outwards proportionally so the outermost planet sits at targetRadius
  const scale = maxNormRadius > 0.001 ? targetRadius / maxNormRadius : 1;

  // Planet size follows the spacing (T181, T186). Deep Space takes its distance unit (the median
  // route length), which is fixed from round 1 while planets are still being found.
  const spacing = view.deepSpace
    ? view.deepSpace.unit * scale
    : planetSpacing(
        Object.values(view.planets).map((p) => ({
          x: ((p.position?.x ?? 0.5) - 0.5) * scale,
          y: ((p.position?.y ?? 0.5) - 0.5) * scale,
        }))
      );
  const planetScale = planetScaleFor(spacing);

  const renderPlanets: RenderPlanet[] = [];
  // Only the viewer's own capital is in the view (other players' stay server-side)
  const capitalId = capitalOf(view.players[view.playerId]);
  const planetPositions: Record<string, { x: number; y: number }> = {};

  for (const planet of Object.values(view.planets)) {
    const normX = planet.position?.x ?? 0.5;
    const normY = planet.position?.y ?? 0.5;

    const x = Math.round(cx + (normX - 0.5) * scale);
    const y = Math.round(cy + (normY - 0.5) * scale);
    planetPositions[planet.id] = { x, y };

    const isOwned = planet.ownerId === view.playerId;
    const color = planet.ownerUnknown
      ? UNKNOWN_OWNER_COLOR
      : planet.ownerId
        ? PLAYER_COLORS[planet.ownerId] || "#9b59b6"
        : PLAYER_COLORS.neutral!;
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
      radius: (isOwned ? 24 : 20) * planetScale,
      ...(planet.warp ? { warp: true } : {}),
      ...(planet.ownerUnknown ? { ownerUnknown: true } : {}),
      ...(planet.id === capitalId ? { capital: true } : {}),
    });
  }

  // Sub-sectors (DDR-006 §5): a tint per sub-sector, and each planet's name in its colour
  const sectorTints = sectorTintAreas(view.subSectors, planetPositions);
  const tintOf = Object.fromEntries(sectorTints.map((a) => [a.id, a.color]));
  const subSectorOf = planetSubSectors(view.subSectors);
  for (const p of renderPlanets) {
    const tint = tintOf[subSectorOf[p.id] ?? ""];
    if (tint) p.tint = tint;
  }

  const outlines = galaxyOutlines(Object.values(view.planets), planetPositions, planetScale);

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
        ...(route.warp ? { warp: true } : {}),
        ...(route.extra ? { extra: true } : {}),
      });
    }
  }

  return {
    width,
    height,
    planets: renderPlanets,
    routes: renderRoutes,
    ...(sectorTints.length > 0 ? { sectorTints } : {}),
    ...(outlines.length > 0 ? { galaxyOutlines: outlines } : {}),
    projection: { cx, cy, scale },
    ...(planetScale < 1 ? { planetScale } : {}),
    ...(Number.isFinite(spacing) ? { spacing } : {}),
  };
}

/** Largest on-screen radius (px) of an own planet: zooming in further only adds room between planets (T186). */
export const PLANET_MAX_SCREEN_RADIUS_PX = 36;

/**
 * The share of its size a planet keeps at this zoom so an own planet stays within
 * `PLANET_MAX_SCREEN_RADIUS_PX` on screen (T186); 1 below the cap. Rounded down to 5 % steps, so
 * the map is redrawn a few times per zoom instead of on every frame of a pinch.
 */
export function planetZoomCap(planetScale: number, unitsPerPx: number, zoom: number): number {
  const px = (24 * planetScale * zoom) / Math.max(1e-6, unitsPerPx);
  if (px <= PLANET_MAX_SCREEN_RADIUS_PX) return 1;
  return Math.max(0.05, Math.floor((PLANET_MAX_SCREEN_RADIUS_PX / px) * 20) / 20);
}

/** The model with every planet shrunk to `cap` of its size (and its markers, via `planetScale`). */
export function withPlanetCap(model: RenderMapModel, cap: number): RenderMapModel {
  if (cap >= 1) return model;
  return {
    ...model,
    planets: model.planets.map((p) => ({ ...p, radius: p.radius * cap })),
    planetScale: (model.planetScale ?? 1) * cap,
  };
}
