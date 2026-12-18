import type { Beacon, CapitalRelocation, GameState, Planet, Player, PlayerCards, RelocateCapitalOrder, TurnEvent } from "../types.js";

/**
 * Capital mechanics (SPEC §3.11): the active capital, the one-time capture reward and capital
 * relocation. Credits exist only in the Command Deck mode, so the reward and the relocation need it.
 * Every function is pure or mutates only the records it is handed; the order of processing is by
 * sorted id, so a round resolves the same way every time.
 *
 * This module imports no values (config.ts re-exports the constants), so it can be used from
 * anywhere without an import cycle.
 */

/** Credits for capturing an opposing player's active capital, once per capital owner (Command Deck). */
export const CAPITAL_CAPTURE_REWARD = 5;
/** Credits a capital relocation costs (Command Deck). */
export const CAPITAL_RELOCATION_COST = 10;
/** Full rounds after the ordering round until a capital relocation takes effect. */
export const CAPITAL_RELOCATION_ROUNDS = 2;

/** A player's active capital: the relocated capital, else the home planet. */
export function capitalOf(player: Pick<Player, "capitalPlanetId" | "homePlanetId"> | undefined): string | undefined {
  return player?.capitalPlanetId ?? player?.homePlanetId;
}

/** Every player's active capital by player id (players without one are left out). */
export function capitalsOf(players: Readonly<Record<string, Player>>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const id of Object.keys(players).sort()) {
    const capital = capitalOf(players[id]);
    if (capital) result[id] = capital;
  }
  return result;
}

/** Rounds until a pending relocation takes effect, counting the round being planned (2, then 1). */
export function relocationRoundsLeft(relocation: CapitalRelocation, round: number): number {
  return Math.max(0, relocation.activatesAfterRound - round + 1);
}

/**
 * Why a RELOCATE_CAPITAL order is invalid, or null. `credits` is what the player can still spend
 * this round; `alreadyOrdered` is true when an earlier order of this round was accepted.
 */
export function relocationRejection(
  state: Pick<GameState, "planets"> & Partial<Pick<GameState, "players">>,
  playerId: string,
  order: RelocateCapitalOrder,
  credits: number,
  alreadyOrdered: boolean
): string | null {
  const player = state.players?.[playerId];
  const planet = state.planets[order.planetId];
  if (!planet) return `Planet '${order.planetId}' does not exist`;
  if (planet.ownerId !== playerId) return "A capital can only move to a planet you control";
  if (alreadyOrdered || player?.capitalRelocation) return "Only one capital relocation can be pending at a time";
  if (capitalOf(player) === order.planetId) return `${planet.name} is already your capital`;
  if (credits < CAPITAL_RELOCATION_COST) {
    return `A capital relocation costs ${CAPITAL_RELOCATION_COST} Credits, only ${credits} available`;
  }
  return null;
}

/**
 * Pays for the accepted relocations (end of round, before the buys) and returns the new pending
 * relocations by player id. A player who cannot pay any more (should not happen after validation)
 * gets nothing.
 */
export function startRelocations(
  orders: readonly RelocateCapitalOrder[],
  cards: Record<string, PlayerCards>,
  round: number,
  events: TurnEvent[],
  names: { player: (id: string) => string; planet: (id: string) => string }
): Record<string, CapitalRelocation> {
  const result: Record<string, CapitalRelocation> = {};
  for (const order of [...orders].sort((a, b) => (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0))) {
    const pc = cards[order.playerId];
    if (!pc || result[order.playerId] || pc.bank < CAPITAL_RELOCATION_COST) continue;
    pc.bank -= CAPITAL_RELOCATION_COST;
    const relocation: CapitalRelocation = {
      planetId: order.planetId,
      orderedRound: round,
      activatesAfterRound: round + CAPITAL_RELOCATION_ROUNDS,
    };
    result[order.playerId] = relocation;
    events.push({
      type: "CAPITAL_RELOCATION_ORDERED",
      round,
      playerId: order.playerId,
      planetId: order.planetId,
      description:
        `${names.player(order.playerId)} paid ${CAPITAL_RELOCATION_COST} Credits to move the capital to ` +
        `${names.planet(order.planetId)}: it moves after round ${relocation.activatesAfterRound}`,
      data: { ...relocation, cost: CAPITAL_RELOCATION_COST, visibleTo: [order.playerId] },
    });
  }
  return result;
}

