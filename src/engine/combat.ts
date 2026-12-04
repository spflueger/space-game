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
  rng: Pick<Rng, "rollDie">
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
    const numAttackerDice = Math.min(3, currAttackerForces);
    const numDefenderDice = Math.min(2, currDefenderForces);

    const attackerDice: number[] = [];
    for (let i = 0; i < numAttackerDice; i++) {
      attackerDice.push(rng.rollDie());
    }

    const defenderDice: number[] = [];
    for (let i = 0; i < numDefenderDice; i++) {
      defenderDice.push(rng.rollDie());
    }

    attackerDice.sort((a, b) => b - a);
    defenderDice.sort((a, b) => b - a);

    let roundAttackerLosses = 0;
    let roundDefenderLosses = 0;

    // Highest die comparison
    if (attackerDice[0]! > defenderDice[0]!) {
      roundDefenderLosses++;
      currDefenderForces--;
    } else {
      roundAttackerLosses++;
      currAttackerForces--;
    }

    // Second highest die comparison (only if both had at least 2 dice)
    if (
      numAttackerDice >= 2 &&
      numDefenderDice >= 2 &&
      currAttackerForces > 0 &&
      currDefenderForces > 0
    ) {
      if (attackerDice[1]! > defenderDice[1]!) {
        roundDefenderLosses++;
        currDefenderForces--;
      } else {
        roundAttackerLosses++;
        currAttackerForces--;
      }
    }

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
