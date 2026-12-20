import type { GameConfig } from "../config.js";
import type { GameState, HillState, Planet, Player, PlayerCards, Route, SubSector } from "../types.js";
import { createRng } from "../utils/prng.js";
import { newPlayerCards } from "../engine/cards.js";
import { initialTradeRow, isTradeRow } from "../engine/tradeRow.js";
import { initialSectorBonus } from "../engine/sectorBonus.js";
import { initialDiscovered, spaceGeometry } from "../engine/deepSpace.js";
import { generateLayout } from "./layout.js";
import { clusterSectorSizes, sectorScore, sectorTier } from "./clusters.js";
import { addWarpRoutes, generateRoutes, isMapFair } from "./routes.js";

export { generateLayout } from "./layout.js";
export { addWarpRoutes, generateRoutes, isMapFair } from "./routes.js";

/**
 * Creates the initial GameState (round 1) for a game session given a valid GameConfig.
 *
 * Composes layout, normal routes, the Hill and the Warp routes, validates fairness, and populates
 * player records, empty fleets, and empty scan intel.
 *
 * Throws an Error if the generated map does not pass the fairness check.
 */
export function createInitialState(config: GameConfig): GameState {
  const { planets } = generateLayout(config);
  const routes = generateRoutes(planets, config);
  const hill = (config.victoryCondition ?? "elimination") === "hill" ? addHill(planets, routes, config) : undefined;
  // Dead ends of the finished normal route graph become Warp planets (after the Hill's routes)
  addWarpRoutes(planets, routes, config);

  if (!isMapFair({ planets, routes })) {
    throw new Error(`Generated map is unfair for seed ${config.seed}`);
  }

  const players: Record<string, Player> = {};
  for (let s = 0; s < config.playerCount; s++) {
    const id = `player-${s + 1}`;
    players[id] = {
      id,
      name: `Player ${s + 1}`,
      isAlive: true,
      // The layout puts each player's home at index 0 of their sector
      homePlanetId: `p-${s}-0`,
    };
  }

  // Command Deck (DDR-004 §3): shuffled starting deck, first hand and offers, own seeded stream
  let cards: Record<string, PlayerCards> | undefined;
  let tradeRow: GameState["tradeRow"];
  if ((config.cardMode ?? "off") === "commandDeck") {
    const rng = createRng(((config.playSeed ?? config.seed) ^ 0x5bd1e995) >>> 0);
    const size = config.baseHandSize ?? 5;
    // Trade row (DDR-010 §7): no personal market, one shared row with its own seeded stream
    const personalMarket = isTradeRow(config) ? {} : config.marketDeck;
    cards = {};
    for (const id of Object.keys(players).sort()) {
      cards[id] = newPlayerCards(rng, size, config.startingDeck, personalMarket, config.marketOffers);
    }
    tradeRow = initialTradeRow(config, config.playerCount, createRng((config.seed ^ 0x2c1b3c6d) >>> 0));
  }

  const subSectors = splitSubSectors(planets, config);
  if (config.distribution === "clusters") assignTiers(subSectors, planets, routes);
  nameAfterSubSectors(planets, subSectors);
  const sectorBonus = initialSectorBonus(subSectors, config);

  // Deep Space (DDR-012): fixed distances, and each player knows only their own planets
  const deep = config.deepSpace === true;
  return {
    ...(deep ? { space: spaceGeometry(planets, routes, config.hitRadius), discovered: initialDiscovered({ planets, players }) } : {}),
    round: 1,
    turn: 1,
    planets,
    routes,
    players,
    fleets: [],
    scanIntel: {},
    isGameOver: false,
    winnerId: null,
    ...(cards ? { cards } : {}),
    ...(tradeRow ? { tradeRow } : {}),
    ...(hill ? { hill: { ...hill, points: Object.fromEntries(Object.keys(players).map((id) => [id, 0])) } } : {}),
    subSectors,
    ...(sectorBonus ? { sectorBonus } : {}),
  };
}

