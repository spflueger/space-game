import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG } from "../config.js";
import { howToPlaySections } from "./howToPlay.js";

const text = (config?: Parameters<typeof howToPlaySections>[0]) =>
  howToPlaySections(config)
    .flatMap((s) => s.lines)
    .join("\n");

describe("howToPlaySections", () => {
  it("covers goal, round flow, orders and battles", () => {
    const titles = howToPlaySections().map((s) => s.title);
    expect(titles).toEqual(["Goal", "Each round", "Your orders", "Good to know"]);
  });

  it("stays short and easy to read", () => {
    const sections = howToPlaySections();
    const lines = sections.flatMap((s) => s.lines);
    expect(lines.length).toBeLessThanOrEqual(12);
    expect(text().length).toBeLessThan(1100);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(120);
    for (const s of sections) expect(s.icon.length).toBeGreaterThan(0);
  });

  it("falls back to the default config when none is loaded", () => {
    expect(text(null)).toBe(text());
    expect(text(undefined)).toBe(text({}));
    expect(text()).toContain(`round ${DEFAULT_CONFIG.maxRounds}`);
    expect(text()).toContain(`${DEFAULT_CONFIG.roundDurationSeconds} seconds`);
    expect(text()).toContain(`+${DEFAULT_CONFIG.generateBonus} extra forces`);
  });

  it("reflects the tuned game config", () => {
    const out = text({
      maxRounds: 12,
      roundDurationSeconds: 90,
      actionsPerPlanet: 3,
      generateBonus: 4,
      scanRadius: 2,
      scanDuration: 5,
      passiveProduction: 2,
    });
    expect(out).toContain("after round 12");
    expect(out).toContain("90 seconds");
    expect(out).toContain("3 actions per planet");
    expect(out).toContain("+4 extra forces");
    expect(out).toContain("within 2 jumps, for 5 rounds");
    expect(out).toContain("makes 2 forces per round");
  });

  it("uses singular wording for 1", () => {
    const out = text({ actionsPerPlanet: 1, scanRadius: 1, scanDuration: 1, passiveProduction: 1 });
    expect(out).toContain("1 action per planet");
    expect(out).toContain("within 1 jump, for 1 round");
    expect(out).toContain("makes 1 force per round");
  });

  it("ignores unusable config values", () => {
    const out = text({ maxRounds: Number.NaN, generateBonus: "5" as unknown as number });
    expect(out).toBe(text());
  });
});
