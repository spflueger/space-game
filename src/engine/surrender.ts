import type { GameState, Siege, TurnEvent } from "../types.js";

export interface SurrenderResult {
  nextState: GameState;
  events: TurnEvent[];
}

/**
 * A player gives up (SPEC §3.5 Surrender). Pure and deterministic: no dice, no clock.
 *
 * - Every planet the player owns turns neutral and keeps its units (and its production block).
 * - The player's fleets in transit and landed besiegers are withdrawn; a siege without besiegers
 *   left ends.
 * - Equip cards the player placed are removed (they act only for their owner, DDR-007 §1).
 * - The player is out: `isAlive` false and `surrendered` true. The round's elimination check then
 *   sees a player who is already out and does not report an elimination as well.
 *
 * Victory is not decided here: the next `resolveTurn` ends the game when one player is left.
 * A player who is already out, or unknown, gives back the state unchanged.
 */
export function applySurrender(state: GameState, playerId: string): SurrenderResult {
  const player = state.players[playerId];
  if (!player || !player.isAlive) return { nextState: state, events: [] };

  const planets = { ...state.planets };
  let planetCount = 0;
  for (const [id, planet] of Object.entries(state.planets)) {
    if (planet.ownerId === playerId) {
      planets[id] = { ...planet, ownerId: null };
      planetCount++;
    }
  }

  let sieges: Record<string, Siege> | undefined;
  if (state.sieges) {
    sieges = {};
    for (const [id, siege] of Object.entries(state.sieges)) {
      if (!(playerId in siege.landed)) {
        sieges[id] = siege;
        continue;
      }
      const landed = { ...siege.landed };
      delete landed[playerId];
      const rotation = siege.rotation.filter((p) => p !== playerId);
      if (Object.values(landed).some((n) => n > 0) && rotation.length > 0) {
        sieges[id] = { landed, rotation, nextStart: siege.nextStart % rotation.length };
      }
    }
  }

  let equipment = state.equipment;
  if (equipment) {
    equipment = Object.fromEntries(Object.entries(equipment).filter(([, eq]) => eq.ownerId !== playerId));
  }

  // The player's Production Beacon goes too (DDR-009 §7)
  let beacons = state.beacons;
  if (beacons) beacons = Object.fromEntries(Object.entries(beacons).filter(([id]) => id !== playerId));

  const { sieges: _oldSieges, equipment: _oldEquipment, beacons: _oldBeacons, ...rest } = state;
  const nextState: GameState = {
    ...rest,
    planets,
    fleets: state.fleets.filter((f) => f.ownerId !== playerId),
    players: { ...state.players, [playerId]: { ...player, isAlive: false, surrendered: true } },
    ...(sieges && Object.keys(sieges).length > 0 ? { sieges } : {}),
    ...(equipment && Object.keys(equipment).length > 0 ? { equipment } : {}),
    ...(beacons && Object.keys(beacons).length > 0 ? { beacons } : {}),
  };

  return {
    nextState,
    events: [
      {
        type: "PLAYER_SURRENDERED",
        round: state.round,
        playerId,
        // Public event: the text must not reveal the hidden planet count
        description: `${player.name} surrendered; their planets turned neutral`,
        data: { planetCount },
      },
    ],
  };
}