/** Names of the sub-sectors (DDR-006), handed out in order. */
export const SUB_SECTOR_NAMES: readonly string[] = Object.freeze([
  "Orion Belt",
  "Vega Reach",
  "Lyra Drift",
  "Draco Span",
  "Cygnus Gate",
  "Altair Shoals",
  "Perseus Arm",
  "Rigel Expanse",
  "Sirius Verge",
  "Carina Deep",
  "Aquila Fringe",
  "Hydra Marches",
  "Auriga Rim",
  "Corvus Hollow",
  "Pavo Cluster",
  "Lupus Narrows",
]);

/** Group sizes for n planets: as few groups as possible of at most 5, as even as possible (3–5 for n ≥ 3). */
export function subSectorSizes(n: number): number[] {
  if (n <= 0) return [];
  const k = Math.ceil(n / 5);
  const base = Math.floor(n / k);
  const extra = n % k;
  return Array.from({ length: k }, (_, g) => base + (g < extra ? 1 : 0));
}

/**
 * Splits every player's sector into named sub-sectors of 3–5 planets (DDR-006). Planets are
 * grouped by their angle around the map centre, so a sub-sector is a wedge of neighbouring
 * planets. Every sector uses the same grouping of planet indices, so the split is rotationally
 * symmetric like the map. The Hill is its own "Core" sub-sector.
 */
function splitSubSectors(planets: Record<string, Planet>, config: GameConfig): SubSector[] {
  const perSector = config.planetCount / config.playerCount;
  const angle = (i: number) => {
    const p = planets[`p-0-${i}`]?.position ?? { x: 0.5, y: 0.5 };
    return Math.atan2(p.y - 0.5, p.x - 0.5);
  };
  // Sector 0 spans angles from 0 up to one sector; atan2 gives -π..π, so wrap negatives
  const wrapped = (i: number) => {
    const a = angle(i);
    return a < 0 ? a + 2 * Math.PI : a;
  };
  const order = Array.from({ length: perSector }, (_, i) => i).sort((a, b) => wrapped(a) - wrapped(b) || a - b);
  const groups: number[][] = config.distribution === "clusters" ? growClusterSectors(planets, config) : [];
  let at = 0;
  for (const size of groups.length > 0 ? [] : subSectorSizes(perSector)) {
    groups.push(order.slice(at, at + size));
    at += size;
  }
  const result: SubSector[] = [];
  let nameIndex = 0;
  for (let s = 0; s < config.playerCount; s++) {
    groups.forEach((g, gi) => {
      const name = SUB_SECTOR_NAMES[nameIndex % SUB_SECTOR_NAMES.length]!;
      const round = Math.floor(nameIndex / SUB_SECTOR_NAMES.length);
      nameIndex++;
      result.push({
        id: `ss-${s}-${gi}`,
        name: round > 0 ? `${name} ${round + 1}` : name,
        planetIds: g.map((i) => `p-${s}-${i}`).filter((id) => planets[id]),
      });
    });
  }
  if (planets[HILL_PLANET_ID]) result.push({ id: "core", name: "Core", planetIds: [HILL_PLANET_ID] });
  return result;
}

/**
 * Sectors of a `clusters` map (DDR-014 §3.1): seeded sizes of 2–6 planets, grown by distance in
 * sector 0 and independent of the galaxies. Each group starts at the free planet first in angle
 * (from the sector's start) and takes the free planet nearest its centre until it is full.
 * Returns planet indexes per group; every sector uses the same grouping.
 */
