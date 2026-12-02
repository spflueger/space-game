import type { GameConfig } from "../config.js";
import type { Planet } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface PlanetLayoutResult {
  planets: Record<string, Planet>;
  /** Ordered list of planet IDs per sector: sectorPlanets[sectorIndex][indexInSector] */
  sectorPlanets: string[][];
}

/** Normalised universe: the disk has radius 1 and is mapped onto the unit square later. */
const HOME_RADIUS = 0.85;
const MIN_PLANET_RADIUS = 0.12;
const MAX_PLANET_RADIUS = 0.95;
const RIM_RADIUS = 1;
/** Candidates sampled per planet. More candidates give more even spacing. */
const CANDIDATES_PER_PLANET = 64;

interface ProtoPlanetShape {
  r: number;
  theta: number; // relative to sector start [0, sectorAngle)
}

/**
 * Evenly spaced scatter for one sector (Mitchell's best-candidate sampling).
 *
 * The home planet is fixed on the outer part of the disk, centred in the sector. Every further planet
 * is the best of several random candidates, where "best" means furthest from every already placed
 * planet **including all rotated copies in the other sectors** and from the rim of the universe.
 * That keeps the whole disk (not just one sector) evenly filled, and keeps the result symmetric
 * because the other sectors are exact rotations of this one.
 */
