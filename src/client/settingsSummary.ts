import { BUILT_IN_PRESETS, matchingPreset } from "./presets.js";
import { configToFormData } from "./components/AdminPanel.js";
import { experimentalRulesOn } from "../config.js";

/**
 * A few lines about the room's settings for the lobby card; the full settings open in their own
 * full-screen view. Empty while the config is unknown.
 */
export function settingsSummary(config: Record<string, any> | null): string[] {
  if (!config) return [];
  const preset = matchingPreset(configToFormData(config), [...BUILT_IN_PRESETS]);
  const modes = [
    config.cardMode === "commandDeck" ? "Command Deck" : null,
    config.victoryCondition === "hill" ? `King of the Hill (${config.hillPointsToWin ?? 10} points)` : null,
    config.actionBudgetMode === "fixed" ? `Limited Moves (${config.fixedActions ?? 3} actions)` : null,
    config.sectorBonus === true ? "Sector bonuses" : null,
    config.deepSpace === true ? "Deep Space" : null,
  ].filter((m): m is string => m !== null);
  return [
    `Rules: ${preset ?? "custom settings"}`,
    `${config.playerCount ?? 2} players · ${config.planetCount ?? 12} planets · ${config.maxRounds ?? 30} rounds · ${config.roundDurationSeconds ?? 60} s per round`,
    `Modes: ${modes.length > 0 ? modes.join(", ") : "none"}`,
    // DDR-008: only when an experimental setting differs from the current rules
    ...(experimentalRulesOn(config) ? ["Experimental rules: on"] : []),
  ];
}
