import type { GameConfig } from "../config.js";
import type { Beacon, GameState, Planet, Route } from "../types.js";
import { capitalOf } from "./capital.js";

/**
 * Capital-centred passive production (DDR-009 §5, §7). In the Command Deck mode a planet gets its
 * passive production only inside its owner's production network: the planets within
 * `capitalProductionRadius` route steps of the owner's capital (the capital included, only while
 * the owner holds it). An active Production Beacon adds planets for a while:
 * - Capital Boost: the capital's network reaches `beaconCapitalRadius` steps;
 * - Forward Outpost: a network of `beaconOutpostRadius` steps around another own planet.
 * A Beacon adds at most `beaconMaxExtraPlanets` planets per round, the nearest to its centre first,
 * then by planet id, so the choice is deterministic. A planet is in a network at most once, so
 * overlapping networks never produce twice. Enemy and neutral planets are never in a network.
 * The capital is the active one (`capitalOf`: a relocation moves the network when it takes effect).
 * Networks follow normal routes only: a Warp route is no production connection.
 * Pure.
 */

export type NetworkConfig = Partial<
  Pick<
    GameConfig,
    "capitalProductionRadius" | "beaconCapitalRadius" | "beaconOutpostRadius" | "beaconMaxExtraPlanets"
  >
>;

/** Route steps from `start` to every planet within `radius` (BFS over the routes, both directions). */
export function hopsWithin(routes: readonly Route[], start: string, radius: number): Map<string, number> {
  const next: Record<string, string[]> = {};
  for (const r of routes) {
    (next[r.from] ??= []).push(r.to);
    (next[r.to] ??= []).push(r.from);
  }
  const hops = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const d = hops.get(id)!;
    if (d >= radius) continue;
    for (const n of [...(next[id] ?? [])].sort()) {
      if (!hops.has(n)) {
        hops.set(n, d + 1);
        queue.push(n);
      }
    }
  }
  return hops;
}

/** One player's production network: base planets and the Beacon's extra planets. */
export interface PlayerNetwork {
  playerId: string;
  /** Own planets in the capital's normal network */
  base: string[];
  /** Own planets the Beacon adds this round (at most beaconMaxExtraPlanets) */
  beacon: string[];
}

/** The production network of one player on `planets` (owners as they are now). */
export function playerNetwork(
  planets: Readonly<Record<string, Pick<Planet, "id" | "ownerId">>>,
  routes: readonly Route[],
  playerId: string,
  capitalId: string | undefined,
  beacon: Beacon | undefined,
  config: NetworkConfig
): PlayerNetwork {
  const own = (id: string) => planets[id]?.ownerId === playerId;
  routes = routes.filter((r) => !r.warp);
  const holdsCapital = !!capitalId && own(capitalId);
  const radius = config.capitalProductionRadius ?? 1;
  const base = new Set<string>();
  if (holdsCapital) {
    for (const id of hopsWithin(routes, capitalId!, radius).keys()) if (own(id)) base.add(id);
  }
  const extra: string[] = [];
  if (beacon) {
    let centre: string | null = null;
    let reach = 0;
    if (beacon.mode === "capital" && holdsCapital && beacon.planetId === capitalId) {
      centre = capitalId!;
      reach = config.beaconCapitalRadius ?? 2;
    } else if (beacon.mode === "outpost" && own(beacon.planetId)) {
      centre = beacon.planetId;
      reach = config.beaconOutpostRadius ?? 1;
    }
    if (centre) {
      const hops = hopsWithin(routes, centre, reach);
      const candidates = [...hops.entries()]
        .filter(([id]) => own(id) && !base.has(id))
        .sort(([a, da], [b, db]) => da - db || (a < b ? -1 : a > b ? 1 : 0))
        .map(([id]) => id);
      extra.push(...candidates.slice(0, Math.max(0, config.beaconMaxExtraPlanets ?? 3)));
    }
  }
  return { playerId, base: [...base].sort(), beacon: extra };
}

/**
 * Every planet that gets passive production this round, or null when the network rule is off
 * (`capitalProductionRadius` -1: every owned planet produces, the rule outside the Command Deck).
 */
export function passiveProducers(
  state: Pick<GameState, "players" | "routes"> & { planets: Readonly<Record<string, Pick<Planet, "id" | "ownerId">>> },
  beacons: Readonly<Record<string, Beacon>> | undefined,
  config: NetworkConfig
): Set<string> | null {
  if ((config.capitalProductionRadius ?? 1) < 0) return null;
  const result = new Set<string>();
  for (const pId of Object.keys(state.players).sort()) {
    const net = playerNetwork(state.planets, state.routes, pId, capitalOf(state.players[pId]), beacons?.[pId], config);
    for (const id of [...net.base, ...net.beacon]) result.add(id);
  }
  return result;
}