function growClusterSectors(planets: Record<string, Planet>, config: GameConfig): number[][] {
  const perSector = config.planetCount / config.playerCount;
  const rng = createRng((config.seed ^ 0x51ed270b) >>> 0);
  const pos = (i: number) => planets[`p-0-${i}`]?.position ?? { x: 0.5, y: 0.5 };
  const step = (2 * Math.PI) / config.playerCount;
  // Angle from the middle of sector 0, in (-π, π], so planets a little past its start sort first
  const angle = (i: number) => {
    const a = Math.atan2(pos(i).y - 0.5, pos(i).x - 0.5) - step / 2;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const free = new Set(Array.from({ length: perSector }, (_, i) => i));
  const groups: number[][] = [];
  for (const size of clusterSectorSizes(perSector, rng)) {
    const start = [...free].sort((a, b) => angle(a) - angle(b) || a - b)[0]!;
    const group = [start];
    free.delete(start);
    while (group.length < size && free.size > 0) {
      const cx = group.reduce((t, i) => t + pos(i).x, 0) / group.length;
      const cy = group.reduce((t, i) => t + pos(i).y, 0) / group.length;
      const next = [...free].sort((a, b) => Math.hypot(pos(a).x - cx, pos(a).y - cy) - Math.hypot(pos(b).x - cx, pos(b).y - cy) || a - b)[0]!;
      group.push(next);
      free.delete(next);
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Bonus tier of every sector of a `clusters` map (DDR-014 §3.2): planets × galaxies it spans ×
 * attack points (its planets with a route, Warp routes and the Hill's included, to a planet
 * outside it). The Core has no tier. Mutates `subSectors`.
 */
function assignTiers(subSectors: SubSector[], planets: Record<string, Planet>, routes: Route[]): void {
  for (const ss of subSectors) {
    if (ss.id === "core") continue;
    const members = new Set(ss.planetIds);
    const galaxies = new Set(ss.planetIds.map((id) => planets[id]?.galaxy)).size;
    const attackPoints = new Set(routes.filter((r) => members.has(r.from) && !members.has(r.to)).map((r) => r.from)).size;
    ss.tier = sectorTier(sectorScore(members.size, galaxies, attackPoints));
  }
}

/** Letter of the i-th sub-sector: A..Z, then AA, AB, … */
export function subSectorLetter(i: number): string {
  const letter = String.fromCharCode(65 + (i % 26));
  return i < 26 ? letter : subSectorLetter(Math.floor(i / 26) - 1) + letter;
}

/**
 * Gives every sub-sector but the Core a letter (A, B, C, …) and names its planets after the letter
 * and their place in it ("A1", "A2", …), so the map shows short names on the sub-sector's tint
 * (DDR-006 §5). The Core's planet keeps "The Hill". Mutates `planets` and `subSectors`.
 */
function nameAfterSubSectors(planets: Record<string, Planet>, subSectors: SubSector[]): void {
  subSectors
    .filter((ss) => ss.id !== "core")
    .forEach((ss, si) => {
      ss.letter = subSectorLetter(si);
      ss.planetIds.forEach((id, i) => {
        const planet = planets[id];
        if (planet) planet.name = `${ss.letter}${i + 1}`;
      });
    });
}

/** Id of the King of the Hill planet (DDR-005 §2). */
export const HILL_PLANET_ID = "hill";

/**
 * Places the Hill in the centre of the map (DDR-005 §2), linked both ways to the same planet of
 * every sector: the one closest to the centre (never a home). The sectors are rotations of each
 * other, so the map stays fair. Mutates `planets` and `routes`.
 */
function addHill(planets: Record<string, Planet>, routes: Route[], config: GameConfig): Omit<HillState, "points"> {
  const dist = (p: Planet) => Math.hypot((p.position?.x ?? 0.5) - 0.5, (p.position?.y ?? 0.5) - 0.5);
  const sector0 = Object.values(planets).filter((p) => p.sector === 0 && p.ownerId === null);
  const distance = config.routeDistance ?? 1;
  if (sector0.length > 0) {
    const nearest = sector0.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const index = nearest.id.split("-")[2];
    for (let s = 0; s < config.playerCount; s++) {
      const id = `p-${s}-${index}`;
      if (!planets[id]) continue;
      routes.push({ from: HILL_PLANET_ID, to: id, distance }, { from: id, to: HILL_PLANET_ID, distance });
    }
  } else {
    // Only home planets: link the Hill to every home
    for (const p of Object.values(planets)) {
      routes.push({ from: HILL_PLANET_ID, to: p.id, distance }, { from: p.id, to: HILL_PLANET_ID, distance });
    }
  }
  planets[HILL_PLANET_ID] = {
    id: HILL_PLANET_ID,
    name: "The Hill",
    ownerId: null,
    forces: config.hillStartForces ?? 10,
    productionRate: config.passiveProduction,
    position: { x: 0.5, y: 0.5 },
  };
  return { planetId: HILL_PLANET_ID };
}

export const generateMap = createInitialState;
