import type { GameConfig } from "../config.js";
import type { Beacon, Equipment, Fleet, GameState, GenerateOrder, Planet, PlayCardOrder, PlayerCards, ScanOrder, TurnEvent } from "../types.js";
import type { BattleHooks } from "./combat.js";
import { capitalOf } from "./capital.js";
import { cardDef } from "./cards.js";
import {
  equipCheck,
  equipmentBattleHooks,
  equipmentProduction,
  equipmentScanBonus,
  equipmentScans,
  placeEquipment,
  settleEquipment,
} from "./equip.js";

/**
 * Card keyword handlers (DDR-004 §4). A card is data: a list of keyword amounts. Each keyword is a
 * handler with explicit timing hooks; the round code only calls the hooks in order and knows no
 * single keyword. A new keyword (a planet passive, a delayed bomb, an Ally bonus, …) is a new
 * handler in KEYWORDS, not a change of the round code.
 *
 * Timing of the hooks in one round:
 * 1. `check` / `book` while the orders are validated (a play is accepted only if every keyword's
 *    check passes; then every keyword books, e.g. Credits for this round's buys).
 * 2. `onPlay` at the start of resolution, after validation: immediate effects (Credits, Draw, Scrap)
 *    and anything a later hook needs, kept in `ctx.scratch`.
 * 3. `production` before the production step (DDR-003 §8 timing): GENERATE-like orders to apply.
 * 4. `preBattle` before the first exchange of each planet battle, after crossing skirmishes; then
 *    `battle` hands the battle code its hooks for this battle (DDR-007 §2).
 * 5. `scanRadius` when the Scan orders are resolved: extra route steps from one planet.
 * 6. `endOfRound` after production and card buys, before the victory check and the refill. It may
 *    still set next round's production block on a planet (Blockade, DDR-011).
 * Deep Space only (DDR-012 §7): `fleetCarry` when the fleets start moving (after departures and Fly
 * orders, before skirmishes), `fleetLands` when a fleet lands on a planet, before the battles.
 * Ally bonuses (DDR-010 §5, ally.ts) run `book` and `onPlay` once more with the Ally amount.
 */

/**
 * What a keyword targets; the client and bots pick targets by kind. `otherPlanet`: any planet that
 * is not the player's; `adjacentPlanet`: a planet next to one of the player's; `move`: one of the
 * player's Move orders of this round, as "from>to"; `fleet` (Deep Space, DDR-012 §7): an own fleet,
 * as a fleet reference (`send:<tag>` or `fleet:<id>`, see parseFleetRef).
 */
export type TargetKind = "ownPlanet" | "attackPlanet" | "handCard" | "otherPlanet" | "adjacentPlanet" | "move" | "fleet";

/** Prefix of a card target naming the fleet a send of the same orders launches (`send:<tag>`). */
export const SEND_REF = "send:";
/** Prefix of a card target naming an own fleet already in space (`fleet:<id>`). */
export const FLEET_REF = "fleet:";

/** The fleet a card target names (DDR-012 §7), or null for a planet or card id. */
export function parseFleetRef(target: string | undefined): { kind: "send" | "fleet"; id: string } | null {
  if (!target) return null;
  if (target.startsWith(SEND_REF) && target.length > SEND_REF.length) return { kind: "send", id: target.slice(SEND_REF.length) };
  if (target.startsWith(FLEET_REF) && target.length > FLEET_REF.length) return { kind: "fleet", id: target.slice(FLEET_REF.length) };
  return null;
}

/** The target value of a Move order for the `move` target kind. */
export function moveKey(from: string, to: string): string {
  return `${from}>${to}`;
}

/** Validation state of one player's card plays in one round. */
export interface ValidateContext {
  state: Pick<GameState, "planets"> &
    Partial<Pick<GameState, "round" | "sieges" | "cards" | "equipment" | "routes" | "players" | "beacons" | "fleets">>;
  playerId: string;
  config: Partial<
    Pick<GameConfig, "maxGeneratePerPlanet" | "siegeBlocksPlanet" | "cardProductionPerPlanet" | "capitalProductionRadius">
  >;
  /** GENERATE and production uses per planet so far (shared with GENERATE, DDR-004 §4) */
  generateCount: Record<string, number>;
  /** Ordinary card production effects per planet so far (DDR-009 §4); Muster, Hire and equipment do not count */
  cardProduction: Record<string, number>;
  /** Actions left after the other orders and the card plays so far (DDR-009 §4) */
  actionsLeft: number;
  /** The player's accepted Move orders of this round, as moveKey(from, to) */
  moves: Set<string>;
  /** Moves that already got a Stealth card */
  stealthed: Set<string>;
  /** A Production Beacon was played in this round's plays so far */
  beaconPlayed: boolean;
  /** Cards still in the hand after the plays so far */
  handLeft: Map<string, number>;
  /** Credits for this round's buys: bank plus the Credits of the plays so far */
  credits: number;
  /** Planets that got an equip card in this round's plays so far (DDR-007 §1) */
  equipped: Set<string>;
  /** Deep Space is on (DDR-012): keywords with a `deepSpaceTarget` take that kind of target */
  deepSpace?: boolean;
  /** Tags of the player's accepted SEND_FORCES orders of this round (`send:<tag>` targets) */
  sendTags?: ReadonlySet<string>;
}

