import { SECTOR_BONUS_IDS, type GameConfig, type SectorBonusId } from "../config.js";
import type { GenerateOrder, Planet, PlayerCards, Route, SectorBonusState, Siege, SubSector, TurnEvent } from "../types.js";
import { createRng, type Rng } from "../utils/prng.js";

/**
 * Sector bonuses (DDR-006 §7–§10). Every named sub-sector (the Core too) carries one bonus from the
 * room's pool. A player who owns all planets of a sub-sector at the end of a round, none of them
 * contested, holds it; the bonus works for them in the next round.
 *
 * Like the card keywords (keywords.ts), a bonus is a handler with timing hooks; the round code
 * only calls the hooks, next to the keywords' hooks of the same name:
 * 1. `production` in the production step of the round after the sub-sector was taken.
 * 2. `preBattle` before the first exchange of a battle on a planet of the held sub-sector, after
 *    the keywords' preBattle hooks (Assault).
 * 3. `grant` at the end of the round in which the sub-sector is held, for the next round: what the
 *    holder has when planning it (Credits in the bank, a card in the hand, scan intel).
 */

export interface SectorGrantContext {
  round: number;
  events: TurnEvent[];
  /** Next round's cards of every player (mutable); empty without the Command Deck */
  cards: Record<string, PlayerCards>;
  /** Planets to add to each player's scan intel for the next round (mutable) */
  scans: Record<string, Set<string>>;
  /** Planet ids of the sub-sectors next to `ss` (a route between them) */
  neighbourPlanets(ss: SubSector): string[];
  playerName(id: string): string;
}

export interface SectorBattleContext {
  round: number;
  events: TurnEvent[];
  playerName(id: string): string;
  /** Per-bonus storage for this round */
  scratch: Record<string, unknown>;
}

export interface SectorBonusHandler {
  id: SectorBonusId;
  /** Short label for the map and lobby, e.g. "+1 production" */
  label: string;
  icon: string;
  /** How it works, one sentence */
  text: string;
  /** Only with the Command Deck (DDR-004); left out of the pool otherwise */
  cardsOnly?: boolean;
  /** Production step: orders the holder gets on the planets of the sub-sector */
  production?(ss: SubSector, holderId: string): GenerateOrder[];
  /** Before the first exchange of a battle on `planet` of the held sub-sector; may remove attackers */
  preBattle?(ctx: SectorBattleContext, ss: SubSector, holderId: string, planet: Planet, attackers: Record<string, number>): void;
  /** End of round, for the next round */
  grant?(ctx: SectorGrantContext, ss: SubSector, holderId: string): void;
}

/** Multiplier of a sector's numeric bonus: its tier on a `clusters` map, else 1 (DDR-014 §5). */
function tierOf(ss: SubSector): number {
  return ss.tier ?? 1;
}

const credit: SectorBonusHandler = {
  id: "credit",
  label: "+1 Credit",
  icon: "◈",
  text: "+1 Credit in the bank each round.",
  cardsOnly: true,
  grant(ctx, ss, holderId) {
    const pc = ctx.cards[holderId];
    if (!pc) return;
    const n = tierOf(ss);
    pc.bank += n;
    ctx.events.push({
      type: "SECTOR_BONUS",
      round: ctx.round,
      playerId: holderId,
      description: `${ss.name}: +${n} Credit for ${ctx.playerName(holderId)} next round`,
      data: { subSectorId: ss.id, bonus: "credit" },
    });
  },
};

const card: SectorBonusHandler = {
  id: "card",
  label: "+1 card",
  icon: "🂠",
  text: "+1 card at the next refill.",
  cardsOnly: true,
  grant(ctx, ss, holderId) {
    const pc = ctx.cards[holderId];
    if (!pc) return;
    const n = tierOf(ss);
    pc.extraDraw += n;
    ctx.events.push({
      type: "SECTOR_BONUS",
      round: ctx.round,
      playerId: holderId,
      description: `${ss.name}: +${n} card${n > 1 ? "s" : ""} for ${ctx.playerName(holderId)} next round`,
      data: { subSectorId: ss.id, bonus: "card" },
    });
  },
};

