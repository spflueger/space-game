import type { GameConfig } from "../config.js";

export interface HowToPlaySection {
  icon: string;
  title: string;
  /** One short sentence per line. */
  lines: string[];
}

type HowToPlayConfig = Partial<
  Pick<
    GameConfig,
    | "maxRounds"
    | "roundDurationSeconds"
    | "actionsPerPlanet"
    | "generateBonus"
    | "scanRadius"
    | "scanDuration"
    | "passiveProduction"
  >
>;

function plural(n: number, word: string): string {
  return n === 1 ? `${n} ${word}` : `${n} ${word}s`;
}

/**
 * The rules in a nutshell for players who have never seen the game. Canonical rules live in
 * the domain docs and the prototype spec, this is only the short player-facing version.
 *
 * Numbers come from the room's game config, because the host can tune them in the lobby. A
 * value that is not known (no room yet, config not loaded) is never guessed from the defaults:
 * that line is worded generically instead ("a time limit", "a few rounds").
 */
export function howToPlaySections(config?: HowToPlayConfig | null): HowToPlaySection[] {
  const known = (key: keyof HowToPlayConfig): number | null => {
    const value = config?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  /** `n` with its unit (`3 actions`) when known, otherwise the generic wording. */
  const count = (key: keyof HowToPlayConfig, unit: string, generic: string): string => {
    const n = known(key);
    return n === null ? generic : plural(n, unit);
  };

  const lastRound = known("maxRounds");
  const timeLimit = count("roundDurationSeconds", "second", "a time limit");
  const production = count("passiveProduction", "force", "forces");
  const actions = count("actionsPerPlanet", "action", "actions");
  const bonus = known("generateBonus");
  const radius = count("scanRadius", "jump", "a few jumps");
  const duration = count("scanDuration", "round", "a few rounds");

  return [
    {
      icon: "🎯",
      title: "Goal",
      lines: [
        "Conquer planets and be the last commander standing.",
        `Still more than one left after ${lastRound === null ? "the last round" : `round ${lastRound}`}? Most planets wins.`,
      ],
    },
    {
      icon: "🔄",
      title: "Each round",
      lines: [
        `You have ${timeLimit} to give orders. Mark Ready to finish early.`,
        "Then everyone's orders play out at once.",
        `Every planet you own makes ${production} per round.`,
      ],
    },
    {
      icon: "⚡",
      title: "Your orders",
      lines: [
        `You get ${actions} per planet you own (⚡ in the header). Unused actions are lost.`,
        "Send: select your planet, then a neighbouring one (or drag to it). Pick how many forces to send.",
        `Generate: ${bonus === null ? "extra forces" : `+${plural(bonus, "extra force")}`} on that planet.`,
        `Scan: see forces and owners on planets within ${radius}, live for ${duration}.`,
      ],
    },
    {
      icon: "⚙️",
      title: "Turn resolution",
      lines: [
        "First, reinforcements land to assist defense before battles begin.",
        "Next, hostile fleets attack. If defenders fall, the planet is conquered.",
        "Finally, production and Generate apply. If you lose the planet, your Generate order is void.",
      ],
    },
    {
      icon: "⚔️",
      title: "Good to know",
      lines: [
        "Fleets that arrive at an enemy or neutral planet fight with dice. Ties go to the defender.",
        "You only see forces on your own planets and on planets you scanned or fought at lately.",
        "When that runs out, a planet still shows the last owner you saw, but not its forces.",
      ],
    },
  ];
}