/** Shared round state the resolution hooks work on. */
export interface RoundContext {
  round: number;
  config: GameConfig;
  /** Next round's cards of every player (mutable) */
  cards: Record<string, PlayerCards>;
  events: TurnEvent[];
  playerName(id: string | null | undefined): string;
  planetName(id: string): string;
  /** Per-keyword storage for this round, keyed by keyword id */
  scratch: Record<string, unknown>;
  /** The round's rng seed; a hook that rolls derives its own stream from it */
  seed: number;
  /** Next round's equipment by planet id (mutable, DDR-007) */
  equipment: Record<string, Equipment>;
  /** Next round's Production Beacons by player id (mutable, DDR-009 §7) */
  beacons: Record<string, Beacon>;
  /** Each player's active capital at the start of the round by player id (capital.ts) */
  capitals: Record<string, string>;
  /** Planets each player owns at the start of the round (Tax), by player id; missing: 0 */
  ownedPlanets?: Record<string, number>;
}

export interface KeywordHandler {
  id: string;
  /** Display name, e.g. "Produce" */
  label: string;
  /** How the keyword works with amount `n`, one sentence for the card gallery */
  how(n: number): string;
  /** The target the keyword needs, if any; stored in `PlayCardOrder.targets[id]` */
  target?: TargetKind;
  /** The target in Deep Space, when it differs (Assault: a fleet, DDR-012 §7) */
  deepSpaceTarget?: TargetKind;
  /** Why this play cannot be accepted, or null. Pure. */
  check?(ctx: ValidateContext, amount: number, target: string | undefined): string | null;
  /** Books an accepted play in the validation state */
  book?(ctx: ValidateContext, amount: number, target: string | undefined): void;
  /** The played card does not go to the discard pile (an equip card stays on its planet) */
  keepsCard?: boolean;
  /** At the start of resolution, once per accepted play */
  onPlay?(ctx: RoundContext, amount: number, play: PlayCardOrder, target: string | undefined): void;
  /** Orders the production step applies (amount = units) */
  production?(ctx: RoundContext): GenerateOrder[];
  /**
   * Before the first exchange of a battle on `planet` with these attacking colours; may change forces.
   * `attackers`: the attacking units per player before any preBattle hook ran.
   */
  preBattle?(ctx: RoundContext, planet: Planet, colours: readonly string[], attackers?: Readonly<Record<string, number>>): void;
  /** Hooks for the exchanges of the battle on `planet` (after preBattle), if any */
  battle?(ctx: RoundContext, planet: Planet, colours: readonly string[]): BattleHooks | undefined;
  /** Deep Space: Scan orders that come with no action (Long-range Scanner), before the Scans resolve */
  freeScans?(ctx: RoundContext): ScanOrder[];
  /** Extra route steps of a Scan from `planetId` by `playerId` */
  scanRadius?(ctx: RoundContext, planetId: string, playerId: string): number;
  /** Deep Space (DDR-012 §5): whether a Scan from `planetId` by `playerId` also shows owners */
  scanShowsOwner?(ctx: RoundContext, planetId: string, playerId: string): boolean;
  /** After production and buys; `planets` = the planets after this round's battles and production */
  endOfRound?(ctx: RoundContext, planets: Readonly<Record<string, Planet>>): void;
  /** Right after this round's fleets launched (before skirmishes); may mark them (Stealth) */
  onLaunch?(ctx: RoundContext, fleets: Fleet[]): void;
  /** Planets each player sees live next round from this keyword (Recon, Scout), by player id */
  revealed?(ctx: RoundContext): Record<string, string[]>;
  /**
   * Deep Space: a fleet starts this round's movement; `refs` are the card targets that name it
   * (`send:<tag>` for a fleet launched this round, `fleet:<id>` for one already in space). Returns
   * the fleet with what this round's plays put on it.
   */
  fleetCarry?(ctx: RoundContext, fleet: Fleet, refs: readonly string[]): Fleet;
  /** Deep Space: a fleet lands on `planet`, before the battles; `hostile` when it attacks there */
  fleetLands?(ctx: RoundContext, fleet: Fleet, planet: Planet, hostile: boolean): void;
}

/** The kind of target a keyword takes in this mode (DDR-012 §7). */
export function targetKindOf(handler: KeywordHandler, deepSpace: boolean): TargetKind | undefined {
  return deepSpace && handler.deepSpaceTarget ? handler.deepSpaceTarget : handler.target;
}

