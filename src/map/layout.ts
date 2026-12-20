import type { CapitalPlacement, GameConfig } from "../config.js";
import type { Planet } from "../types.js";
import { createRng } from "../utils/prng.js";
import { DEFAULT_GALAXY_GAP, clusterSector } from "./clusters.js";

export interface PlanetLayoutResult {
  planets: Record<string, Planet>;
  /** Ordered list of planet IDs per sector: sectorPlanets[sectorIndex][indexInSector] */
  sectorPlanets: string[][];
}

/** Normalised universe: the disk has radius 1 and is mapped onto the unit square later. */
const HOME_RADIUS = 0.85;
/**
 * Distance of the starting capitals from the centre per placement (the disk has radius 1).
 * Random Symmetric draws one radius between the near-centre and the outer-edge value for all
 * players. Near Center stays far enough out that the capitals of 4 players are well apart.
 */
export const CAPITAL_RADIUS: Readonly<Record<Exclude<CapitalPlacement, "randomSymmetric">, number>> = Object.freeze({
  outerEdge: HOME_RADIUS,
  innerRing: 0.6,
  nearCenter: 0.38,
});

/**
 * Polar position of the sector-0 capital for a placement. Every placement keeps the capital in its
 * own sector and rotates it to every other sector, so all players start alike. Random Symmetric
 * draws the radius and an angle offset (at most a quarter sector from the middle) from the seed.
 */
export function capitalShape(
  placement: CapitalPlacement,
  playerCount: number,
  rng: ReturnType<typeof createRng>
): { r: number; theta: number } {
  const sectorAngle = (2 * Math.PI) / playerCount;
  if (placement === "randomSymmetric") {
    const r = CAPITAL_RADIUS.nearCenter + rng.next() * (CAPITAL_RADIUS.outerEdge - CAPITAL_RADIUS.nearCenter);
    const theta = sectorAngle * (0.5 + (rng.next() - 0.5) * 0.5);
    return { r, theta };
  }
  return { r: CAPITAL_RADIUS[placement] ?? CAPITAL_RADIUS.innerRing, theta: sectorAngle * 0.5 };
}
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
 * The home planet is fixed where the capital placement puts it. Every further planet
 * is the best of several random candidates, where "best" means furthest from every already placed
 * planet **including all rotated copies in the other sectors** and from the rim of the universe.
 * That keeps the whole disk (not just one sector) evenly filled, and keeps the result symmetric
 * because the other sectors are exact rotations of this one.
 */
