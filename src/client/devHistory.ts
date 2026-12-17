import type { GameConfig } from "../config.js";
import { allCardsView, equipmentViews, getPlayerView, type PlayerView } from "../engine/view.js";
import type { GameState, Order, RoundRecord, TurnEvent } from "../types.js";
import { buildOrderMarkers, type OrderMarkers, type PlanetPoint } from "./feedback.js";

/**
 * DEV mode game history (SPEC §3.7): pure helpers for the move list, the board of a past round
 * and its orders. Hidden data only ever reaches the client through the gated history endpoint,
 * which the client calls only while the DEV view is on.
 */

/** The game record as the history endpoint returns it (also the downloaded file). */
export interface GameRecord {
  format: string;
  gameId: string;
  exportedAt: string;
  config: GameConfig;
  seats: Record<string, { id: string; name: string; isBot: boolean }>;
  roundInfo: { round: number };
  rounds: RoundRecord[];
  currentState: GameState;
}

/** Server requests for the current view mode. The history is never requested in the USER view. */
export function devRequestUrls(
  gameId: string,
  devView: boolean
): { stateUrl: string; historyUrl: string | null; downloadUrl: string | null } {
  const base = `/api/games/${gameId}`;
  return {
    stateUrl: devView ? `${base}/state?revealAll=true` : `${base}/state`,
    historyUrl: devView ? `${base}/history` : null,
    downloadUrl: devView ? `${base}/history?download=1` : null,
  };
}

/**
 * A god-mode view of a full game state: true owners and forces on every planet and every fleet
 * in transit. `viewerId` keeps the action budget and colours of the viewing player.
 */
export function godView(state: GameState, viewerId: string, config?: Partial<GameConfig>): PlayerView {
  const view = getPlayerView(state, viewerId, config);
  for (const [id, planet] of Object.entries(state.planets)) {
    const p = view.planets[id];
    if (p) {
      p.ownerId = planet.ownerId;
      p.forces = planet.forces;
      const siege = state.sieges?.[id];
      if (siege) {
        p.contested = true;
        p.landed = { ...siege.landed };
      }
    }
  }
  // Equipment on every planet (DDR-007 §5)
  for (const eq of equipmentViews(state)) {
    if (view.planets[eq.planetId]) view.planets[eq.planetId]!.equipment = eq;
  }
  view.fleets = state.fleets.map((f) => ({ ...f }));
  // Every player's cards (DDR-004 §7): the history already holds the full state
  const allCards = allCardsView(state, config);
  if (allCards) view.allCards = allCards;
  return view;
}

export interface MoveListItem {
  icon: string;
  text: string;
}

export interface MoveListRow {
  round: number;
  items: MoveListItem[];
}

const KEY_EVENT_ICONS: Record<string, string> = {
  PLANET_CONQUERED: "⚔",
  PLAYER_ELIMINATED: "💀",
  PLAYER_SURRENDERED: "🏳",
  GAME_OVER: "🏁",
  PLANET_NEUTRALIZED: "⚪",
  RETREAT: "↩",
  SPACE_SKIRMISH: "💥",
};

function keyEventText(
  event: TurnEvent,
  name: (id: string | null | undefined) => string,
  planetName: (id: string | undefined) => string
): string {
  if (event.type === "PLANET_CONQUERED") {
    const previous = (event.data?.previousOwnerId as string | null | undefined) ?? null;
    return `${name(event.playerId)} took ${planetName(event.planetId)} from ${name(previous)}`;
  }
  return event.description;
}

/**
 * One row per resolved round, like a chess move list: the round's key events (conquests,
 * planets turned neutral, retreats, space skirmishes, eliminations, game over). Rounds without key events get an empty item list.
 */
