import type { GameConfig } from "../config.js";
import type { Planet } from "../types.js";
import { createRng } from "../utils/prng.js";

export interface PlanetLayoutResult {
  planets: Record<string, Planet>;
  /** Ordered list of planet IDs per sector: sectorPlanets[sectorIndex][indexInSector] */
  sectorPlanets: string[][];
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

  interface ProtoPlanet {
    r: number;
    theta: number; // relative to sector start [0, sectorAngle)
  }

  const protoPlanets: ProtoPlanet[] = [];

  if (planetsPerSector === 1) {
    // Only home planets: placed along a single outer ring
    protoPlanets.push({ r: 0.85, theta: sectorAngle * 0.5 });
  } else if (distribution === "ring") {
    // Structured concentric rings with density proportional to radius
    // Determine number of concentric rings: 2 rings if <= 4 planets, 3 rings if <= 8, 4 rings for larger
    const numRings = planetsPerSector <= 3 ? 2 : planetsPerSector <= 7 ? 3 : 4;
    // Normalized radii for rings from outer to inner
    const ringRadii: number[] = [];
    for (let r = 0; r < numRings; r++) {
      // e.g. for numRings=3: 0.85, 0.58, 0.30
      ringRadii.push(0.85 - (r * 0.6) / Math.max(1, numRings - 1));
    }

    // Weight allocation: outer rings have higher perimeter and receive more planets
    const weights = ringRadii.map((r) => r);
    const sumWeights = weights.reduce((acc, w) => acc + w, 0);

    // Allocate planetsPerSector across rings
    const counts = ringRadii.map((w) => Math.max(1, Math.round((w / sumWeights) * planetsPerSector)));
    let allocated = counts.reduce((acc, c) => acc + c, 0);

    // Adjust counts to match exactly planetsPerSector
    while (allocated < planetsPerSector) {
      counts[0] = (counts[0] ?? 0) + 1; // give extra to outer ring
      allocated++;
    }
    while (allocated > planetsPerSector) {
      // reduce from inner ring if possible
      let reduced = false;
      for (let i = counts.length - 1; i >= 0; i--) {
        if ((counts[i] ?? 0) > 1) {
          counts[i] = (counts[i] ?? 0) - 1;
          allocated--;
          reduced = true;
          break;
        }
      }
      if (!reduced) break;
    }

    // Home planet is index 0: placed on outermost ring centered in the sector
    protoPlanets.push({ r: ringRadii[0]!, theta: sectorAngle * 0.5 });

    let currentProtoIdx = 1;
    for (let ringIdx = 0; ringIdx < numRings; ringIdx++) {
      const radius = ringRadii[ringIdx]!;
      const countForThisRing = counts[ringIdx]!;
      const countToPlace = ringIdx === 0 ? countForThisRing - 1 : countForThisRing;

      if (countToPlace <= 0) continue;

      const angularStep = sectorAngle / (countToPlace + 1);
      for (let pos = 1; pos <= countToPlace; pos++) {
        if (currentProtoIdx >= planetsPerSector) break;
        // Shift alternate rings slightly for hexagonal staggered packing
        const stagger = ringIdx % 2 === 1 ? angularStep * 0.5 : 0;
        let theta = angularStep * pos + stagger;
        if (theta >= sectorAngle) theta -= angularStep * 0.5;
        protoPlanets.push({ r: radius, theta });
        currentProtoIdx++;
      }
    }

    // Fill any remainder
    while (protoPlanets.length < planetsPerSector) {
      const randR = 0.35 + rng.next() * 0.45;
      const randTheta = sectorAngle * 0.15 + rng.next() * sectorAngle * 0.7;
      protoPlanets.push({ r: randR, theta: randTheta });
    }
  } else {
    // 'scatter' distribution: homogeneous radial sampling (r = sqrt(uniform) gives uniform area density)
    // Home planet at index 0 on outer perimeter
    protoPlanets.push({ r: 0.85, theta: sectorAngle * 0.5 });

    for (let i = 1; i < planetsPerSector; i++) {
      // Area-uniform radius sampling between r_min=0.25 and r_max=0.88
      const u = rng.next();
      const r = Math.sqrt(0.25 * 0.25 + u * (0.85 * 0.85 - 0.25 * 0.25));
      const margin = sectorAngle * 0.08;
      const theta = margin + rng.next() * (sectorAngle - 2 * margin);
      protoPlanets.push({ r, theta });
    }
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
      const x = Number((0.5 + Math.cos(totalAngle) * proto.r * 0.45).toFixed(4));
      const y = Number((0.5 + Math.sin(totalAngle) * proto.r * 0.45).toFixed(4));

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