const defence: SectorBonusHandler = {
  id: "defence",
  label: "+1 defence",
  icon: "🛡",
  text: "Each attacker loses 1 unit before the first exchange on its planets.",
  preBattle(ctx, ss, holderId, planet, attackers) {
    const used = (ctx.scratch.defence ??= new Set<string>()) as Set<string>;
    for (const c of Object.keys(attackers).sort()) {
      if (c === holderId || (attackers[c] ?? 0) <= 0 || used.has(`${planet.id}|${c}`)) continue;
      used.add(`${planet.id}|${c}`);
      const lost = Math.min(tierOf(ss), attackers[c] ?? 0);
      attackers[c] = (attackers[c] ?? 0) - lost;
      ctx.events.push({
        type: "SECTOR_DEFENCE",
        round: ctx.round,
        playerId: holderId,
        planetId: planet.id,
        description: `${ss.name} defence: ${ctx.playerName(c)} lost ${lost} unit${lost > 1 ? "s" : ""} before the battle at ${planet.name}`,
        data: { subSectorId: ss.id, attackerId: c, destroyed: lost, visibleTo: [holderId, c] },
      });
    }
  },
};

const production: SectorBonusHandler = {
  id: "production",
  label: "+1 production",
  icon: "⚙",
  text: "+1 production on each of its planets.",
  production(ss, holderId) {
    return ss.planetIds.map((planetId) => ({
      type: "GENERATE" as const,
      playerId: holderId,
      planetId,
      amount: tierOf(ss),
      sectorBonus: ss.name,
    }));
  },
};

const scan: SectorBonusHandler = {
  id: "scan",
  label: "Scan",
  icon: "📡",
  text: "A free scan of the neighbouring sectors each round.",
  grant(ctx, ss, holderId) {
    const planets = ctx.neighbourPlanets(ss);
    if (planets.length === 0) return;
    const set = (ctx.scans[holderId] ??= new Set<string>());
    for (const id of planets) set.add(id);
    ctx.events.push({
      type: "SECTOR_BONUS",
      round: ctx.round,
      playerId: holderId,
      description: `${ss.name}: ${ctx.playerName(holderId)} scanned the neighbouring sectors`,
      data: { subSectorId: ss.id, bonus: "scan", planets: planets.length },
    });
  },
};

/** Every sector bonus, by id (DDR-006 §8). */
export const SECTOR_BONUSES: Readonly<Record<SectorBonusId, SectorBonusHandler>> = Object.freeze({
  credit,
  card,
  defence,
  production,
  scan,
});

export function sectorBonusHandler(id: string | undefined): SectorBonusHandler | undefined {
  return id && (SECTOR_BONUS_IDS as readonly string[]).includes(id) ? SECTOR_BONUSES[id as SectorBonusId] : undefined;
}

type SectorConfig = Partial<
  Pick<GameConfig, "seed" | "playSeed" | "sectorBonus" | "sectorBonusPool" | "sectorBonusRotation" | "sectorBonusEveryRounds" | "cardMode">
>;

/** The pool the game uses: the room's choice, without the card bonuses when the Command Deck is off. */
export function activeSectorBonusPool(config: SectorConfig): SectorBonusId[] {
  const cards = config.cardMode === "commandDeck";
  return SECTOR_BONUS_IDS.filter((id) => (config.sectorBonusPool ?? SECTOR_BONUS_IDS).includes(id) && (cards || !SECTOR_BONUSES[id].cardsOnly));
}

/** Whether the assignment ever changes: not with "constant" and not with one bonus in the pool. */
function rotates(config: SectorConfig): boolean {
  return (config.sectorBonusRotation ?? "announce") !== "constant" && activeSectorBonusPool(config).length > 1;
}