export function buildMoveList(
  rounds: readonly RoundRecord[],
  players: Record<string, { name: string }>
): MoveListRow[] {
  const name = (id: string | null | undefined) => (id ? (players[id]?.name ?? id) : "Neutral");
  return rounds.map((r) => {
    const planetName = (id: string | undefined) => (id ? (r.stateBefore.planets[id]?.name ?? id) : "a planet");
    return {
      round: r.round,
      items: r.events
        .filter((e) => KEY_EVENT_ICONS[e.type])
        .map((e) => ({ icon: KEY_EVENT_ICONS[e.type]!, text: keyEventText(e, name, planetName) })),
    };
  });
}

export type HistoryStep = "first" | "prev" | "next" | "live";

/**
 * History navigation. `selected` is an index into the rounds, or null for the live game.
 * ◀ from live goes to the last resolved round, ▶ from the last round goes back to live.
 */
export function stepHistory(selected: number | null, roundCount: number, step: HistoryStep): number | null {
  if (roundCount === 0 || step === "live") return null;
  if (step === "first") return 0;
  if (step === "prev") {
    if (selected === null) return roundCount - 1;
    return Math.max(0, selected - 1);
  }
  if (selected === null) return null;
  return selected + 1 >= roundCount ? null : selected + 1;
}

/**
 * Every player's orders of a past round, plus the fleets in transit at its start, as map markers.
 * Each player's sends are classified from their own point of view (reinforce own planet, else
 * attack). Markers are read-only: the caller renders them without edit buttons.
 */
export function historyOrderMarkers(
  record: RoundRecord,
  view: PlayerView,
  points: Record<string, PlanetPoint>,
  generateBonus: number
): OrderMarkers {
  const ordersByPlayer = new Map<string, Order[]>();
  for (const [playerId, orders] of Object.entries(record.orders)) {
    ordersByPlayer.set(playerId, [...(orders ?? [])]);
  }
  for (const fleet of record.stateBefore.fleets) {
    const list = ordersByPlayer.get(fleet.ownerId) ?? [];
    list.push({
      type: "SEND_FORCES",
      playerId: fleet.ownerId,
      planetId: fleet.from,
      toPlanetId: fleet.to,
      forces: fleet.forces,
    });
    ordersByPlayer.set(fleet.ownerId, list);
  }

  const result: OrderMarkers = { arrows: [], badges: [] };
  for (const playerId of [...ordersByPlayer.keys()].sort()) {
    const own = (ordersByPlayer.get(playerId) ?? []).filter((o) => o.playerId === playerId);
    const markers = buildOrderMarkers(own, { ...view, playerId }, points, generateBonus);
    for (const a of markers.arrows) {
      result.arrows.push({ ...a, key: `${playerId}:${a.key}`, canIncrease: false, canDecrease: false });
    }
    for (const b of markers.badges) result.badges.push({ ...b, key: `${playerId}:${b.key}` });
  }
  return result;
}

/**
 * What a past round shows on the map (T96): `start` = the board at the round's start with every
 * player's orders, `playing` = the same board without the order markers while the replay
 * animates them, `end` = the board after the round, without orders.
 */
export type HistoryPhase = "start" | "playing" | "end";

/** How long the orders stay visible on the start board before the replay begins (ms). */
export const HISTORY_ORDERS_PREVIEW_MS = 1500;

/**
 * The full state at the end of round `index`: the next round's start, or for the last recorded
 * round the record's current state (the live game the record was fetched with). Null if unknown.
 */
export function roundEndState(record: Pick<GameRecord, "rounds" | "currentState">, index: number): GameState | null {
  if (index < 0 || index >= record.rounds.length) return null;
  const next = record.rounds[index + 1];
  if (next) return next.stateBefore;
  return record.currentState ?? null;
}

/** The board and markers for a history phase. Falls back to the start when the end is unknown. */
export function historyBoard(
  record: Pick<GameRecord, "rounds" | "currentState">,
  index: number,
  phase: HistoryPhase
): { state: GameState; showOrders: boolean; shows: "start" | "end" } | null {
  const round = record.rounds[index];
  if (!round) return null;
  if (phase === "end") {
    const end = roundEndState(record, index);
    if (end) return { state: end, showOrders: false, shows: "end" };
  }
  return { state: round.stateBefore, showOrders: phase === "start", shows: "start" };
}