function scatterSector(
  planetsPerSector: number,
  playerCount: number,
  rng: ReturnType<typeof createRng>
): ProtoPlanetShape[] {
  const sectorAngle = (2 * Math.PI) / playerCount;
  const placed: { x: number; y: number }[] = [];

  const addWithRotations = (r: number, theta: number): void => {
    for (let k = 0; k < playerCount; k++) {
      const a = theta + k * sectorAngle;
      placed.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
  };

  const shapes: ProtoPlanetShape[] = [{ r: HOME_RADIUS, theta: sectorAngle * 0.5 }];
  addWithRotations(HOME_RADIUS, sectorAngle * 0.5);

  for (let i = 1; i < planetsPerSector; i++) {
    let best: ProtoPlanetShape | null = null;
    let bestScore = -Infinity;

    for (let c = 0; c < CANDIDATES_PER_PLANET; c++) {
      // Area-uniform radius so candidates are not biased towards the centre.
      const u = rng.next();
      const r = Math.sqrt(MIN_PLANET_RADIUS ** 2 + u * (MAX_PLANET_RADIUS ** 2 - MIN_PLANET_RADIUS ** 2));
      const theta = rng.next() * sectorAngle;
      const cx = Math.cos(theta) * r;
      const cy = Math.sin(theta) * r;

      let score = 2 * (RIM_RADIUS - r); // twice the gap to the rim, i.e. a planet sits half a spacing inside it
      for (const q of placed) {
        score = Math.min(score, Math.hypot(cx - q.x, cy - q.y));
      }
      // Distance to this candidate's own rotated copies (not placed yet).
      for (let k = 1; k < playerCount; k++) {
        score = Math.min(score, 2 * r * Math.sin((k * Math.PI) / playerCount));
      }

      if (score > bestScore) {
        bestScore = score;
        best = { r, theta };
      }
    }

    const chosen = best!;
    shapes.push(chosen);
    addWithRotations(chosen.r, chosen.theta);
  }

  return shapes;
}

/**
 * Concentric rings for one sector. Every ring is split evenly among the sectors, so the whole disk
 * is a set of regular rings (the "circle" look).
 *
 * - Radii grow evenly up to the home ring. The number of rings `K` is chosen so the radial gap is
 *   about the arc gap along a ring (N = pi * K * (K + 1) planets give equal gaps).
 * - Each ring gets planets in proportion to its circumference (largest remainder), at least one.
 * - Angles inside a ring are evenly spaced. Every other ring is shifted by half a step so the
 *   planets interlock like a hex pattern. The home planet (index 0) sits on the outer ring.
 *
 * Positions never coincide: planets on one ring have distinct angles in `[0, sectorAngle)`, and
 * different rings have different radii.
 */
function ringSector(planetsPerSector: number, playerCount: number): ProtoPlanetShape[] {
  const sectorAngle = (2 * Math.PI) / playerCount;
  const total = planetsPerSector * playerCount;

  const idealRings = (-1 + Math.sqrt(1 + (4 * total) / Math.PI)) / 2;
  const rings = Math.max(1, Math.min(planetsPerSector, Math.round(idealRings)));

  // Ring 0 is the outer (home) ring, ring `rings - 1` the innermost.
  const radii = Array.from({ length: rings }, (_, k) => (HOME_RADIUS * (rings - k)) / rings);
  const radiusSum = radii.reduce((a, b) => a + b, 0);

  // Every ring gets one planet, then the rest are shared by circumference (largest remainder).
  const counts = radii.map(() => 1);
  let remaining = planetsPerSector - rings;
  const shares = radii.map((r) => Math.max(0, (r / radiusSum) * planetsPerSector - 1));
  shares.forEach((share, k) => {
    const give = Math.min(Math.floor(share), remaining);
    counts[k]! += give;
    remaining -= give;
  });
  const byRemainder = shares
    .map((share, k) => ({ k, frac: share - Math.floor(share) }))
    .sort((x, y) => y.frac - x.frac || x.k - y.k);
  for (const { k } of byRemainder) {
    if (remaining <= 0) break;
    counts[k]! += 1;
    remaining -= 1;
  }
  // Any leftover (rounding) goes to the outermost rings, which have the most room.
  for (let k = 0; remaining > 0; k = (k + 1) % rings) {
    counts[k]! += 1;
    remaining -= 1;
  }

  const shapes: ProtoPlanetShape[] = [];
  for (let k = 0; k < rings; k++) {
    const count = counts[k]!;
    const shift = k % 2 === 1 ? 0.5 : 0;
    for (let j = 0; j < count; j++) {
      const theta = (sectorAngle * 0.5 + (sectorAngle * (j + shift)) / count) % sectorAngle;
      shapes.push({ r: radii[k]!, theta });
    }
  }
  return shapes;
}

/**
 * Generate a rotationally symmetric set of planets partitioned equally among players.
 *
 * The universe forms a circular galactic disk where planets are distributed homogeneously
 * across concentric rings from the core to the perimeter.
 *
 * For each sector (one per player):
 * - Exactly `planetsPerSector` = `planetCount / playerCount` planets are created.
 * - Planet index 0 in each sector is the player's home planet (`startingForces`, owned by `player-${s + 1}`).
 * - All other planets in the sector are neutral (`neutralForces`, `ownerId: null`).
 * - Positions in sector 0 are arranged into rings with planet density proportional to ring radius
 *   to achieve a homogenous spatial distribution across the disk.
 * - Symmetrically rotated by `(2 * Math.PI * sector) / playerCount` for subsequent sectors.
 */
export function generateLayout(config: GameConfig): PlanetLayoutResult {
  const { playerCount, planetCount, seed, distribution, startingForces, neutralForces, passiveProduction } = config;

  if (planetCount % playerCount !== 0) {
    throw new Error(`planetCount (${planetCount}) must be divisible by playerCount (${playerCount})`);
  }

  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;
  const sectorAngle = (2 * Math.PI) / playerCount;

  const protoPlanets: ProtoPlanetShape[] = [];

  if (planetsPerSector === 1) {
    // Only home planets: placed along a single outer ring
    protoPlanets.push({ r: 0.85, theta: sectorAngle * 0.5 });
  } else if (distribution === "ring") {
    protoPlanets.push(...ringSector(planetsPerSector, playerCount));
  } else {
    protoPlanets.push(...scatterSector(planetsPerSector, playerCount, rng));
  }

  const planets: Record<string, Planet> = {};
  const sectorPlanets: string[][] = [];

  for (let s = 0; s < playerCount; s++) {
    const sPlanets: string[] = [];
    const baseAngle = s * sectorAngle;
    const playerId = `player-${s + 1}`;

    for (let i = 0; i < planetsPerSector; i++) {
      const id = `p-${s}-${i}`;
      const proto = protoPlanets[i]!;
      const totalAngle = baseAngle + proto.theta;

      // Map from polar to Cartesian coords centered at (0.5, 0.5) with radius 0.45 max
      const x = Number((0.5 + Math.cos(totalAngle) * proto.r * 0.45).toFixed(6));
      const y = Number((0.5 + Math.sin(totalAngle) * proto.r * 0.45).toFixed(6));

      const isHome = i === 0;
      const planet: Planet = {
        id,
        name: isHome ? `Home ${s + 1}` : `Sector ${s + 1} - ${i}`,
        ownerId: isHome ? playerId : null,
        forces: isHome ? startingForces : neutralForces,
        productionRate: passiveProduction,
        sector: s,
        position: { x, y },
      };

      planets[id] = planet;
      sPlanets.push(id);
    }
    sectorPlanets.push(sPlanets);
  }

  return { planets, sectorPlanets };
}
