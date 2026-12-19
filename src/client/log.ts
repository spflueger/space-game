import type { TurnEvent } from "../types.js";
import { PLAYER_COLORS } from "./render.js";

/** Pure view-model and HTML for the battle log (SPEC §3.6). No DOM access. */

export interface LogEntry {
  type: string;
  icon: string;
  text: string;
  color: string;
}

export interface LogGroup {
  /** Stable key, used to remember the open/closed state across re-renders */
  key: string;
  label: string;
  color: string;
  entries: LogEntry[];
}

export interface LogRound {
  round: number;
  key: string;
  /** True in dev mode: one group per acting player. False: one flat list. */
  grouped: boolean;
  entryCount: number;
  groups: LogGroup[];
}

export interface BuildEventLogOptions {
  players: Record<string, { name: string }>;
  /** Dev mode (fog toggle): group the actions of each round by acting player */
  dev: boolean;
}

const GAME_GROUP_ID = "game";
const FALLBACK_PLAYER_COLOR = "#9b59b6";

const EVENT_ICONS: Record<string, string> = {
  FLEET_DEPARTED: "🚀",
  REINFORCEMENTS_ARRIVED: "🛡️",
  BATTLE_RESOLVED: "⚔️",
  PLANET_CONQUERED: "🏴",
  PRODUCTION_AWARDED: "🏭",
  GENERATE_APPLIED: "➕",
  GENERATE_VOID: "🚫",
  SCAN_PERFORMED: "📡",
  SCAN_VOID: "🚫",
  ORDER_REJECTED: "⚠️",
  PLAYER_ELIMINATED: "💀",
  PLAYER_SURRENDERED: "🏳️",
  GAME_OVER: "🏆",
  SIEGE_CONTINUES: "🏰",
  RETREAT: "↩️",
  PLANET_NEUTRALIZED: "⚪",
  PRODUCTION_BLOCKED: "⏳",
  BLOCKADE: "🚧",
  BLOCKADE_WASTED: "🚧",
  SPACE_SKIRMISH: "💥",
};

export function getEventIcon(type: string): string {
  return EVENT_ICONS[type] ?? "•";
}

/** Colour of a player in the log: the same colour as on the map. Game-level events are neutral grey. */
export function getLogColor(playerId: string | null | undefined): string {
  if (!playerId) return PLAYER_COLORS.neutral!;
  return PLAYER_COLORS[playerId] ?? FALLBACK_PLAYER_COLOR;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toEntry(event: TurnEvent): LogEntry {
  return {
    type: event.type,
    icon: getEventIcon(event.type),
    text: event.description,
    color: getLogColor(event.playerId),
  };
}

/**
 * Groups events by round (newest round first). Events keep their chronological order inside a round.
 *
 * - Dev mode: each round has one group per acting player (sorted by id), then a "Game" group
 *   for events without an actor.
 * - Player mode: each round has a single flat group.
 */
export function buildEventLog(events: readonly TurnEvent[], options: BuildEventLogOptions): LogRound[] {
  const byRound = new Map<number, TurnEvent[]>();
  for (const event of events) {
    const list = byRound.get(event.round);
    if (list) list.push(event);
    else byRound.set(event.round, [event]);
  }

  const rounds: LogRound[] = [];
  for (const round of [...byRound.keys()].sort((a, b) => b - a)) {
    const roundEvents = byRound.get(round)!;
    const key = `r${round}`;
    let groups: LogGroup[];

    if (options.dev) {
      const byActor = new Map<string, TurnEvent[]>();
      for (const event of roundEvents) {
        const actor = event.playerId ?? GAME_GROUP_ID;
        const list = byActor.get(actor);
        if (list) list.push(event);
        else byActor.set(actor, [event]);
      }
      const actorIds = [...byActor.keys()]
        .filter((id) => id !== GAME_GROUP_ID)
        .sort();
      if (byActor.has(GAME_GROUP_ID)) actorIds.push(GAME_GROUP_ID);

      groups = actorIds.map((actorId) => ({
        key: `${key}:${actorId}`,
        label: actorId === GAME_GROUP_ID ? "Game" : (options.players[actorId]?.name ?? actorId),
        color: getLogColor(actorId === GAME_GROUP_ID ? null : actorId),
        entries: byActor.get(actorId)!.map(toEntry),
      }));
    } else {
      groups = [
        {
          key: `${key}:all`,
          label: "",
          color: getLogColor(null),
          entries: roundEvents.map(toEntry),
        },
      ];
    }

    rounds.push({ round, key, grouped: options.dev, entryCount: roundEvents.length, groups });
  }
  return rounds;
}

/**
 * Open/closed state of a collapsible section. A section the user toggled keeps that state.
 * Otherwise only the newest round is open and the player groups inside a round are open.
 */
export function isLogSectionOpen(
  key: string,
  defaultOpen: boolean,
  openState: ReadonlyMap<string, boolean>
): boolean {
  return openState.get(key) ?? defaultOpen;
}

function renderEntries(entries: readonly LogEntry[]): string {
  return entries
    .map(
      (e) =>
        `<div class="log-entry" data-event-type="${escapeHtml(e.type)}" style="border-left-color: ${escapeHtml(e.color)}">` +
        `<span class="log-icon">${e.icon}</span><span class="log-text">${escapeHtml(e.text)}</span></div>`
    )
    .join("");
}

function renderGroup(group: LogGroup, openState: ReadonlyMap<string, boolean>): string {
  const open = isLogSectionOpen(group.key, true, openState) ? " open" : "";
  return (
    `<details class="log-group" data-log-key="${escapeHtml(group.key)}"${open}>` +
    `<summary class="log-group-title" style="color: ${escapeHtml(group.color)}; border-left-color: ${escapeHtml(group.color)}">` +
    `${escapeHtml(group.label)} <span class="log-count">${group.entries.length}</span></summary>` +
    `<div class="log-entries">${renderEntries(group.entries)}</div></details>`
  );
}

/** Builds the HTML of the battle log. All text is escaped. */
export function renderEventLogHtml(
  rounds: readonly LogRound[],
  openState: ReadonlyMap<string, boolean> = new Map()
): string {
  if (rounds.length === 0) {
    return `<div class="log-empty">No actions yet. Resolved rounds appear here.</div>`;
  }

  return rounds
    .map((round, index) => {
      const open = isLogSectionOpen(round.key, index === 0, openState) ? " open" : "";
      const body = round.grouped
        ? round.groups.map((g) => renderGroup(g, openState)).join("")
        : `<div class="log-entries">${renderEntries(round.groups.flatMap((g) => g.entries))}</div>`;
      return (
        `<details class="log-round" data-log-key="${escapeHtml(round.key)}"${open}>` +
        `<summary class="log-round-title">Round ${round.round} <span class="log-count">${round.entryCount}</span></summary>` +
        `${body}</details>`
      );
    })
    .join("");
}
