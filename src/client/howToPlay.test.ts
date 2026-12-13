import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG } from "../config.js";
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
    for (const config of [undefined, TUNED]) {
      const sections = howToPlaySections(config);
      const lines = sections.flatMap((s) => s.lines);
      expect(lines.length).toBeLessThanOrEqual(15);
      expect(text(config).length).toBeLessThan(1400);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(120);
      for (const s of sections) expect(s.icon.length).toBeGreaterThan(0);
    }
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
});