/** Why a planet cannot get card production now (contested, recently conquered), or null. */
function productionBlockReason(ctx: ValidateContext, t: Planet): string | null {
  const contested = Object.values(ctx.state.sieges?.[t.id]?.landed ?? {}).some((n) => n > 0);
  if ((ctx.config.siegeBlocksPlanet ?? true) && contested) return `${t.name} is contested and cannot produce`;
  if (t.productionBlockedUntilRound !== undefined && (ctx.state.round ?? 0) <= t.productionBlockedUntilRound) {
    return `${t.name} cannot produce until round ${t.productionBlockedUntilRound + 1} (recently conquered or blockaded)`;
  }
  return null;
}

/** Queues a production order of a card play for the production step. */
function queueProduction(ctx: RoundContext, key: string, order: GenerateOrder): void {
  ((ctx.scratch[key] ??= []) as GenerateOrder[]).push(order);
}

/** Produce N (DDR-004 §4): +N units on an own planet, blocked like production. */
const produce: KeywordHandler = {
  id: "produce",
  label: "Produce",
  how: (n) => `+${n} units on one of your planets, in the production step; not on a contested or just conquered planet.`,
  target: "ownPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t || t.ownerId !== ctx.playerId) return "Produce needs an own planet as target";
    const blocked = productionBlockReason(ctx, t);
    if (blocked) return blocked;
    // Card production has its own counter (DDR-009 §4): Muster, Hire and equipment are not in it
    const max = ctx.config.cardProductionPerPlanet ?? ctx.config.maxGeneratePerPlanet ?? 0;
    if (max > 0 && (ctx.cardProduction[t.id] ?? 0) >= max) {
      return `at most ${max} production card${max === 1 ? "" : "s"} per planet per round`;
    }
    return null;
  },
  book(ctx, _n, target) {
    ctx.cardProduction[target!] = (ctx.cardProduction[target!] ?? 0) + 1;
  },
  onPlay(ctx, n, play, target) {
    queueProduction(ctx, "produce", { type: "GENERATE", playerId: play.playerId, planetId: target!, amount: n, cardId: play.cardId });
  },
  production(ctx) {
    return (ctx.scratch.produce as GenerateOrder[] | undefined) ?? [];
  },
};

/**
 * Hire N (Mercenary Contract, DDR-009 §11): +N units on an own planet in the production step.
 * Blocked like production, but outside the card-production limit and the Muster limit.
 */
const hire: KeywordHandler = {
  id: "hire",
  label: "Hire",
  how: (n) => `+${n} units on one of your planets in the production step; ignores the limit of production cards per planet.`,
  target: "ownPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t || t.ownerId !== ctx.playerId) return "Hire needs an own planet as target";
    return productionBlockReason(ctx, t);
  },
  onPlay(ctx, n, play, target) {
    queueProduction(ctx, "hire", { type: "GENERATE", playerId: play.playerId, planetId: target!, amount: n, cardId: play.cardId });
  },
  production(ctx) {
    return (ctx.scratch.hire as GenerateOrder[] | undefined) ?? [];
  },
};

/** Pay N (DDR-009 §11): the play costs N Credits from the bank (Credits played earlier this round count). */
const pay: KeywordHandler = {
  id: "pay",
  label: "Pay",
  how: (n) => `Costs ${n} Credits when played (Credits from cards played before it this round count).`,
  check(ctx, n) {
    return ctx.credits >= n ? null : `needs ${n} Credits, only ${ctx.credits} available`;
  },
  book(ctx, n) {
    ctx.credits -= n;
  },
  onPlay(ctx, n, play) {
    const pc = ctx.cards[play.playerId];
    if (pc) pc.bank = Math.max(0, pc.bank - n);
  },
};

/**
 * +N Actions (DDR-010 §2): N more actions this round. The order validation adds the actions of
 * every accepted play to the budget (a total over the round, so the order of plays does not matter).
 */
const gainActions: KeywordHandler = {
  id: "gainActions",
  label: "+Actions",
  how: (n) => `+${n} action${n === 1 ? "" : "s"} this round, for moves, scans or more cards.`,
};

interface AssaultScratch {
  /** planet → player → amount */
  byPlanet: Record<string, Record<string, number>>;
  used: Set<string>;
  /** Deep Space: `${playerId}|${fleet ref}` → amount, until the fleet takes it (fleetCarry) */
  byRef: Record<string, number>;
  /** `${planetId}|${playerId}` of amounts a landing fleet brought (DDR-012 §7) */
  fromFleet: Set<string>;
}

function assaultScratch(ctx: RoundContext): AssaultScratch {
  return (ctx.scratch.assault ??= { byPlanet: {}, used: new Set<string>(), byRef: {}, fromFleet: new Set<string>() }) as AssaultScratch;
}

/**
 * Assault N (DDR-004 §4): N defenders destroyed before the first exchange; wasted without a battle.
 * Deep Space (DDR-012 §7): played on an own fleet (or this round's send) instead; the fleet carries
 * it and uses it where it lands and fights, wasted on an own planet or one without defenders, lost
 * with the fleet.
 */
