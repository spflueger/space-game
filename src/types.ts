export interface Planet {
  id: string;
  name: string;
  ownerId: string | null;
  forces: number;
  productionRate: number;
  /** Sector index (0..playerCount-1) for symmetric maps */
  sector?: number;
  /** Normalized coordinate for rendering (e.g. { x, y } in [0, 1] or similar) */
  position?: { x: number; y: number };
}

export interface Route {
  from: string;
  to: string;
  distance: number;
}

export interface Player {
  id: string;
  name: string;
  isAlive: boolean;
}

export interface Fleet {
  id: string;
  ownerId: string;
  from: string;
  to: string;
  forces: number;
  remainingDistance: number;
}

export type OrderType = "SEND_FORCES" | "GENERATE" | "SCAN";

export interface BaseOrder {
  type: OrderType;
  playerId: string;
  planetId: string;
}

export interface SendForcesOrder extends BaseOrder {
  type: "SEND_FORCES";
  toPlanetId: string;
  forces: number;
}

export interface GenerateOrder extends BaseOrder {
  type: "GENERATE";
}

export interface ScanOrder extends BaseOrder {
  type: "SCAN";
}

export type Order = SendForcesOrder | GenerateOrder | ScanOrder;

export interface TurnEvent {
  type: string;
  round: number;
  description: string;
  playerId?: string;
  planetId?: string;
  data?: Record<string, unknown>;
}

export interface PlanetIntel {
  /** Round when this intel was gathered */
  round: number;
  /** Observed forces count */
  forces: number;
  /** Observed ownerId (or null for neutral) */
  ownerId: string | null;
}

export interface ScanIntel {
  /** Round when this intel was gathered or refreshed */
  round: number;
  /** Map of planetId to observed forces */
  planetForces: Record<string, number>;
  /** Detailed per-planet intel including observation round and owner */
  planets?: Record<string, PlanetIntel>;
}

export interface GameState {
  round: number;
  /** Legacy turn field for backwards compatibility, mirrors round */
  turn?: number;
  planets: Record<string, Planet>;
  routes: Route[];
  players: Record<string, Player>;
  fleets: Fleet[];
  /** Intel visible to each player for the current round (keyed by playerId) */
  scanIntel: Record<string, ScanIntel>;
  winnerId?: string | null;
  isGameOver?: boolean;
}
