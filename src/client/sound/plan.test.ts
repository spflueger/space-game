import { describe, it, expect } from "vitest";
import type { TurnEvent } from "../../types.js";
import { buildRoundSoundPlan, MAX_BOOM_SIZE, MAX_LASER_SHOTS, SOUND_TIMES } from "./plan.js";
import { SOUND_REVERB, SOUND_VARIANTS, SOUNDS, type SoundKind } from "./variants.js";
import { SoundEngine } from "./engine.js";

const ev = (type: string, playerId: string | undefined, data: Record<string, unknown> = {}, round = 3): TurnEvent => ({
  type,
  round,
  playerId,
  planetId: "p",
  description: type,
  data,
});
const kinds = (cues: { kind: SoundKind }[]) => cues.map((c) => c.kind);

describe("round sound plan (T101)", () => {
  it("plays one sound per kind however many events there are", () => {
    const events = [
      ...Array.from({ length: 5 }, () => ev("GENERATE_APPLIED", "me")),
      ev("GENERATE_APPLIED", "me", { auto: true }),
      ev("SCAN_PERFORMED", "me"),
      ev("SCAN_PERFORMED", "me"),
      ev("FLEET_DEPARTED", "me"),
      ev("FLEET_DEPARTED", "me"),
    ];
    const plan = buildRoundSoundPlan(events, 3, "me");
    expect(kinds(plan)).toEqual(["launch", "production", "scan", "bell"]);
  });

  it("plays the scan's other variant for a Deep Space Survey, after the scan (DDR-012)", () => {
    const plan = buildRoundSoundPlan([ev("SURVEY", "me"), ev("SCAN_PERFORMED", "me"), ev("SURVEY", "them")], 3, "me");
    expect(kinds(plan)).toEqual(["scan", "survey", "bell"]);
    expect(SOUND_VARIANTS.survey).not.toBe(SOUND_VARIANTS.scan);
    expect(SOUNDS.survey).toBe(SOUNDS.scan);
  });

  it("ignores other rounds and other players' own actions", () => {
    const events = [ev("GENERATE_APPLIED", "me", {}, 2), ev("GENERATE_APPLIED", "them"), ev("FLEET_DEPARTED", "them")];
    expect(kinds(buildRoundSoundPlan(events, 3, "me"))).toEqual(["bell"]);
  });

  it("scales one battle sound with the number of battles, capped", () => {
    const battle = (attackerId: string, defenderId: string, winnerSide = "defender") =>
      ev("BATTLE_RESOLVED", attackerId, { attackerId, defenderId, winnerSide });
    const one = buildRoundSoundPlan([battle("me", "x")], 3, "me");
    expect(kinds(one)).toEqual(["laser", "boom", "bell"]);
    const many = buildRoundSoundPlan(Array.from({ length: 9 }, () => battle("me", "x")), 3, "me");
    const lasers = many.filter((c) => c.kind === "laser");
    expect(lasers).toHaveLength(2);
    expect(lasers[0]!.n).toBe(MAX_LASER_SHOTS);
    expect(lasers[1]!.n).toBe(MAX_LASER_SHOTS - 1);
    const booms = many.filter((c) => c.kind === "boom");
    expect(booms).toHaveLength(2);
    for (const b of booms) expect(b.n!).toBeLessThanOrEqual(MAX_BOOM_SIZE);
    expect(one.find((c) => c.kind === "laser")!.n).toBe(3);
    expect(lasers[0]!.atMs).toBe(SOUND_TIMES.battle);
    // Battles between other players are not the viewer's
    expect(kinds(buildRoundSoundPlan([battle("a", "b")], 3, "me"))).toEqual(["bell"]);
  });

  it("plays one result by priority: captured > defended > lost", () => {
    const conquered = ev("PLANET_CONQUERED", "me", { previousOwnerId: "x" });
    const defended = ev("BATTLE_RESOLVED", "x", { attackerId: "x", defenderId: "me", winnerSide: "defender" });
    const lostPlanet = ev("PLANET_CONQUERED", "x", { previousOwnerId: "me" });
    const result = (events: TurnEvent[]) =>
      buildRoundSoundPlan(events, 3, "me").filter((c) => ["captured", "defended", "lost"].includes(c.kind));

    expect(result([lostPlanet, defended, conquered]).map((c) => c.kind)).toEqual(["captured"]);
    expect(result([lostPlanet, defended]).map((c) => c.kind)).toEqual(["defended"]);
    expect(result([lostPlanet, lostPlanet]).map((c) => c.kind)).toEqual(["lost"]);
    expect(result([ev("PLANET_NEUTRALIZED", undefined, { previousOwnerId: "me" })]).map((c) => c.kind)).toEqual(["lost"]);
    expect(result([lostPlanet])[0]!.atMs).toBe(SOUND_TIMES.result);
  });

  it("covers skirmishes, retreats and sieges the viewer is part of", () => {
    const events = [
      ev("SPACE_SKIRMISH", "x", { visibleTo: ["x", "me"] }),
      ev("RETREAT", "me", { visibleTo: ["me", "x"] }),
      ev("SIEGE_CONTINUES", "x", { ownerId: "x", visibleTo: ["x", "me"] }),
      ev("SIEGE_CONTINUES", "x", { ownerId: "x", visibleTo: ["x", "y"] }),
    ];
    expect(kinds(buildRoundSoundPlan(events, 3, "me"))).toEqual(["retreat", "skirmish", "siege", "bell"]);
  });

  it("ends with victory or defeat instead of the bell on game over", () => {
    expect(kinds(buildRoundSoundPlan([ev("GAME_OVER", undefined, { winnerId: "me" })], 3, "me"))).toEqual(["victory"]);
    expect(kinds(buildRoundSoundPlan([ev("GAME_OVER", undefined, { winnerId: "x" })], 3, "me"))).toEqual(["defeat"]);
    expect(kinds(buildRoundSoundPlan([ev("PLAYER_ELIMINATED", "me")], 3, "me"))).toEqual(["defeat"]);
  });

  it("has both variants and a reverb amount for every kind, and launch defaults to B", () => {
    for (const kind of Object.keys(SOUND_VARIANTS) as SoundKind[]) {
      expect(typeof SOUNDS[kind].A).toBe("function");
      expect(typeof SOUNDS[kind].B).toBe("function");
      expect(SOUND_REVERB[kind].A).toBeGreaterThanOrEqual(0);
      expect(SOUND_REVERB[kind].B).toBeGreaterThanOrEqual(0);
    }
    expect(SOUND_VARIANTS.launch).toBe("B");
    expect(SOUND_VARIANTS.production).toBe("A");
  });

  it("stays silent and never throws without Web Audio (tests, old browsers)", () => {
    const engine = new SoundEngine();
    expect(() => {
      engine.unlock();
      engine.setVolumes({ muted: false, master: 1, effects: 1, ui: 1, music: 1 });
      engine.setMusic("A");
      engine.setMusic("off");
      engine.playPlan([{ kind: "bell", atMs: 0 }]);
      engine.click();
    }).not.toThrow();
  });
});
