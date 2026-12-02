import type { TurnEvent } from "../types.js";

/**
 * Event types that every player may see (SPEC §3.6). Their `data` is reduced to the
 * allow-listed keys below so they cannot leak hidden state (e.g. `GAME_OVER.scores`).
 */
const PUBLIC_EVENT_DATA_KEYS: Readonly<Record<string, readonly string[]>> = {
  PLAYER_ELIMINATED: [],
  GAME_OVER: ["reason", "winnerId"],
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

/**
 * Player-mode battle log (SPEC §3.6): the events the player may see, in the original order.
 *
 * - Events whose actor (`playerId`) is the player: their own actions and outcomes.
 * - Public events (eliminations, game over) with `data` reduced to safe keys.
 * - Everything else (other players' actions, including attacks against the player) is dropped.
 *
 * Pure function: returns copies and never mutates `events`.
 */
export function filterEventsForPlayer(events: readonly TurnEvent[], playerId: string): TurnEvent[] {
  const result: TurnEvent[] = [];
  for (const event of events) {
    const publicKeys = PUBLIC_EVENT_DATA_KEYS[event.type];
    if (publicKeys) {
      result.push(toPublicEvent(event, publicKeys));
    } else if (event.playerId === playerId) {
      result.push(copyEvent(event));
    }
  }
  return result;
}
