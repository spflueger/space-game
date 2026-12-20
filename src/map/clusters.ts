import type { Rng } from "../utils/prng.js";

/**
 * `clusters` distribution (DDR-014 §1): each player's planets are split into galaxies of 4–9
 * planets, packed from the map centre outwards. Works in planet spacings (1 = the fixed spacing
 * inside a galaxy); `generateLayout` scales the result into the unit disk.
 */

/** Fewest and most planets of a galaxy (DDR-014 §1.2). */
export const GALAXY_MIN_SIZE = 4;
export const GALAXY_MAX_SIZE = 9;
/** Default empty space between the rims of two galaxies, in planet spacings (DDR-014 §1.4). */
export const DEFAULT_GALAXY_GAP = 0.25;
/** Range of `galaxyGap` the server accepts. */
export const MAX_GALAXY_GAP = 2;
/** Default routes per pair of neighbouring galaxies, a seeded pick in [min, max] (DDR-014 §2.2). */
export const DEFAULT_GALAXY_LINKS_MIN = 2;
export const DEFAULT_GALAXY_LINKS_MAX = 3;
/** Most routes per galaxy pair the server accepts. */
export const MAX_GALAXY_LINKS = 5;
/**
 * Longest link between galaxies, in median route lengths inside the galaxies: a Deep Space flight
 * of at most 2 rounds (DDR-014 §2.3). A longer link is only added to keep the map connected.
 */
export const MAX_LINK_UNITS = 2.1;

const CENTRE_CANDIDATES = 600;
const PLANET_CANDIDATES = 40;
/** Space kept free around the Hill in the map centre, in planet spacings. */
const HILL_CLEARANCE = 1;

export interface ClusterPlanet {
  /** Polar position, in planet spacings, theta relative to the sector start */
  r: number;
  theta: number;
  /** Index of the galaxy within the sector (0..galaxiesPerSector-1) */
  galaxy: number;
}

export interface ClusterLayout {
  /** Planets of sector 0; the other sectors are rotations of it */
  planets: ClusterPlanet[];
  galaxiesPerSector: number;
}

/**
 * Seeded galaxy sizes for one sector: a random galaxy count that fits, every galaxy 4–9 planets,
 * the rest shared out at random. Fewer than 4 planets make one small galaxy.
 */
export function galaxySizes(planetsPerSector: number, rng: Rng): number[] {
  const n = planetsPerSector;
  if (n < GALAXY_MIN_SIZE) return [n];
  const fewest = Math.ceil(n / GALAXY_MAX_SIZE);
  const most = Math.max(fewest, Math.floor(n / GALAXY_MIN_SIZE));
  const k = rng.int(fewest, most);
  const sizes = new Array<number>(k).fill(GALAXY_MIN_SIZE);
  let left = n - k * GALAXY_MIN_SIZE;
  while (left > 0) {
    const open = sizes.map((s, i) => (s < GALAXY_MAX_SIZE ? i : -1)).filter((i) => i >= 0);
    sizes[open[rng.int(0, open.length - 1)]!]! += 1;
    left--;
  }
  return sizes;
}

/** Radius of a galaxy of `size` planets, in planet spacings. */
export function galaxyRadius(size: number): number {
  return 0.35 + 0.42 * Math.sqrt(size);
}

interface Pt {
  x: number;
  y: number;
}

const rotate = (p: Pt, a: number): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/**
 * Galaxy centres of sector 0. Each takes the free spot closest to the centre (plus jitter) that
 * keeps `gap` to every galaxy placed so far, its own rotated copies and theirs included.
 */
function packCentres(radii: number[], playerCount: number, gap: number, keepCentreFree: boolean, rng: Rng): Pt[] {
  const step = (2 * Math.PI) / playerCount;
  const centres: Pt[] = [];
  radii.forEach((rg, g) => {
    let best: Pt | null = null;
    let bestScore = Infinity;
    for (let reach = 2 + rg; !best; reach *= 1.5) {
      for (let c = 0; c < CENTRE_CANDIDATES; c++) {
        const r = reach * Math.sqrt(rng.next());
        const a = rng.next() * step;
        const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
        let clear = keepCentreFree ? r - rg - gap - HILL_CLEARANCE : Infinity;
        for (let s = 0; s < playerCount; s++) {
          if (s > 0) clear = Math.min(clear, 2 * r * Math.sin((s * Math.PI) / playerCount) - 2 * rg - gap);
          centres.forEach((q, h) => {
            const o = rotate(q, s * step);
            clear = Math.min(clear, Math.hypot(p.x - o.x, p.y - o.y) - rg - radii[h]! - gap);
          });
        }
        if (clear < 0) continue;
        const score = r + rng.next() * 0.6;
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    centres[g] = best;
  });
  return centres;
}

/** Evenly spread points in a disk (best-candidate), relative to its centre. */
function fillDisk(count: number, radius: number, rng: Rng): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    let best: Pt = { x: 0, y: 0 };
    let bestScore = -Infinity;
    for (let c = 0; c < PLANET_CANDIDATES; c++) {
      const r = radius * Math.sqrt(rng.next());
      const a = rng.next() * 2 * Math.PI;
      const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
      const score = pts.length > 0 ? Math.min(...pts.map((q) => Math.hypot(p.x - q.x, p.y - q.y))) : radius - r;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    pts.push(best);
  }
  return pts;
}

/**
 * Sector 0 of a `clusters` map, in planet spacings. Planets are listed galaxy by galaxy; the
 * caller picks the capital. `keepCentreFree` leaves room for the Hill.
 */
export function clusterSector(planetsPerSector: number, playerCount: number, gap: number, keepCentreFree: boolean, rng: Rng): ClusterLayout {
  const sizes = galaxySizes(planetsPerSector, rng);
  const radii = sizes.map(galaxyRadius);
  const centres = packCentres(radii, playerCount, gap, keepCentreFree, rng);
  const planets: ClusterPlanet[] = [];
  sizes.forEach((size, g) => {
    for (const p of fillDisk(size, radii[g]! - 0.25, rng)) {
      const x = centres[g]!.x + p.x;
      const y = centres[g]!.y + p.y;
      // A galaxy near the sector edge may reach a little past it; the planet keeps its real angle
      planets.push({ r: Math.hypot(x, y), theta: Math.atan2(y, x), galaxy: g });
    }
  });
  return { planets, galaxiesPerSector: sizes.length };
}