const assault: KeywordHandler = {
  id: "assault",
  label: "Assault",
  how: (n) => `${n} defenders of a planet you attack this round are destroyed before the first exchange; wasted without a battle there.`,
  target: "attackPlanet",
  deepSpaceTarget: "fleet",
  check(ctx, _n, target) {
    const ref = parseFleetRef(target);
    if (ctx.deepSpace) {
      if (!ref) return "In Deep Space, Assault goes on one of your fleets or a send of this round";
      if (ref.kind === "send") return ctx.sendTags?.has(ref.id) ? null : `No send '${ref.id}' among this round's orders`;
      const fleet = ctx.state.fleets?.find((f) => f.id === ref.id);
      return fleet && fleet.ownerId === ctx.playerId ? null : `No own fleet '${ref.id}' in space`;
    }
    if (ref) return "Assault goes on a fleet only in Deep Space";
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Assault needs a target planet";
    const landed = ctx.state.sieges?.[t.id]?.landed[ctx.playerId] ?? 0;
    if (t.ownerId === ctx.playerId && landed <= 0) return "Assault cannot target an own planet";
    return null;
  },
  onPlay(ctx, n, play, target) {
    const s = assaultScratch(ctx);
    if (parseFleetRef(target)) {
      const key = `${play.playerId}|${target!}`;
      s.byRef[key] = (s.byRef[key] ?? 0) + n;
      return;
    }
    const byPlayer = (s.byPlanet[target!] ??= {});
    byPlayer[play.playerId] = (byPlayer[play.playerId] ?? 0) + n;
  },
  fleetCarry(ctx, fleet, refs) {
    const s = ctx.scratch.assault as AssaultScratch | undefined;
    if (!s) return fleet;
    let n = 0;
    for (const ref of refs) {
      const key = `${fleet.ownerId}|${ref}`;
      n += s.byRef[key] ?? 0;
      delete s.byRef[key];
    }
    return n > 0 ? { ...fleet, assault: (fleet.assault ?? 0) + n } : fleet;
  },
  fleetLands(ctx, fleet, planet, hostile) {
    const n = fleet.assault ?? 0;
    if (n <= 0) return;
    if (!hostile) {
      ctx.events.push({
        type: "ASSAULT_WASTED",
        round: ctx.round,
        playerId: fleet.ownerId,
        planetId: planet.id,
        description: `${ctx.playerName(fleet.ownerId)}'s fleet assault was wasted: the fleet landed on their own planet ${planet.name}`,
        data: { assault: n, fleetId: fleet.id },
      });
      return;
    }
    const s = assaultScratch(ctx);
    const byPlayer = (s.byPlanet[planet.id] ??= {});
    byPlayer[fleet.ownerId] = (byPlayer[fleet.ownerId] ?? 0) + n;
    s.fromFleet.add(`${planet.id}|${fleet.ownerId}`);
  },
  preBattle(ctx, planet, colours) {
    const s = ctx.scratch.assault as AssaultScratch | undefined;
    const byPlayer = s?.byPlanet[planet.id];
    if (!s || !byPlayer) return;
    for (const c of [...colours].sort()) {
      const n = byPlayer[c] ?? 0;
      if (n <= 0 || c === planet.ownerId || s.used.has(`${planet.id}|${c}`)) continue;
      // A fleet's assault needs defenders to fight (DDR-012 §7); else it is wasted at the round's end
      if (planet.forces <= 0 && s.fromFleet.has(`${planet.id}|${c}`)) continue;
      s.used.add(`${planet.id}|${c}`);
      const destroyed = Math.min(n, Math.max(0, planet.forces));
      planet.forces -= destroyed;
      ctx.events.push({
        type: "ASSAULT",
        round: ctx.round,
        playerId: c,
        planetId: planet.id,
        description: `${ctx.playerName(c)}'s assault on ${planet.name} destroyed ${destroyed} defending forces before the battle`,
        data: {
          attackerId: c,
          defenderId: planet.ownerId,
          assault: n,
          destroyed,
          visibleTo: [c, ...(planet.ownerId ? [planet.ownerId] : [])],
        },
      });
    }
  },
  endOfRound(ctx) {
    const s = ctx.scratch.assault as AssaultScratch | undefined;
    if (!s) return;
    for (const [planetId, byPlayer] of Object.entries(s.byPlanet)) {
      for (const [pId, n] of Object.entries(byPlayer)) {
        if (n <= 0 || s.used.has(`${planetId}|${pId}`)) continue;
        const fleet = s.fromFleet.has(`${planetId}|${pId}`);
        ctx.events.push({
          type: "ASSAULT_WASTED",
          round: ctx.round,
          playerId: pId,
          planetId,
          description: fleet
            ? `${ctx.playerName(pId)}'s fleet assault on ${ctx.planetName(planetId)} was wasted: no defenders to fight there`
            : `${ctx.playerName(pId)}'s assault on ${ctx.planetName(planetId)} was wasted: no battle there this round`,
          data: { assault: n },
        });
      }
    }
  },
};

/** Attacking units a Blockade needs on the planet (DDR-011). */
export const BLOCKADE_MIN_UNITS = 3;

