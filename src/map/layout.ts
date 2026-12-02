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
 * For each sector (one per player):
 * - Exactly `planetsPerSector` = `planetCount / playerCount` planets are created.
 * - Planet index 0 in each sector is the player's home planet (`startingForces`, owned by `player-${s + 1}`).
 * - All other planets in the sector are neutral (`neutralForces`, `ownerId: null`).
 * - Positions in sector 0 are determined based on the distribution ('scatter' or 'ring'),
 *   and rotated by `(2 * Math.PI * sector) / playerCount` for subsequent sectors.
 */
export function generateLayout(config: GameConfig): PlanetLayoutResult {
  const { playerCount, planetCount, seed, distribution, startingForces, neutralForces, passiveProduction } = config;

  if (planetCount % playerCount !== 0) {
    throw new Error(`planetCount (${planetCount}) must be divisible by playerCount (${playerCount})`);
  }

  const rng = createRng(seed);
  const planetsPerSector = planetCount / playerCount;

  // Generate prototype positions and properties for sector 0 in polar coordinates (r in [0.2, 0.95], theta in [0, 2pi / playerCount))
  const sectorAngle = (2 * Math.PI) / playerCount;

  interface ProtoPlanet {
    r: number;
    theta: number; // relative to sector start [0, sectorAngle)
  }

  const protoPlanets: ProtoPlanet[] = [];

  // Home planet is placed at index 0, typically towards the outer edge of the sector
  if (distribution === "ring") {
    // Rings of planets at discrete radii
    const ringRadii = [0.85, 0.6, 0.35];
    for (let i = 0; i < planetsPerSector; i++) {
      if (i === 0) {
        // Home planet on outer ring, centered in sector
        protoPlanets.push({ r: 0.85, theta: sectorAngle * 0.5 });
      } else {
        const ringIdx = i % ringRadii.length;
        const radius = ringRadii[ringIdx]!;
        // Distribute within the angular range of the sector with some margin
        const step = sectorAngle / (Math.ceil(planetsPerSector / ringRadii.length) + 1);
        const ringPos = Math.floor(i / ringRadii.length) + 1;
        const theta = Math.min(sectorAngle * 0.9, Math.max(sectorAngle * 0.1, step * ringPos));
        protoPlanets.push({ r: radius, theta });
      }
    }
  } else {
    // 'scatter' distribution
    // Home planet at index 0
    protoPlanets.push({ r: 0.85, theta: sectorAngle * 0.5 });

    for (let i = 1; i < planetsPerSector; i++) {
      // Keep away from the extreme outer edge and center
      const r = 0.25 + rng.next() * 0.6; // [0.25, 0.85]
      // Margins within the sector to prevent overlapping at the boundary
      const margin = sectorAngle * 0.1;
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
