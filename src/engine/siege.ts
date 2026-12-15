import type { CombatModel } from "../config.js";
import type { Siege } from "../types.js";

export type { Siege } from "../types.js";
import type { Rng } from "../utils/prng.js";
import { riskRoll, type BattleHooks, type RiskOptions } from "./combat.js";

/** What happens when two duelling units roll the same (DDR-008 §1); "coin" = 50/50 both or neither die. */
export type DuelTieRule = "coin" | "defender" | "attacker" | "both" | "none";

/** Experimental Duel parameters (DDR-008 §1). Missing = today's rules (at most 2 v 1, coin ties). */
export interface DuelOptions {
  /** Each unit of the smaller side faces at most this many enemy units (1–5) */
  maxRatio?: number;
  tieRule?: DuelTieRule;
}

/** A duel's tie outcome: "big" / "single" = that side's unit dies, undefined = coin. */
export type DuelTie = "big" | "single" | "both" | "none";

/**
 * The tie outcome of a duel for a tie rule, given whether the big side (more dice) is the
 * attacker. The defender's edge (DDR-007 §3) overrides the rule: ties go to the defender.
 */
export function duelTie(rule: DuelTieRule | undefined, bigIsAttacker: boolean, defenderEdge = false): DuelTie | undefined {
  const r = defenderEdge ? "defender" : (rule ?? "coin");
  if (r === "coin") return undefined;
  if (r === "both" || r === "none") return r;
  // "defender": the attacking unit dies; "attacker": the defending unit dies
  const attackerDies = r === "defender";
  return attackerDies === bigIsAttacker ? "big" : "single";
}

/**
 * Planet battles with the DDR-003 options: the Duel model, sieges (a limited number of exchanges
 * per round, after which a planet stays contested) and several attackers on one planet.
 * Pure helpers: they mutate only the objects handed to them and use the seeded rng only.
 */

export interface BattleOptions {
  combatModel: CombatModel;
  dieSides: number;
  /** 0 = fight to the end */
  exchangesPerRound: number;
  /** Equipment of the planet (DDR-007 §2–§3): hits it takes first, the defender's edge */
  hooks?: BattleHooks;
  /** Experimental Duel rules (DDR-008 §1) */
  duel?: DuelOptions;
  /** Experimental Risk rules (DDR-008 §2) */
  risk?: RiskOptions;
}

type BattleRng = Pick<Rng, "next" | "int" | "rollDie">;

export interface PlanetBattleInput {
  /** Planet owner at the start of the battle (null = neutral) */
  ownerId: string | null;
  /** Defending units */
  defenders: number;
  /** Siege carried over from earlier rounds (already including this round's arrivals), mutated */
  siege: Siege;
}

export interface ColourResult {
  /** Units of this colour at the start of the battle */
  startForces: number;
  losses: number;
  /** Defending units this colour destroyed */
  defenderKills: number;
  /** Took part in at least one exchange */
  fought: boolean;
}

export interface PlanetBattleResult {
  /** Owner after the battle (null when neutralized or still neutral) */
  ownerId: string | null;
  defenders: number;
  defenderLosses: number;
  exchanges: number;
  /** The colour that conquered the planet this round, if any */
  conquerorId: string | null;
  /** The planet had defenders and an owner, and became neutral because 2+ attacker colours remain */
  neutralized: boolean;
  /** Still contested after this round: the siege continues */
  contested: boolean;
  /** Defenders and attackers were wiped out in the same exchange (defender keeps the planet) */
  mutualWipe: boolean;
  /** An undefended planet taken without any exchange */
  occupiedUndefended: boolean;
  byColour: Record<string, ColourResult>;
}

/** Highest of `n` rolls of a d`sides`. */
function bestRoll(n: number, sides: number, rng: BattleRng): number {
  let best = 0;
  for (let i = 0; i < n; i++) best = Math.max(best, rng.int(1, sides));
  return best;
}

/**
 * One duel (DDR-003 §3): `bigDice` rolls on one side (1 or more, the best counts) against a
 * single roll. The higher roll destroys one enemy unit; a tie is 50/50 both die or neither, unless
 * `tie` fixes it (DDR-007 §3, DDR-008 §1): "big" / "single" = only that side's unit dies, "both",
 * "none". Returns the losses of the big side and the single side.
 */
export function duel(
  bigDice: number,
  sides: number,
  rng: BattleRng,
  tie?: DuelTie
): { bigLoss: number; singleLoss: number } {
  const big = bestRoll(bigDice, sides, rng);
  const single = rng.int(1, sides);
  if (big > single) return { bigLoss: 0, singleLoss: 1 };
  if (single > big) return { bigLoss: 1, singleLoss: 0 };
  if (tie === "big") return { bigLoss: 1, singleLoss: 0 };
  if (tie === "single") return { bigLoss: 0, singleLoss: 1 };
  if (tie === "both") return { bigLoss: 1, singleLoss: 1 };
  if (tie === "none") return { bigLoss: 0, singleLoss: 0 };
  return rng.next() < 0.5 ? { bigLoss: 1, singleLoss: 1 } : { bigLoss: 0, singleLoss: 0 };
}

