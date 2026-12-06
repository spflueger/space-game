import { DEFAULT_CONFIG, type GameConfig } from "../config.js";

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
 * the domain docs and the prototype spec, this is only the short player-facing version. Numbers
 * come from the game config, because the host can tune them in the lobby. Missing or unusable
 * values (config not loaded yet) fall back to the defaults.
 */
export function howToPlaySections(config?: HowToPlayConfig | null): HowToPlaySection[] {
  const pick = <K extends keyof HowToPlayConfig>(key: K): number => {
    const value = config?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : DEFAULT_CONFIG[key];
  };
  const maxRounds = pick("maxRounds");
  const seconds = pick("roundDurationSeconds");
  const actions = pick("actionsPerPlanet");
  const bonus = pick("generateBonus");
  const radius = pick("scanRadius");
  const duration = pick("scanDuration");
  const production = pick("passiveProduction");

  return [
    {
      icon: "🎯",
      title: "Goal",
      lines: [
        "Conquer planets and be the last commander standing.",
        `Still more than one left after round ${maxRounds}? Most planets wins.`,
      ],
    },
    {
      icon: "🔄",
      title: "Each round",
      lines: [
        `You have ${plural(seconds, "second")} to give orders. Mark Ready to finish early.`,
        "Then everyone's orders play out at once.",
        `Every planet you own makes ${plural(production, "force")} per round.`,
      ],
    },
    {
      icon: "⚡",
      title: "Your orders",
      lines: [
        `You get ${plural(actions, "action")} per planet you own (⚡ in the header). Unused actions are lost.`,
        "Send: select your planet, then a neighbouring one (or drag to it). Pick how many forces to send.",
        `Generate: +${plural(bonus, "extra force")} on that planet.`,
        `Scan: see forces on planets within ${plural(radius, "jump")}, for ${plural(duration, "round")}.`,
      ],
    },
    {
      icon: "⚔️",
      title: "Good to know",
      lines: [
        "Fleets that arrive at an enemy or neutral planet fight with dice. Ties go to the defender.",
        "You only see forces on your own planets and on planets you scanned or fought at lately.",
      ],
    },
  ];
}