interface BlockadeScratch {
  /** `${planetId}|${playerId}` → rounds of the play */
  played: Map<string, number>;
  /** Plays whose player attacked the planet with BLOCKADE_MIN_UNITS or more this round */
  fought: Set<string>;
}

/**
 * Blockade N (DDR-011): played on a planet that is not the player's. If the player attacks it this
 * round with at least BLOCKADE_MIN_UNITS units and the planet is not theirs after the battles (the
 * attack failed), the planet produces nothing for the next N rounds. Wasted otherwise; nothing
 * happens when the attack took the planet.
 */
const blockade: KeywordHandler = {
  id: "blockade",
  label: "Blockade",
  how: (n) =>
    `Attack a planet with at least ${BLOCKADE_MIN_UNITS} units this round: if the attack fails, the planet produces nothing for the next ${n === 1 ? "round" : `${n} rounds`}.`,
  target: "attackPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Blockade needs a target planet";
    if (t.ownerId === ctx.playerId) return "Blockade cannot target an own planet";
    return null;
  },
  onPlay(ctx, n, play, target) {
    const s = (ctx.scratch.blockade ??= { played: new Map<string, number>(), fought: new Set<string>() }) as BlockadeScratch;
    const key = `${target!}|${play.playerId}`;
    s.played.set(key, Math.max(n, s.played.get(key) ?? 0));
  },
  preBattle(ctx, planet, colours, attackers) {
    const s = ctx.scratch.blockade as BlockadeScratch | undefined;
    if (!s) return;
    for (const c of colours) {
      if ((attackers?.[c] ?? 0) >= BLOCKADE_MIN_UNITS && s.played.has(`${planet.id}|${c}`)) s.fought.add(`${planet.id}|${c}`);
    }
  },
  endOfRound(ctx, planets) {
    const s = ctx.scratch.blockade as BlockadeScratch | undefined;
    if (!s) return;
    for (const [key, n] of [...s.played.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const [planetId, pId] = key.split("|") as [string, string];
      const planet = planets[planetId];
      if (!planet || planet.ownerId === pId) continue;
      if (s.fought.has(key) && planet.ownerId !== null) {
        // `planets` are next round's planets: the block starts with the next round
        const p = planet as Planet;
        p.productionBlockedUntilRound = Math.max(p.productionBlockedUntilRound ?? 0, ctx.round + n);
        ctx.events.push({
          type: "BLOCKADE",
          round: ctx.round,
          playerId: pId,
          planetId,
          description: `${ctx.playerName(pId)}'s blockade stops production on ${planet.name} next ${n === 1 ? "round" : `${n} rounds`}`,
          data: { rounds: n, defenderId: planet.ownerId, visibleTo: [pId, planet.ownerId] },
        });
      } else if (!s.fought.has(key)) {
        ctx.events.push({
          type: "BLOCKADE_WASTED",
          round: ctx.round,
          playerId: pId,
          planetId,
          description: `${ctx.playerName(pId)}'s blockade of ${ctx.planetName(planetId)} was wasted: no attack of ${BLOCKADE_MIN_UNITS}+ units there this round`,
          data: { rounds: n },
        });
      }
    }
  },
};

interface DecoderScratch {
  /** `${planetId}|${playerId}` of the plays */
  played: Set<string>;
  used: Set<string>;
}

/**
 * Decoder (DDR-012 §5): a Scan from the target planet in the same round also shows the owners of
 * the scanned planets (Deep Space). Wasted without a Scan there.
 */
const decoder: KeywordHandler = {
  id: "decoder",
  label: "Decoder",
  how: () => "A Scan from this planet this round also shows who owns the scanned planets (Deep Space); wasted without a Scan there.",
  target: "ownPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t || t.ownerId !== ctx.playerId) return "Decoder needs an own planet as target";
    return null;
  },
  onPlay(ctx, _n, play, target) {
    const s = (ctx.scratch.decoder ??= { played: new Set<string>(), used: new Set<string>() }) as DecoderScratch;
    s.played.add(`${target!}|${play.playerId}`);
  },
  scanShowsOwner(ctx, planetId, playerId) {
    const s = ctx.scratch.decoder as DecoderScratch | undefined;
    const key = `${planetId}|${playerId}`;
    if (!s?.played.has(key)) return false;
    s.used.add(key);
    return true;
  },
  endOfRound(ctx) {
    const s = ctx.scratch.decoder as DecoderScratch | undefined;
    if (!s) return;
    for (const key of [...s.played].sort()) {
      if (s.used.has(key)) continue;
      const [planetId, pId] = key.split("|") as [string, string];
      ctx.events.push({
        type: "DECODER_WASTED",
        round: ctx.round,
        playerId: pId,
        planetId,
        description: `${ctx.playerName(pId)}'s decoder on ${ctx.planetName(planetId)} was wasted: no scan from there this round`,
      });
    }
  },
};

/** Credits N (DDR-004 §4): to the bank; they pay for buys in the same round. */
const credits: KeywordHandler = {
  id: "credits",
  label: "Credits",
  how: (n) => `+${n} Credits to your bank; they pay for buys this round already.`,
  book(ctx, n) {
    ctx.credits += n;
  },
  onPlay(ctx, n, play) {
    const pc = ctx.cards[play.playerId];
    if (pc) pc.bank += n;
  },
};

