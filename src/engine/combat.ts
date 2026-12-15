import type { Rng } from "../utils/prng.js";

export interface CombatSide {
  playerId: string | null; // null for neutral garrison
  forces: number;
}

export interface CombatRoundLog {
  round: number;
  attackerDice: number[];
  defenderDice: number[];
  attackerLosses: number;
  defenderLosses: number;
  attackerForcesRemaining: number;
  defenderForcesRemaining: number;
}

/**
 * Hooks of a planet battle (DDR-007 §2, equip cards). The battle code calls them at fixed points
 * of every exchange and knows no single card.
 */
export interface BattleHooks {
  /**
   * After an exchange's dice, before its losses are applied: takes `hits` meant for the defending
   * units first (equipment lives) and returns the hits that still reach the defending units.
   */
  absorbDefenderHits?(hits: number): number;
  /**
   * Defender's edge (Laser Tower): in the Duel model a tie between an attacking and a defending
   * unit is a defender win; in the Risk model the defender rolls one extra die and drops the lowest.
   */
  defenderEdge?: boolean;
}

export interface BattleResult {
  winnerId: string | null;
  winnerSide: "attacker" | "defender";
  survivingForces: number;
  attackerLosses: number;
  defenderLosses: number;
  rounds: CombatRoundLog[];
}

/**
 * Resolves a battle between an attacking force and a defending force using Classic Risk Dice (DDR-002).
 *
 * Rules:
 * - Attacker rolls min(3, attackerForces) D6.
 * - Defender rolls min(2, defenderForces) D6.
 * - Dice are sorted descending.
 * - Compare highest attacker vs highest defender: attacker > defender ? defender loses 1 : attacker loses 1.
 * - If both rolled >= 2 dice, compare second-highest similarly (defender wins ties).
 * - Repeat until one side has 0 forces remaining.
 *
 * Guaranteed to terminate with exactly one side with forces > 0.
 */
export function resolveBattle(
  attacker: CombatSide,
  defender: CombatSide,
  rng: Pick<Rng, "rollDie">,
  hooks: BattleHooks = {}
): BattleResult {
  if (attacker.forces <= 0) {
    throw new RangeError("Attacker forces must be greater than 0");
  }
  if (defender.forces <= 0) {
    throw new RangeError("Defender forces must be greater than 0");
  }

  let currAttackerForces = attacker.forces;
  let currDefenderForces = defender.forces;
  const initialAttacker = attacker.forces;
  const initialDefender = defender.forces;
  const rounds: CombatRoundLog[] = [];
  let roundNum = 1;

  while (currAttackerForces > 0 && currDefenderForces > 0) {
    const roll = riskRoll(currAttackerForces, currDefenderForces, rng, hooks.defenderEdge ?? false);
    const { attackerDice, defenderDice } = roll;
    const roundAttackerLosses = roll.attackerLosses;
    const roundDefenderLosses = hooks.absorbDefenderHits ? hooks.absorbDefenderHits(roll.defenderLosses) : roll.defenderLosses;
    currAttackerForces -= roundAttackerLosses;
    currDefenderForces -= roundDefenderLosses;

    rounds.push({
      round: roundNum++,
      attackerDice,
      defenderDice,
      attackerLosses: roundAttackerLosses,
      defenderLosses: roundDefenderLosses,
      attackerForcesRemaining: currAttackerForces,
      defenderForcesRemaining: currDefenderForces,
    });
  }

  const attackerWon = currAttackerForces > 0;

  return {
    winnerSide: attackerWon ? "attacker" : "defender",
    winnerId: attackerWon ? attacker.playerId : defender.playerId,
    survivingForces: attackerWon ? currAttackerForces : currDefenderForces,
    attackerLosses: initialAttacker - currAttackerForces,
    defenderLosses: initialDefender - currDefenderForces,
    rounds,
  };
}

export interface RiskRollResult {
  attackerDice: number[];
  defenderDice: number[];
  attackerLosses: number;
  defenderLosses: number;
}

/**
 * One Risk roll (DDR-002): the attacker rolls min(3, forces) D6, the defender min(2, forces) D6,
 * the highest pairs are compared and the defender wins ties. Both sides must have forces > 0.
 * With `defenderEdge` (DDR-007 §3, Laser Tower) the defender rolls one extra die and drops the lowest.
 */
export function riskRoll(
  attackerForces: number,
  defenderForces: number,
  rng: Pick<Rng, "rollDie">,
  defenderEdge = false
): RiskRollResult {
  const numAttackerDice = Math.min(3, attackerForces);
  const numDefenderDice = Math.min(2, defenderForces);

  const attackerDice: number[] = [];
  for (let i = 0; i < numAttackerDice; i++) {
    attackerDice.push(rng.rollDie());
  }
  let defenderDice: number[] = [];
  for (let i = 0; i < numDefenderDice + (defenderEdge ? 1 : 0); i++) {
    defenderDice.push(rng.rollDie());
  }
  attackerDice.sort((a, b) => b - a);
  defenderDice.sort((a, b) => b - a);
  defenderDice = defenderDice.slice(0, numDefenderDice);

  let attackerLosses = 0;
  let defenderLosses = 0;
  const pairs = Math.min(numAttackerDice, numDefenderDice);
  for (let i = 0; i < pairs; i++) {
    if (attackerDice[i]! > defenderDice[i]!) {
      defenderLosses++;
    } else {
      attackerLosses++;
    }
  }
  return { attackerDice, defenderDice, attackerLosses, defenderLosses };
}