/**
 * One parallel Duel exchange between two sides (DDR-003 §3, DDR-008 §1): every unit of the smaller
 * side fights one duel; while the other side has more units, a duel can take up to `maxRatio`
 * enemy units (default 2). used = min(big, maxRatio × small) units of the big side are spread
 * round-robin: each duel gets floor(used / small) dice, the first used % small duels one more.
 * Excess units idle. Losses are applied after all duels. With maxRatio 2 this is exactly the
 * original rule (the first big − small duels 2 v 1, the rest 1 v 1).
 */
export function duelExchange(
  attackers: number,
  defenders: number,
  sides: number,
  rng: BattleRng,
  defenderEdge = false,
  options: DuelOptions = {}
): { attackerLosses: number; defenderLosses: number } {
  const attackerIsSmall = attackers <= defenders;
  const small = Math.min(attackers, defenders);
  const big = Math.max(attackers, defenders);
  if (small <= 0) return { attackerLosses: 0, defenderLosses: 0 };
  const used = Math.min(big, (options.maxRatio ?? 2) * small);
  const base = Math.floor(used / small);
  const extra = used % small;
  const tie = duelTie(options.tieRule, !attackerIsSmall, defenderEdge);
  let smallLosses = 0;
  let bigLosses = 0;
  for (let k = 0; k < small; k++) {
    const { bigLoss, singleLoss } = duel(base + (k < extra ? 1 : 0), sides, rng, tie);
    bigLosses += bigLoss;
    smallLosses += singleLoss;
  }
  return attackerIsSmall
    ? { attackerLosses: smallLosses, defenderLosses: bigLosses }
    : { attackerLosses: bigLosses, defenderLosses: smallLosses };
}

/** Attacker units in turn order: one unit per colour in rotation, starting with `order[0]`. */
function interleave(order: string[], counts: Record<string, number>): string[] {
  const left: Record<string, number> = {};
  for (const c of order) left[c] = counts[c] ?? 0;
  const units: string[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const c of order) {
      if (left[c]! > 0) {
        units.push(c);
        left[c]!--;
        added = true;
      }
    }
  }
  return units;
}

/** Colours with units, in rotation order starting at `siege.nextStart`. */
function turnOrder(siege: Siege): string[] {
  const n = siege.rotation.length;
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    const c = siege.rotation[(siege.nextStart + i) % n]!;
    if ((siege.landed[c] ?? 0) > 0) order.push(c);
  }
  return order;
}

/** Advances the start colour to the colour after `startColour`. */
function advanceStart(siege: Siege, startColour: string): void {
  const idx = siege.rotation.indexOf(startColour);
  siege.nextStart = siege.rotation.length > 0 ? (idx + 1) % siege.rotation.length : 0;
}

/**
 * Adds colours that are new to the siege to its rotation. A rotation drawn for the first time is
 * shuffled with the rng (random start colour, DDR-003 §5).
 */
export function updateRotation(siege: Siege, rng: BattleRng): void {
  const colours = Object.keys(siege.landed).filter((c) => (siege.landed[c] ?? 0) > 0).sort();
  const missing = colours.filter((c) => !siege.rotation.includes(c));
  if (missing.length === 0) return;
  if (siege.rotation.length === 0 && missing.length > 1) {
    // Fisher-Yates with the seeded rng
    for (let i = missing.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [missing[i], missing[j]] = [missing[j]!, missing[i]!];
    }
  }
  siege.rotation.push(...missing);
}

/**
 * Resolves the battle on one planet for this round (DDR-003 §3–§5).
 * Mutates `input.siege.landed`, `rotation` and `nextStart`.
 */
