import { describe, it, expect } from "vitest";
import { resolveBattle, type CombatSide } from "./combat.js";
import { createRng } from "../utils/prng.js";

describe("resolveBattle", () => {
  it("determines outcome deterministically with scripted dice rolls", () => {
    // Scripted RNG that returns predefined sequence
    function createScriptedRng(rolls: number[]) {
      let idx = 0;
      return {
        rollDie: () => {
          if (idx >= rolls.length) throw new Error("Out of scripted rolls");
          return rolls[idx++]!;
        },
      };
    }

    // Attacker (3 forces) rolls [6, 4, 1]
    // Defender (2 forces) rolls [5, 4]
    // 6 vs 5 => Defender loses 1
    // 4 vs 4 => Tie goes to defender => Attacker loses 1
    // Remaining: Attacker 2, Defender 1
    //
    // Round 2:
    // Attacker (2 forces) rolls [3, 2]
    // Defender (1 force) rolls [2]
    // 3 vs 2 => Defender loses 1 (Defender hits 0)
    // Surviving: Attacker with 2 forces.
    const scriptedRng = createScriptedRng([6, 4, 1, 5, 4, 3, 2, 2]);

    const attacker: CombatSide = { playerId: "p1", forces: 3 };
    const defender: CombatSide = { playerId: "p2", forces: 2 };

    const result = resolveBattle(attacker, defender, scriptedRng);

    expect(result.winnerSide).toBe("attacker");
    expect(result.winnerId).toBe("p1");
    expect(result.survivingForces).toBe(2);
    expect(result.attackerLosses).toBe(1);
    expect(result.defenderLosses).toBe(2);
    expect(result.rounds).toHaveLength(2);
    expect(result.rounds[0]!.attackerLosses).toBe(1);
    expect(result.rounds[0]!.defenderLosses).toBe(1);
    expect(result.rounds[1]!.attackerLosses).toBe(0);
    expect(result.rounds[1]!.defenderLosses).toBe(1);
  });

  it("handles defender victory when attacker is eliminated", () => {
    // Attacker 1 force rolls [3]
    // Defender 1 force rolls [3] (tie => defender wins)
    const scriptedRng = {
      rolls: [3, 3],
      idx: 0,
      rollDie() {
        return this.rolls[this.idx++]!;
      },
    };

    const attacker: CombatSide = { playerId: "p1", forces: 1 };
    const defender: CombatSide = { playerId: null, forces: 1 }; // neutral

    const result = resolveBattle(attacker, defender, scriptedRng);

    expect(result.winnerSide).toBe("defender");
    expect(result.winnerId).toBeNull();
    expect(result.survivingForces).toBe(1);
    expect(result.attackerLosses).toBe(1);
    expect(result.defenderLosses).toBe(0);
  });

  it("caps attacker dice at 3 and defender at 2 even with large armies", () => {
    let attackerRollsCount = 0;
    let defenderRollsCount = 0;

    // Custom RNG counting calls
    const countingRng = {
      step: 0,
      rollDie() {
        this.step++;
        // alternate: attacker gets 6, defender gets 1
        return (this.step % 2 === 1) ? 6 : 1;
      },
    };

    const attacker: CombatSide = { playerId: "p1", forces: 100 };
    const defender: CombatSide = { playerId: "p2", forces: 2 };

    const result = resolveBattle(attacker, defender, countingRng);

    expect(result.winnerSide).toBe("attacker");
    expect(result.defenderLosses).toBe(2);
    // Each round rolled min(3, 100)=3 attacker dice and min(2, 2)=2 defender dice
    expect(result.rounds[0]!.attackerDice).toHaveLength(3);
    expect(result.rounds[0]!.defenderDice).toHaveLength(2);
  });

  it("terminates deterministically over 100 random battles with PRNG", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng1 = createRng(seed);
      const rng2 = createRng(seed);

      const attacker: CombatSide = { playerId: "p1", forces: 15 };
      const defender: CombatSide = { playerId: "p2", forces: 10 };

      const res1 = resolveBattle(attacker, defender, rng1);
      const res2 = resolveBattle(attacker, defender, rng2);

      expect(res1).toEqual(res2);
      expect(res1.survivingForces).toBeGreaterThan(0);
      expect(res1.attackerLosses + (res1.winnerSide === "attacker" ? res1.survivingForces : 0)).toBe(15);
      expect(res1.defenderLosses + (res1.winnerSide === "defender" ? res1.survivingForces : 0)).toBe(10);
    }
  });

  it("throws when forces are <= 0", () => {
    const rng = createRng(1);
    expect(() => resolveBattle({ playerId: "p1", forces: 0 }, { playerId: "p2", forces: 5 }, rng)).toThrow();
    expect(() => resolveBattle({ playerId: "p1", forces: 5 }, { playerId: "p2", forces: 0 }, rng)).toThrow();
  });
});