/** Owned planets of the validating player at the start of the round (Tax). */
function ownedAtStart(ctx: ValidateContext): number {
  return Object.values(ctx.state.planets).filter((p) => p.ownerId === ctx.playerId).length;
}

/**
 * Tax N (Tax Office, DDR-010 §10): +1 Credit per N planets the player owns at the start of the
 * round, to the bank like Credits.
 */
const tax: KeywordHandler = {
  id: "tax",
  label: "Tax",
  how: (n) => `+1 Credit per ${n} planets you own at the start of the round; they pay for buys this round already.`,
  book(ctx, n) {
    ctx.credits += Math.floor(ownedAtStart(ctx) / n);
  },
  onPlay(ctx, n, play) {
    const pc = ctx.cards[play.playerId];
    if (pc) pc.bank += Math.floor((ctx.ownedPlanets?.[play.playerId] ?? 0) / n);
  },
};

/**
 * Vault N (DDR-010 §10): with `creditsExpire`, up to N Credits left after this round's buys are
 * kept for the next round. Several Vaults add up. Without the option it does nothing.
 */
const vault: KeywordHandler = {
  id: "vault",
  label: "Vault",
  how: (n) => `Up to ${n} unspent Credits are kept for the next round instead of being lost (only while Credits expire).`,
  onPlay(ctx, n, play) {
    const kept = (ctx.scratch.vault ??= {}) as Record<string, number>;
    kept[play.playerId] = (kept[play.playerId] ?? 0) + n;
  },
};

/** Credits the Vault plays of this round keep from expiring, by player id (DDR-010 §10). */
export function vaultedCredits(ctx: Pick<RoundContext, "scratch">, playerId: string): number {
  return ((ctx.scratch.vault as Record<string, number> | undefined) ?? {})[playerId] ?? 0;
}

/**
 * Sabotage (DDR-010 §10): destroys the equipment of another player on the target planet (out of
 * the game), after every play of the round and before skirmishes and battles, so equipment
 * installed this round falls too. A planet without enemy equipment wastes the play; the check
 * never tells whether a hidden planet has any.
 */
const sabotage: KeywordHandler = {
  id: "sabotage",
  label: "Sabotage",
  how: () => "Destroys enemy equipment on a planet that is not yours before this round's battles (out of the game); wasted if there is none.",
  target: "otherPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Sabotage needs a planet";
    if (t.ownerId === ctx.playerId) return "Sabotage needs a planet that is not yours";
    return null;
  },
  onPlay(ctx, _n, play, target) {
    ((ctx.scratch.sabotage ??= []) as Array<{ playerId: string; planetId: string }>).push({ playerId: play.playerId, planetId: target! });
  },
  onLaunch(ctx) {
    for (const { playerId, planetId } of (ctx.scratch.sabotage as Array<{ playerId: string; planetId: string }> | undefined) ?? []) {
      const eq = ctx.equipment[planetId];
      if (!eq || eq.ownerId === playerId) {
        ctx.events.push({
          type: "SABOTAGE_WASTED",
          round: ctx.round,
          playerId,
          planetId,
          description: `${ctx.playerName(playerId)}'s sabotage on ${ctx.planetName(planetId)} found no enemy equipment`,
          data: { visibleTo: [playerId] },
        });
        continue;
      }
      delete ctx.equipment[planetId];
      ctx.events.push({
        type: "EQUIP_DESTROYED",
        round: ctx.round,
        playerId: eq.ownerId,
        planetId,
        description: `${ctx.playerName(playerId)} sabotaged ${ctx.playerName(eq.ownerId)}'s ${cardDef(eq.cardId)?.name ?? eq.cardId} on ${ctx.planetName(planetId)} (out of the game)`,
        data: { cardId: eq.cardId, reason: "sabotage", saboteurId: playerId, visibleTo: [eq.ownerId, playerId].sort() },
      });
    }
  },
};

/** Draw N (DDR-010 §3): N cards at once while planning; the play locks (instant.ts). */
const draw: KeywordHandler = {
  id: "draw",
  label: "Draw",
  how: (n) => `Draw ${n} card${n === 1 ? "" : "s"} at once; the play cannot be undone.`,
  onPlay(ctx, n, play) {
    // A card's Draw acted when it was played (DDR-010 §3); only an Ally Draw comes at the refill
    if (play.locked) return;
    const pc = ctx.cards[play.playerId];
    if (pc) pc.extraDraw += n;
  },
};

/** Scrap 1 (DDR-004 §4): a card of the hand leaves the game. */
const scrap: KeywordHandler = {
  id: "scrap",
  label: "Scrap",
  how: () => "Another card of your hand leaves the game for good (thin your deck).",
  target: "handCard",
  check(ctx, _n, target) {
    if (!target || (ctx.handLeft.get(target) ?? 0) <= 0) return "Scrap needs another card from the hand";
    return null;
  },
  book(ctx, _n, target) {
    ctx.handLeft.set(target!, (ctx.handLeft.get(target!) ?? 0) - 1);
  },
  onPlay(ctx, _n, play, target) {
    const pc = ctx.cards[play.playerId];
    const i = pc?.hand.indexOf(target!) ?? -1;
    if (pc && i >= 0) pc.hand.splice(i, 1);
  },
};