export function resolvePlanetBattle(
  input: PlanetBattleInput,
  options: BattleOptions,
  rng: BattleRng
): PlanetBattleResult {
  const siege = input.siege;
  updateRotation(siege, rng);
  let ownerId = input.ownerId;
  let defenders = input.defenders;
  const startDefenders = defenders;
  const limit = options.exchangesPerRound > 0 ? options.exchangesPerRound : Infinity;
  const edge = options.hooks?.defenderEdge ?? false;
  /** Equipment takes the hits on the defender first (DDR-007 §2) */
  const absorb = (hits: number): number => (options.hooks?.absorbDefenderHits ? options.hooks.absorbDefenderHits(hits) : hits);

  const byColour: Record<string, ColourResult> = {};
  for (const [c, n] of Object.entries(siege.landed)) {
    if (n > 0) byColour[c] = { startForces: n, losses: 0, defenderKills: 0, fought: false };
  }

  let exchanges = 0;
  let conquerorId: string | null = null;
  let neutralized = false;
  let mutualWipe = false;
  let occupiedUndefended = false;

  const loseUnits = (colour: string, n: number): void => {
    siege.landed[colour] = (siege.landed[colour] ?? 0) - n;
    byColour[colour]!.losses += n;
  };

  for (;;) {
    const order = turnOrder(siege);
    if (order.length === 0) break;

    if (defenders <= 0) {
      if (order.length === 1) {
        // The last colour standing takes the planet with its landed units
        conquerorId = order[0]!;
        occupiedUndefended = exchanges === 0 && startDefenders === 0;
        break;
      }
      if (ownerId !== null) {
        // Two or more colours remain on a planet without defenders: it belongs to nobody (Q38)
        ownerId = null;
        neutralized = true;
      }
      if (exchanges >= limit) break;
      attackersOnlyExchange(order, siege, byColour, options.dieSides, rng, loseUnits);
      advanceStart(siege, order[0]!);
      exchanges++;
      continue;
    }

    if (exchanges >= limit) break;

    if (order.length === 1) {
      const colour = order[0]!;
      const attackers = siege.landed[colour]!;
      const res =
        options.combatModel === "duel"
          ? duelExchange(attackers, defenders, options.dieSides, rng, edge, options.duel)
          : riskRoll(attackers, defenders, rng, edge, options.risk);
      const defenderLosses = absorb(res.defenderLosses);
      loseUnits(colour, res.attackerLosses);
      byColour[colour]!.defenderKills += defenderLosses;
      byColour[colour]!.fought = true;
      defenders -= defenderLosses;
    } else if (options.combatModel === "duel") {
      // Several attackers: each defending unit fights one 1v1 duel, colours in turn (DDR-003 §5)
      const units = interleave(order, siege.landed);
      const duels = Math.min(defenders, units.length);
      const losses: Record<string, number> = {};
      let defenderLosses = 0;
      for (let i = 0; i < duels; i++) {
        const colour = units[i]!;
        const { bigLoss, singleLoss: hit } = duel(1, options.dieSides, rng, duelTie(options.duel?.tieRule, true, edge));
        // bigLoss = attacker unit, singleLoss = defending unit (1v1); equipment takes the hit first
        const singleLoss = hit > 0 ? absorb(hit) : 0;
        losses[colour] = (losses[colour] ?? 0) + bigLoss;
        defenderLosses += singleLoss;
        byColour[colour]!.defenderKills += singleLoss;
        byColour[colour]!.fought = true;
      }
      for (const [c, n] of Object.entries(losses)) loseUnits(c, n);
      defenders -= defenderLosses;
    } else {
      // Several attackers, Risk model: one roll per colour, in turn
      for (const colour of order) {
        const attackers = siege.landed[colour] ?? 0;
        if (defenders <= 0 || attackers <= 0) continue;
        const res = riskRoll(attackers, defenders, rng, edge, options.risk);
        const defenderLosses = absorb(res.defenderLosses);
        loseUnits(colour, res.attackerLosses);
        byColour[colour]!.defenderKills += defenderLosses;
        byColour[colour]!.fought = true;
        defenders -= defenderLosses;
      }
    }
    advanceStart(siege, order[0]!);
    exchanges++;

    if (defenders <= 0 && turnOrder(siege).length === 0) {
      mutualWipe = true;
      break;
    }
  }

  const defendersLeft = Math.max(0, defenders);
  const remaining = turnOrder(siege);
  if (conquerorId === null && defenders <= 0 && remaining.length === 1) {
    conquerorId = remaining[0]!;
  }
  if (conquerorId !== null) {
    ownerId = conquerorId;
    defenders = siege.landed[conquerorId] ?? 0;
    siege.landed = {};
  }
  for (const c of Object.keys(siege.landed)) {
    if ((siege.landed[c] ?? 0) <= 0) delete siege.landed[c];
  }
  siege.rotation = siege.rotation.filter((c) => (siege.landed[c] ?? 0) > 0);
  if (siege.nextStart >= siege.rotation.length) siege.nextStart = 0;

  const contested = Object.keys(siege.landed).length > 0;
  return {
    ownerId,
    defenders: Math.max(0, defenders),
    defenderLosses: startDefenders - defendersLeft,
    exchanges,
    conquerorId,
    neutralized,
    contested,
    mutualWipe,
    occupiedUndefended,
    byColour,
  };
}

/**
 * Two or more attacker colours on a planet without defenders fight each other (assumption in
 * DDR-003 §5): units in turn order are paired 1v1 across colours, always with the Duel rules.
 */
function attackersOnlyExchange(
  order: string[],
  siege: Siege,
  byColour: Record<string, ColourResult>,
  sides: number,
  rng: BattleRng,
  loseUnits: (colour: string, n: number) => void
): void {
  const queue = interleave(order, siege.landed);
  const losses: Record<string, number> = {};
  while (queue.length > 1) {
    const a = queue.shift()!;
    const idx = queue.findIndex((c) => c !== a);
    if (idx === -1) break;
    const b = queue.splice(idx, 1)[0]!;
    const { bigLoss, singleLoss } = duel(1, sides, rng);
    losses[a] = (losses[a] ?? 0) + bigLoss;
    losses[b] = (losses[b] ?? 0) + singleLoss;
    byColour[a]!.fought = true;
    byColour[b]!.fought = true;
  }
  for (const [c, n] of Object.entries(losses)) loseUnits(c, n);
}
