import type { TurnEvent } from "../types.js";

/**
 * Event types that every player may see (SPEC §3.6). Their `data` is reduced to the
 * allow-listed keys below so they cannot leak hidden state (e.g. `GAME_OVER.scores`).
 */
const PUBLIC_EVENT_DATA_KEYS: Readonly<Record<string, readonly string[]>> = {
  PLAYER_ELIMINATED: [],
  // A surrender is public, but not how many planets turned neutral (SPEC §3.5)
  PLAYER_SURRENDERED: [],
  GAME_OVER: ["reason", "winnerId"],
  // King of the Hill points are public (DDR-005 §2)
  HILL_POINT: ["ownerId", "points"],
  // Who holds which sub-sector, and when the bonuses change, are public (DDR-006 §10)
  SECTOR_GAINED: ["subSectorId", "ownerId", "bonus"],
  SECTOR_LOST: ["subSectorId", "previousOwnerId"],
  SECTOR_BONUSES_CHANGED: [],
};

function copyEvent(event: TurnEvent): TurnEvent {
  const copy: TurnEvent = { ...event };
  if (event.data) {
    copy.data = { ...event.data };
  }
  return copy;
}

function toPublicEvent(event: TurnEvent, allowedKeys: readonly string[]): TurnEvent {
  const copy: TurnEvent = { ...event };
  delete copy.data;
  if (event.data) {
    const data: Record<string, unknown> = {};
    for (const key of allowedKeys) {
      if (key in event.data) {
        data[key] = event.data[key];
      }
    }
    if (Object.keys(data).length > 0) {
      copy.data = data;
    }
  }
  return copy;
}

/** Combat events a defender also sees when the attacked planet was theirs (demo: round feedback). */
const DEFENDER_VISIBLE_TYPES = new Set(["BATTLE_RESOLVED", "PLANET_CONQUERED"]);

function isAttackOnPlayer(event: TurnEvent, playerId: string): boolean {
  if (!DEFENDER_VISIBLE_TYPES.has(event.type) || !event.data) return false;
  const defenderId = event.type === "BATTLE_RESOLVED" ? event.data.defenderId : event.data.previousOwnerId;
  return defenderId === playerId;
}

/** Siege events name the involved players explicitly (DDR-003 §4). */
function isVisibleTo(event: TurnEvent, playerId: string): boolean {
  const visibleTo = event.data?.visibleTo;
  return Array.isArray(visibleTo) && visibleTo.includes(playerId);
}

/**
 * Player-mode battle log (SPEC §3.6): the events the player may see, in the original order.
 *
 * - Events whose actor (`playerId`) is the player: their own actions and outcomes.
 * - Attacks on the player's planets (battles and conquests where they were the defender), with numbers.
 * - Siege events naming the player in `data.visibleTo` (DDR-003 §4).
 * - Public events (eliminations, game over) with `data` reduced to safe keys.
 * - Everything else (other players' actions) is dropped.
 *
 * Pure function: returns copies and never mutates `events`.
 */
export function filterEventsForPlayer(events: readonly TurnEvent[], playerId: string): TurnEvent[] {
  const result: TurnEvent[] = [];
  for (const event of events) {
    const publicKeys = PUBLIC_EVENT_DATA_KEYS[event.type];
    if (publicKeys) {
      result.push(toPublicEvent(event, publicKeys));
    } else if (event.playerId === playerId || isAttackOnPlayer(event, playerId) || isVisibleTo(event, playerId)) {
      result.push(copyEvent(event));
    }
  }
  return result;
}