/** Planets revealed by Recon and Scout this round, by player id. */
function revealScratch(ctx: RoundContext): Record<string, string[]> {
  return (ctx.scratch.reveal ??= {}) as Record<string, string[]>;
}

/** Reveal (Recon, DDR-009 §1): a planet that is not yours is seen live next round, like a Scan. */
const reveal: KeywordHandler = {
  id: "reveal",
  label: "Reveal",
  how: () => "Shows the units and owner of a planet that is not yours, live like a Scan.",
  target: "otherPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Reveal needs a planet";
    if (t.ownerId === ctx.playerId) return "Reveal needs a planet that is not yours";
    return null;
  },
  onPlay(ctx, _n, play, target) {
    (revealScratch(ctx)[play.playerId] ??= []).push(target!);
  },
  revealed: (ctx) => revealScratch(ctx),
};

/** Scout (Stealth's alternative, DDR-009 §1): a planet next to one of yours is seen live next round. */
const scout: KeywordHandler = {
  id: "scout",
  label: "Scout",
  how: () => "Shows the units and owner of one planet next to one of yours, live like a Scan.",
  target: "adjacentPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Scout needs a planet";
    const next = (ctx.state.routes ?? []).some(
      (r) => r.to === t.id && ctx.state.planets[r.from]?.ownerId === ctx.playerId
    );
    return next ? null : "Scout needs a planet next to one of yours";
  },
  onPlay(ctx, _n, play, target) {
    (revealScratch(ctx)[play.playerId] ??= []).push(target!);
  },
  // The Reveal handler hands out the shared list
};

/**
 * Stealth (DDR-009 §2): attaches to one of this round's Move orders. The fleet flies its normal
 * route and distance but takes part in no crossing-fleet skirmish; it fights at its destination.
 */
const stealth: KeywordHandler = {
  id: "stealth",
  label: "Stealth",
  how: () => "Attach to one of your Move orders this round: the fleet avoids fleet skirmishes on its route (it still fights at its destination).",
  target: "move",
  check(ctx, _n, target) {
    if (!target || !ctx.moves.has(target)) return "Stealth needs one of your Move orders of this round";
    if (ctx.stealthed.has(target)) return "That Move already has Stealth";
    return null;
  },
  book(ctx, _n, target) {
    ctx.stealthed.add(target!);
  },
  onPlay(ctx, _n, play, target) {
    ((ctx.scratch.stealth ??= []) as string[]).push(`${play.playerId}|${target}`);
  },
  onLaunch(ctx, fleets) {
    const marked = new Set((ctx.scratch.stealth as string[] | undefined) ?? []);
    if (marked.size === 0) return;
    for (const f of fleets) {
      if (marked.has(`${f.ownerId}|${moveKey(f.from, f.to)}`)) f.stealth = true;
    }
  },
};

/** Beacon equipment state while validating: the player's capital, if they hold it. */
function heldCapital(ctx: ValidateContext): string | null {
  const capital = capitalOf(ctx.state.players?.[ctx.playerId]);
  return capital && ctx.state.planets[capital]?.ownerId === ctx.playerId ? capital : null;
}

function beaconCheck(ctx: ValidateContext): string | null {
  if (ctx.state.beacons?.[ctx.playerId] || ctx.beaconPlayed) return "You already have an active Production Beacon (at most 1)";
  return null;
}

function placeBeacon(ctx: RoundContext, play: PlayCardOrder, mode: "capital" | "outpost", planetId: string): void {
  ctx.beacons[play.playerId] = { cardId: play.cardId, mode, planetId, roundsLeft: ctx.config.beaconRounds ?? 2 };
}

/**
 * End of round for the Production Beacons (DDR-009 §7): a Beacon whose planet changed owner leaves
 * at once; every other one loses a round and leaves at 0. Leaving = to the owner's discard pile.
 */
function settleBeacons(ctx: RoundContext, planets: Readonly<Record<string, Planet>>): void {
  for (const pId of Object.keys(ctx.beacons).sort()) {
    const b = ctx.beacons[pId]!;
    const lost = planets[b.planetId]?.ownerId !== pId;
    const next = { ...b, roundsLeft: b.roundsLeft - 1 };
    if (!lost && next.roundsLeft > 0) {
      ctx.beacons[pId] = next;
      continue;
    }
    delete ctx.beacons[pId];
    ctx.cards[pId]?.discard.push(b.cardId);
    ctx.events.push({
      type: "BEACON_REMOVED",
      round: ctx.round,
      playerId: pId,
      planetId: b.planetId,
      description: lost
        ? `${ctx.playerName(pId)}'s Production Beacon at ${ctx.planetName(b.planetId)} shut down: the planet was lost (to the discard pile)`
        : `${ctx.playerName(pId)}'s Production Beacon at ${ctx.planetName(b.planetId)} ran out (to the discard pile)`,
      data: { cardId: b.cardId, reason: lost ? "owner" : "rounds" },
    });
  }
}