/**
 * The capture reward: whoever takes an opposing player's active capital (as it was at the start of
 * the round) from that player gets CAPITAL_CAPTURE_REWARD Credits, once per capital owner for the
 * whole match. `lostBy` maps every planet that changed hands in this round's battles to its owner
 * before them; `planets` holds the owners after them. Returns the owners whose reward is now spent.
 */
export function awardCapitalCaptures(
  capitalsAtStart: Readonly<Record<string, string>>,
  players: Readonly<Record<string, Player>>,
  lostBy: Readonly<Record<string, string>>,
  planets: Readonly<Record<string, Pick<Planet, "ownerId" | "name">>>,
  cards: Record<string, PlayerCards>,
  round: number,
  events: TurnEvent[],
  playerName: (id: string) => string
): Set<string> {
  const claimed = new Set<string>();
  for (const planetId of Object.keys(lostBy).sort()) {
    const victim = lostBy[planetId]!;
    if (capitalsAtStart[victim] !== planetId || players[victim]?.capitalRewardClaimed || claimed.has(victim)) continue;
    const captor = planets[planetId]?.ownerId ?? null;
    const pc = captor && captor !== victim ? cards[captor] : undefined;
    if (!captor || !pc) continue;
    pc.bank += CAPITAL_CAPTURE_REWARD;
    claimed.add(victim);
    events.push({
      type: "CAPITAL_CAPTURED",
      round,
      playerId: captor,
      planetId,
      description: `${playerName(captor)} captured ${playerName(victim)}'s capital ${planets[planetId]?.name ?? planetId}: +${CAPITAL_CAPTURE_REWARD} Credits`,
      data: { victimId: victim, credits: CAPITAL_CAPTURE_REWARD, visibleTo: [captor, victim] },
    });
  }
  return claimed;
}

/**
 * End of the round: every pending relocation is checked. Its destination must still be the
 * player's, else it is cancelled (the Credits are spent). One that reached `activatesAfterRound`
 * moves the capital, which also carries an active Capital Boost Beacon along. Mutates `players`
 * and `beacons`.
 */
export function settleRelocations(
  players: Record<string, Player>,
  planets: Readonly<Record<string, Pick<Planet, "ownerId" | "name">>>,
  beacons: Record<string, Beacon>,
  round: number,
  events: TurnEvent[],
  playerName: (id: string) => string
): void {
  for (const pId of Object.keys(players).sort()) {
    const player = players[pId]!;
    const relocation = player.capitalRelocation;
    if (!relocation) continue;
    const destination = planets[relocation.planetId];
    const name = destination?.name ?? relocation.planetId;
    if (!player.isAlive || destination?.ownerId !== pId) {
      const { capitalRelocation: _cancelled, ...rest } = player;
      players[pId] = rest;
      events.push({
        type: "CAPITAL_RELOCATION_CANCELLED",
        round,
        playerId: pId,
        planetId: relocation.planetId,
        description: `${playerName(pId)}'s capital relocation to ${name} was cancelled: the planet is no longer theirs`,
        data: { ...relocation, visibleTo: [pId] },
      });
      continue;
    }
    if (round < relocation.activatesAfterRound) continue;
    const previous = capitalOf(player);
    const { capitalRelocation: _done, capitalPlanetId: _old, ...rest } = player;
    players[pId] = relocation.planetId === player.homePlanetId ? rest : { ...rest, capitalPlanetId: relocation.planetId };
    const beacon = beacons[pId];
    if (beacon?.mode === "capital" && beacon.planetId === previous) beacons[pId] = { ...beacon, planetId: relocation.planetId };
    events.push({
      type: "CAPITAL_RELOCATED",
      round,
      playerId: pId,
      planetId: relocation.planetId,
      description: `${playerName(pId)}'s capital moved to ${name}`,
      data: { from: previous ?? null, to: relocation.planetId, visibleTo: [pId] },
    });
  }
}