function scatterSector(
  planetsPerSector: number,
  playerCount: number,
  rng: ReturnType<typeof createRng>,
  home: ProtoPlanetShape
): ProtoPlanetShape[] {
  const sectorAngle = (2 * Math.PI) / playerCount;
  const placed: { x: number; y: number }[] = [];

  const addWithRotations = (r: number, theta: number): void => {
    for (let k = 0; k < playerCount; k++) {
      const a = theta + k * sectorAngle;
      placed.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
  };

  const shapes: ProtoPlanetShape[] = [home];
  addWithRotations(home.r, home.theta);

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
 * Ring layout with a capital placement: on the ring whose radius is closest to the wanted one, the
 * planet closest to the wanted angle becomes the capital (index 0), so the rings stay regular.
 * Ties go to the lower index.
 */
function withRingCapital(shapes: ProtoPlanetShape[], home: ProtoPlanetShape): ProtoPlanetShape[] {
  const ringGap = Math.min(...shapes.map((p) => Math.abs(p.r - home.r)));
  const angleGap = (a: number, b: number) => {
    const d = Math.abs(a - b) % (2 * Math.PI);
    return Math.min(d, 2 * Math.PI - d);
  };
  let best = -1;
  shapes.forEach((p, i) => {
    if (Math.abs(p.r - home.r) > ringGap + 1e-9) return;
    if (best < 0 || angleGap(p.theta, home.theta) < angleGap(shapes[best]!.theta, home.theta) - 1e-9) best = i;
  });
  const result = [...shapes];
  [result[0], result[best]] = [result[best]!, result[0]!];
  return result;
}

/**
 * Generate a rotationally symmetric set of planets partitioned equally among players.
 *
 * The universe forms a circular galactic disk where planets are distributed homogeneously
 * across concentric rings from the core to the perimeter.
 *
 * For each sector (one per player):
 * - Exactly `planetsPerSector` = `planetCount / playerCount` planets are created.
 * - Planet index 0 in each sector is the player's home planet (`startingForces`, owned by `player-${s + 1}`),
 *   placed by `capitalPlacement` (outer edge, inner ring, near the centre or random but symmetric).
 * - All other planets in the sector are neutral (`neutralForces`, `ownerId: null`).
 * - Positions in sector 0 are arranged into rings with planet density proportional to ring radius
 *   to achieve a homogenous spatial distribution across the disk.
 * - Symmetrically rotated by `(2 * Math.PI * sector) / playerCount` for subsequent sectors.
 */
/**
 * Calculates neutral forces for each planet in sector 0, based on configuration.
 * Because all sectors are exact rotations of sector 0, assigning forces per sector-0 index
 * guarantees identical force values across corresponding planets in each sector (perfect rotational symmetry).
 */
function calculateSectorNeutralForces(
  protoPlanets: ProtoPlanetShape[],
  config: GameConfig,
  rng: ReturnType<typeof createRng>
): number[] {
  const {
    neutralForces,
    neutralDistribution = "uniform",
    neutralForcesMin = 3,
    neutralForcesMax = 7,
    neutralDistanceFocus = "center",
    neutralJitter = 1,
  } = config;

  const count = protoPlanets.length;
  const forces: number[] = new Array(count).fill(neutralForces);

  // Index 0 is always the home planet, so neutral planets start at index 1.
  if (count <= 1) {
    return forces;
  }

  if (neutralDistribution === "uniform") {
    for (let i = 1; i < count; i++) {
      forces[i] = neutralForces;
    }
    return forces;
  }

  if (neutralDistribution === "random") {
    for (let i = 1; i < count; i++) {
      forces[i] = rng.int(neutralForcesMin, neutralForcesMax);
    }
    return forces;
  }

  if (neutralDistribution === "distance") {
    const homeProto = protoPlanets[0]!;
    const homeX = Math.cos(homeProto.theta) * homeProto.r;
    const homeY = Math.sin(homeProto.theta) * homeProto.r;

    // Distances of neutral planets
    const neutralDists: number[] = [];
    for (let i = 1; i < count; i++) {
      const p = protoPlanets[i]!;
      if (neutralDistanceFocus === "center") {
        // Closer to center = stronger garrison. r is distance from center (0 to 1).
        neutralDists.push(p.r);
      } else {
        // Further from home = stronger garrison.
        const px = Math.cos(p.theta) * p.r;
        const py = Math.sin(p.theta) * p.r;
        neutralDists.push(Math.hypot(px - homeX, py - homeY));
      }
    }

    const minDist = Math.min(...neutralDists);
    const maxDist = Math.max(...neutralDists);
    const distRange = maxDist - minDist;

    for (let i = 1; i < count; i++) {
      const rawDist = neutralDists[i - 1]!;
      // fraction in [0, 1] representing strength: 0 = minimum garrison, 1 = maximum garrison
      let fraction = 0.5;
      if (distRange > 1e-6) {
        if (neutralDistanceFocus === "center") {
          // Closer to center (lower r) => higher garrison
          fraction = (maxDist - rawDist) / distRange;
        } else {
          // Further from home (higher dist) => higher garrison
          fraction = (rawDist - minDist) / distRange;
        }
      }

      const baseVal = neutralForcesMin + fraction * (neutralForcesMax - neutralForcesMin);
      let jitter = 0;
      if (neutralJitter > 0) {
        jitter = rng.int(-neutralJitter, neutralJitter);
      }
      const finalVal = Math.round(baseVal + jitter);
      // Clamp between min and max
      forces[i] = Math.max(neutralForcesMin, Math.min(neutralForcesMax, finalVal));
    }

    return forces;
  }

  return forces;
}

export function generateLayout(config: GameConfig): PlanetLayoutResult {
  const { playerCount, planetCount, seed, distribution, startingForces, passiveProduction } = config;

  if (planetCount % playerCount !== 0) {
    throw new Error(`planetCount (${planetCount}) must be divisible by playerCount (${playerCount})`);
  }

  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;
  const sectorAngle = (2 * Math.PI) / playerCount;

  const protoPlanets: ProtoPlanetShape[] = [];
  /** Galaxy of each sector-0 planet (`clusters` only, DDR-014) */
  let galaxyOf: number[] | undefined;
  let galaxiesPerSector = 0;

  const placement = config.capitalPlacement ?? "innerRing";
  const home = capitalShape(placement, playerCount, rng);
  if (planetsPerSector === 1) {
    // Only home planets
    protoPlanets.push(home);
  } else if (distribution === "clusters") {
    const hill = (config.victoryCondition ?? "elimination") === "hill";
    const cl = clusterSector(planetsPerSector, playerCount, config.galaxyGap ?? DEFAULT_GALAXY_GAP, hill, rng);
    // Scale the spacings into the unit disk, then make the planet nearest the capital spot the home
    const scale = MAX_PLANET_RADIUS / Math.max(...cl.planets.map((p) => p.r));
    const shapes = cl.planets.map((p) => ({ r: p.r * scale, theta: p.theta }));
    const gap = (a: ProtoPlanetShape) => Math.hypot(a.r * Math.cos(a.theta) - home.r * Math.cos(home.theta), a.r * Math.sin(a.theta) - home.r * Math.sin(home.theta));
    let homeIndex = 0;
    shapes.forEach((sh, i) => {
      if (gap(sh) < gap(shapes[homeIndex]!)) homeIndex = i;
    });
    const order = [homeIndex, ...shapes.map((_, i) => i).filter((i) => i !== homeIndex)];
    protoPlanets.push(...order.map((i) => shapes[i]!));
    galaxyOf = order.map((i) => cl.planets[i]!.galaxy);
    galaxiesPerSector = cl.galaxiesPerSector;
  } else if (distribution === "ring") {
    protoPlanets.push(...withRingCapital(ringSector(planetsPerSector, playerCount), home));
  } else {
    protoPlanets.push(...scatterSector(planetsPerSector, playerCount, rng, home));
  }

  const sectorForces = calculateSectorNeutralForces(protoPlanets, config, rng);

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
        forces: isHome ? startingForces : sectorForces[i]!,
        productionRate: passiveProduction,
        sector: s,
        position: { x, y },
        ...(galaxyOf ? { galaxy: s * galaxiesPerSector + galaxyOf[i]! } : {}),
      };

      planets[id] = planet;
      sPlanets.push(id);
    }
    sectorPlanets.push(sPlanets);
  }

  return { planets, sectorPlanets };
}