/** Own seeded stream per assignment, so the bonuses never shift the dice or the cards. */
function assignmentRng(config: SectorConfig, round: number): Rng {
  return createRng(((config.playSeed ?? config.seed ?? 1) * 31 + round * 7919 + 0x2c1b3c6d) >>> 0);
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** The same bonuses on other sub-sectors (Fisher-Yates over the sub-sectors in map order). */
function reshuffle(current: Record<string, string>, subSectors: readonly SubSector[], rng: Rng): Record<string, string> {
  const ids = subSectors.map((ss) => ss.id).filter((id) => current[id] !== undefined);
  const values = shuffle(ids.map((id) => current[id]!), rng);
  return Object.fromEntries(ids.map((id, i) => [id, values[i]!]));
}

/**
 * The start assignment (DDR-006 §8): every bonus of the pool about as often, in random order, one
 * per sub-sector. Undefined when the setting is off or no bonus is usable.
 */
export function initialSectorBonus(subSectors: readonly SubSector[], config: SectorConfig): SectorBonusState | undefined {
  const pool = activeSectorBonusPool(config);
  if (!config.sectorBonus || pool.length === 0 || subSectors.length === 0) return undefined;
  const rng = assignmentRng(config, 1);
  const values: string[] = [];
  while (values.length < subSectors.length) values.push(...shuffle([...pool], rng));
  const picked = shuffle(values.slice(0, subSectors.length), rng);
  const current = Object.fromEntries(subSectors.map((ss, i) => [ss.id, picked[i]!]));
  const state: SectorBonusState = { current, holders: {} };
  if (rotates(config)) {
    const changeRound = 1 + (config.sectorBonusEveryRounds ?? 2);
    state.next = reshuffle(current, subSectors, assignmentRng(config, changeRound));
    state.nextChangeRound = changeRound;
  }
  return state;
}

/** The held sub-sectors of this round with their holder and bonus. */
function heldThisRound(
  bonus: SectorBonusState | undefined,
  subSectors: readonly SubSector[] | undefined
): Array<{ ss: SubSector; holderId: string; handler: SectorBonusHandler }> {
  if (!bonus || !subSectors) return [];
  const result: Array<{ ss: SubSector; holderId: string; handler: SectorBonusHandler }> = [];
  for (const ss of subSectors) {
    const holderId = bonus.holders[ss.id];
    const handler = sectorBonusHandler(bonus.current[ss.id]);
    if (holderId && handler) result.push({ ss, holderId, handler });
  }
  return result;
}

/** Production step: the production hooks of the held sub-sectors. */
export function sectorProductionOrders(bonus: SectorBonusState | undefined, subSectors: readonly SubSector[] | undefined): GenerateOrder[] {
  return heldThisRound(bonus, subSectors).flatMap(({ ss, holderId, handler }) => handler.production?.(ss, holderId) ?? []);
}

/**
 * Before a battle on `planet`: the preBattle hook of its sub-sector while the holder still owns the
 * planet. `attackers` (colour → units) may be reduced.
 */
export function sectorPreBattle(
  ctx: SectorBattleContext,
  bonus: SectorBonusState | undefined,
  subSectors: readonly SubSector[] | undefined,
  planet: Planet,
  attackers: Record<string, number>
): void {
  for (const { ss, holderId, handler } of heldThisRound(bonus, subSectors)) {
    if (!ss.planetIds.includes(planet.id) || planet.ownerId !== holderId) continue;
    handler.preBattle?.(ctx, ss, holderId, planet, attackers);
  }
}

/** Who holds each sub-sector now: owner of all its planets, none of them contested (DDR-006 §7). */
export function sectorHolders(
  subSectors: readonly SubSector[],
  planets: Readonly<Record<string, Planet>>,
  sieges: Readonly<Record<string, Siege>>
): Record<string, string> {
  const holders: Record<string, string> = {};
  for (const ss of subSectors) {
    const owner = planets[ss.planetIds[0] ?? ""]?.ownerId ?? null;
    if (!owner) continue;
    if (ss.planetIds.every((id) => planets[id]?.ownerId === owner && !sieges[id])) holders[ss.id] = owner;
  }
  return holders;
}

/** Planet ids of the sub-sectors that share a route with `ss`. */
export function neighbourSectorPlanets(ss: SubSector, subSectors: readonly SubSector[], routes: readonly Route[]): string[] {
  const own = new Set(ss.planetIds);
  const sectorOf = new Map<string, SubSector>();
  for (const other of subSectors) for (const id of other.planetIds) sectorOf.set(id, other);
  const neighbours = new Set<SubSector>();
  for (const r of routes) {
    const [a, b] = own.has(r.from) ? [r.from, r.to] : own.has(r.to) ? [r.to, r.from] : [null, null];
    if (!a || !b || own.has(b)) continue;
    const other = sectorOf.get(b);
    if (other && other !== ss) neighbours.add(other);
  }
  return subSectors.filter((s) => neighbours.has(s)).flatMap((s) => s.planetIds);
}

/**
 * End of round `round` (DDR-006 §7, §9, §10): decides the holders, logs gained and lost
 * sub-sectors, switches to the next assignment when it starts next round, and runs the grant
 * hooks for the next round. Returns the new state and the planets each player scans for free.
 */
export function settleSectors(input: {
  round: number;
  bonus: SectorBonusState;
  subSectors: readonly SubSector[];
  planets: Readonly<Record<string, Planet>>;
  sieges: Readonly<Record<string, Siege>>;
  routes: readonly Route[];
  config: SectorConfig;
  cards: Record<string, PlayerCards>;
  events: TurnEvent[];
  playerName(id: string): string;
}): { bonus: SectorBonusState; scans: Record<string, string[]> } {
  const { round, bonus, subSectors, config, events, playerName } = input;
  const holders = sectorHolders(subSectors, input.planets, input.sieges);
  const nextRound = round + 1;

  let current = bonus.current;
  let next = bonus.next;
  let nextChangeRound = bonus.nextChangeRound;
  const changes = next !== undefined && nextChangeRound === nextRound;
  if (changes) {
    current = next!;
    nextChangeRound = nextRound + (config.sectorBonusEveryRounds ?? 2);
    next = reshuffle(current, subSectors, assignmentRng(config, nextChangeRound));
    events.push({
      type: "SECTOR_BONUSES_CHANGED",
      round,
      description: `The sector bonuses change: the new ones work from round ${nextRound}`,
    });
  }

  for (const ss of subSectors) {
    const before = bonus.holders[ss.id];
    const after = holders[ss.id];
    if (before === after) continue;
    const label = sectorBonusHandler(current[ss.id])?.label ?? "no bonus";
    if (before) {
      events.push({
        type: "SECTOR_LOST",
        round,
        playerId: before,
        description: `${playerName(before)} no longer holds ${ss.name}`,
        data: { subSectorId: ss.id, previousOwnerId: before },
      });
    }
    if (after) {
      events.push({
        type: "SECTOR_GAINED",
        round,
        playerId: after,
        description: `${playerName(after)} holds ${ss.name} (${label} from round ${nextRound})`,
        data: { subSectorId: ss.id, ownerId: after, bonus: current[ss.id] },
      });
    }
  }

  const scans: Record<string, Set<string>> = {};
  const ctx: SectorGrantContext = {
    round,
    events,
    cards: input.cards,
    scans,
    neighbourPlanets: (ss) => neighbourSectorPlanets(ss, subSectors, input.routes),
    playerName,
  };
  for (const ss of subSectors) {
    const holderId = holders[ss.id];
    if (holderId) sectorBonusHandler(current[ss.id])?.grant?.(ctx, ss, holderId);
  }

  const result: SectorBonusState = { current: { ...current }, holders };
  if (next && nextChangeRound !== undefined) {
    result.next = { ...next };
    result.nextChangeRound = nextChangeRound;
  }
  return {
    bonus: result,
    scans: Object.fromEntries(Object.entries(scans).map(([pId, set]) => [pId, [...set].sort()])),
  };
}