/** Beacon, Capital Boost (DDR-009 §7): the capital's production network reaches further for a while. */
const beacon: KeywordHandler = {
  id: "beacon",
  label: "Capital Boost",
  how: () => "Equipment: your capital's production network reaches 2 route steps instead of 1 for 2 production rounds (at most 3 extra planets). One Beacon at a time.",
  keepsCard: true,
  check(ctx) {
    if (!heldCapital(ctx)) return "Capital Boost needs your capital";
    return beaconCheck(ctx);
  },
  book(ctx) {
    ctx.beaconPlayed = true;
  },
  onPlay(ctx, _n, play) {
    // Validation made sure the capital was held at the start of the round
    const capital = ctx.capitals[play.playerId];
    if (capital) placeBeacon(ctx, play, "capital", capital);
  },
  endOfRound: (ctx, planets) => settleBeacons(ctx, planets),
};

/** Beacon, Forward Outpost (DDR-009 §7): a temporary radius-1 network around another own planet. */
const outpost: KeywordHandler = {
  id: "outpost",
  label: "Forward Outpost",
  how: () => "Equipment: a temporary production network (radius 1) around one of your planets other than the capital, for 2 production rounds (at most 3 extra planets). One Beacon at a time.",
  target: "ownPlanet",
  keepsCard: true,
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t || t.ownerId !== ctx.playerId) return "Forward Outpost needs an own planet";
    if (t.id === capitalOf(ctx.state.players?.[ctx.playerId])) return "Forward Outpost needs a planet other than your capital";
    return beaconCheck(ctx);
  },
  book(ctx) {
    ctx.beaconPlayed = true;
  },
  onPlay(ctx, _n, play, target) {
    placeBeacon(ctx, play, "outpost", target!);
  },
};

/**
 * Equip (DDR-007 §1): the card lies on an own planet (at most one per planet) instead of going to
 * the discard pile. Its effect, lives and rounds live in equip.ts; this handler only forwards the
 * timing hooks to it.
 */
const equip: KeywordHandler = {
  id: "equip",
  label: "Equip",
  how: () => "Lies on one of your planets (at most 1 per planet); its lives take hits on the defender first. Back to your discard pile when its rounds or lives run out or the planet is lost.",
  target: "ownPlanet",
  keepsCard: true,
  check: (ctx, _n, target) => equipCheck(ctx, target),
  book(ctx, _n, target) {
    ctx.equipped.add(target!);
  },
  onPlay(ctx, _n, play, target) {
    placeEquipment(ctx, play, target!);
  },
  production: (ctx) => equipmentProduction(ctx),
  battle: (ctx, planet, colours) => equipmentBattleHooks(ctx, planet, colours),
  scanRadius: (ctx, planetId, playerId) => equipmentScanBonus(ctx, planetId, playerId),
  freeScans: (ctx) => equipmentScans(ctx),
  endOfRound: (ctx, planets) => settleEquipment(ctx, planets),
};

/**
 * Every keyword, in the order a card's targets are picked and its hooks run. The display name of
 * the Credits keyword comes from RESOURCE_NAME (cards.ts).
 */
export const KEYWORDS: readonly KeywordHandler[] = Object.freeze([
  gainActions,
  pay,
  produce,
  hire,
  assault,
  blockade,
  credits,
  tax,
  vault,
  draw,
  scrap,
  reveal,
  scout,
  stealth,
  decoder,
  sabotage,
  equip,
  beacon,
  outpost,
]);

/** The battle hooks of all keywords for one planet battle (only one keyword gives any today). */
export function keywordBattleHooks(ctx: RoundContext, planet: Planet, colours: readonly string[]): BattleHooks {
  const hooks: BattleHooks = {};
  for (const h of KEYWORDS) {
    const b = h.battle?.(ctx, planet, colours);
    if (!b) continue;
    if (b.defenderEdge) hooks.defenderEdge = true;
    if (b.absorbDefenderHits) {
      const before = hooks.absorbDefenderHits;
      const own = b.absorbDefenderHits;
      hooks.absorbDefenderHits = before ? (n) => own(before(n)) : own;
    }
  }
  return hooks;
}

export function keywordHandler(id: string): KeywordHandler | undefined {
  return KEYWORDS.find((k) => k.id === id);
}

/** The keywords of a card's effects in registry order, with their amounts. */
export function cardKeywords(effects: Readonly<Record<string, number | undefined>>): Array<{ handler: KeywordHandler; amount: number }> {
  const result: Array<{ handler: KeywordHandler; amount: number }> = [];
  for (const handler of KEYWORDS) {
    const amount = effects[handler.id] ?? 0;
    if (amount > 0) result.push({ handler, amount });
  }
  return result;
}
