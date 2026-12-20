import { describe, it, expect } from "vitest";
import { CLASSIC_RULES, DEFAULT_CONFIG, MODE_PRESETS, NEW_RULES } from "../config.js";
import { howToPlaySections } from "./howToPlay.js";

const text = (config?: Parameters<typeof howToPlaySections>[0]) =>
  howToPlaySections(config)
    .flatMap((s) => s.lines)
    .join("\n");

const TUNED = {
  maxRounds: 12,
  roundDurationSeconds: 90,
  actionsPerPlanet: 3,
  generateBonus: 4,
  scanRadius: 2,
  scanDuration: 5,
  passiveProduction: 2,
};

describe("howToPlaySections", () => {
  it("covers goal, round flow, orders, resolution and battles", () => {
    const titles = howToPlaySections().map((s) => s.title);
    expect(titles).toEqual(["Goal", "Each round", "Your orders", "Turn resolution", "Good to know"]);
  });

  it("stays short and easy to read, with and without a config", () => {
    const variants = [
      undefined,
      TUNED,
      { ...TUNED, ...NEW_RULES },
      { ...TUNED, ...CLASSIC_RULES },
      { ...TUNED, ...NEW_RULES, productionTiming: "beforeBattles" as const },
      { ...TUNED, ...NEW_RULES, productionTiming: "afterBattles" as const },
      { ...TUNED, ...CLASSIC_RULES, productionTiming: "beforeBattles" as const },
      { ...TUNED, actionsPerPlanet: 10, autoGenerate: "farthestFromHome" as const },
      ...Object.values(MODE_PRESETS).map((p) => ({ ...DEFAULT_CONFIG, ...TUNED, ...p })),
    ];
    for (const config of variants) {
      const sections = howToPlaySections(config);
      const lines = sections.flatMap((s) => s.lines);
      expect(lines.length).toBeLessThanOrEqual(15);
      expect(text(config).length).toBeLessThan(1400);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(120);
      for (const s of sections) expect(s.icon.length).toBeGreaterThan(0);
    }
  });

  it("explains the sector bonus only when it is on (DDR-006)", () => {
    expect(text({ ...DEFAULT_CONFIG, ...MODE_PRESETS.Sectors })).toContain("Own all planets of a named sector");
    expect(text({ ...DEFAULT_CONFIG })).not.toContain("named sector");
  });

  it("reflects the room's game config", () => {
    const out = text(TUNED);
    expect(out).toContain("after round 12");
    expect(out).toContain("90 seconds");
    expect(out).toContain("makes 2 forces per round");
    expect(out).toContain("3 actions per planet");
    expect(out).toContain("+4 extra forces");
    expect(out).toContain("within 2 jumps, live for 5 rounds");
  });

  it("explains the game modes instead of Generate and elimination (DDR-004, DDR-005)", () => {
    const deck = text({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Deck + Hill"] });
    expect(deck).toContain("Cards: tap twice or drag onto a planet");
    expect(deck).toContain("Cards: Ally with a same-colour card."); // DDR-010 §5
    expect(deck).not.toContain("Generate");
    expect(deck).toContain("10 points win");
    const limited = text({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Limited Moves"] });
    expect(limited).toContain("You get 3 actions per round");
    // DDR-010 §2: the Command Deck's base + planets budget
    expect(deck).toContain("You get 3 actions + 1 per 4 planets");
  });

  it("follows the experimental dice rules (DDR-008)", () => {
    expect(text({ ...DEFAULT_CONFIG })).toContain("(at most 2 vs 1), one d6 roll each. A tie hits both or neither.");
    expect(text({ ...DEFAULT_CONFIG, duelMaxRatio: 3, duelTieRule: "defender" })).toContain("(at most 3 vs 1), one d6 roll each. A tie goes to the defender.");
    expect(text({ ...DEFAULT_CONFIG, combatModel: "risk", riskTieRule: "attacker" })).toContain("Ties go to the attacker.");
  });

  it("uses singular wording for 1", () => {
    const out = text({ ...TUNED, actionsPerPlanet: 1, scanRadius: 1, scanDuration: 1, passiveProduction: 1, generateBonus: 1 });
    expect(out).toContain("1 action per planet");
    expect(out).toContain("within 1 jump, live for 1 round");
    expect(out).toContain("makes 1 force per round");
    expect(out).toContain("+1 extra force on");
  });

  it("stays generic without a config, instead of guessing the defaults", () => {
    const out = text(null);
    expect(out).toBe(text());
    expect(out).toBe(text({}));
    expect(out).toContain("after the last round");
    expect(out).toContain("a time limit");
    expect(out).toContain("makes forces per round");
    expect(out).toContain("actions per planet");
    expect(out).toContain("Generate: extra forces on that planet");
    expect(out).toContain("within a few jumps, live for a few rounds");
    // No digits at all: nothing here may look like a game setting
    expect(out).not.toMatch(/\d/);
    for (const value of [DEFAULT_CONFIG.maxRounds, DEFAULT_CONFIG.roundDurationSeconds]) {
      expect(out).not.toContain(String(value));
    }
  });

  it("makes only the unknown values generic", () => {
    const out = text({ roundDurationSeconds: 45 });
    expect(out).toContain("45 seconds");
    expect(out).toContain("after the last round");
    expect(out).toContain("a few rounds");
  });

  it("treats unusable config values as unknown", () => {
    const out = text({ maxRounds: Number.NaN, generateBonus: "5" as unknown as number });
    expect(out).toBe(text());
  });

  it("explains the New rules only when the room uses them (DDR-003)", () => {
    const out = text({ ...TUNED, ...NEW_RULES, exchangesPerRound: 2, siegeBlocksPlanet: true });
    expect(out).toContain("1 vs 1 (at most 2 vs 1), one d6 roll each");
    expect(out).toContain("2 exchanges per round");
    expect(out).toContain("besieged: no production, Generate or Scan");
    expect(out).toContain("Enemy fleets that cross on a route fight in space first.");
    expect(text({ ...TUNED, ...CLASSIC_RULES, crossingFleets: "pass" })).not.toContain("fight in space");
    expect(text({ ...TUNED, ...NEW_RULES, siegeBlocksPlanet: false })).not.toContain("besieged:");
    expect(out).toContain("Retreat");
    expect(out).toContain("new conquests make nothing for 1 more round");
    expect(out).toContain("at most 1× per round");
    const classic = text({ ...TUNED, ...CLASSIC_RULES });
    expect(classic).toContain("Ties go to the defender");
    expect(classic).not.toContain("siege");
    expect(classic).not.toContain("×");
  });

  it("orders the turn resolution lines by the production timing (DDR-003 §8)", () => {
    const resolution = (c: Parameters<typeof howToPlaySections>[0]) =>
      howToPlaySections(c).find((s) => s.title === "Turn resolution")!.lines;
    const before = resolution({ ...TUNED, ...CLASSIC_RULES, productionTiming: "beforeBattles" });
    expect(before[0]).toMatch(/^First, production and Generate apply/);
    expect(before[0]).toContain("then reinforcements land");
    expect(before[1]).toMatch(/^Next, hostile fleets attack/);
    expect(before[2]).toContain("owner at round start");
    const after = resolution({ ...TUNED, ...CLASSIC_RULES, productionTiming: "afterBattles" });
    expect(after[0]).toMatch(/^First, reinforcements land/);
    expect(after[2]).toMatch(/^Finally, production and Generate apply/);
    expect(resolution(undefined)).toEqual(after);
  });

  it("says where unused actions go (DDR-003 §9)", () => {
    expect(text({ ...TUNED, autoGenerate: "farthestFromHome" })).toContain("Unused actions become Generate, farthest from home first.");
    expect(text({ ...TUNED, autoGenerate: "random" })).toContain("on random planets");
    expect(text({ ...TUNED, autoGenerate: "off" })).toContain("Unused actions are lost.");
    expect(text()).toContain("Unused actions are lost.");
  });

  it("explains the Command Deck's network, discard-all hand and Muster (DDR-009, DDR-010)", () => {
    const deck = text({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"], passiveProduction: 1 });
    expect(deck).toContain("Your capital and own planets within 1 step of it make 1 force per round");
    expect(deck).toContain("unplayed cards are discarded at the end of the round");
    expect(deck).toContain("Muster: 1 action, +1.");
    expect(deck).not.toContain("Generate:");
    expect(text({ ...DEFAULT_CONFIG, passiveProduction: 1, cardMode: "commandDeck", capitalProductionRadius: -1 })).toContain("Every planet you own makes");
    expect(text({ ...DEFAULT_CONFIG, passiveProduction: 1, cardMode: "commandDeck", capitalProductionRadius: 0 })).toContain("Only your capital makes");
    // No passive production by default (owner 2026-12-18)
    expect(text({ ...DEFAULT_CONFIG, ...MODE_PRESETS["Command Deck"] })).toContain("Planets make no forces on their own: Produce cards make them.");
    expect(text({ ...DEFAULT_CONFIG, passiveProduction: 0 })).toContain("Planets make no forces on their own: Generate makes them.");
    // Without cards the network does not apply
    expect(text({ ...DEFAULT_CONFIG, passiveProduction: 1 })).toContain("Every planet you own makes");
  });
});
