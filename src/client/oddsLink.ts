import type { GameConfig } from "../config.js";

type OddsSettings = Partial<
  Pick<
    GameConfig,
    | "combatModel"
    | "dieSides"
    | "exchangesPerRound"
    | "duelMaxRatio"
    | "duelTieRule"
    | "riskAttackerDice"
    | "riskDefenderDice"
    | "riskDieSides"
    | "riskTieRule"
  >
>;

const TIE_CODES: Record<string, string> = { coin: "coin", defender: "def", attacker: "att", both: "both", none: "none" };

/**
 * Link to the battle odds page (`odds.html`, SPEC §3.8.1) that opens it with the
 * room's combat settings. Missing or invalid values are left out, so the page keeps its default.
 */
export function battleOddsUrl(settings: Readonly<OddsSettings>): string {
  const q = new URLSearchParams();
  const num = (key: string, value: unknown) => {
    const n = Number(value);
    if (value !== undefined && value !== "" && Number.isInteger(n)) q.set(key, String(n));
  };
  const risk = settings.combatModel === "risk";
  q.set("model", risk ? "risk" : "duel");
  num("sides", risk ? settings.riskDieSides : settings.dieSides);
  num("exch", settings.exchangesPerRound);
  num("ratio", settings.duelMaxRatio);
  if (settings.duelTieRule && TIE_CODES[settings.duelTieRule]) q.set("tie", TIE_CODES[settings.duelTieRule]);
  num("maxA", settings.riskAttackerDice);
  num("maxD", settings.riskDefenderDice);
  if (settings.riskTieRule && TIE_CODES[settings.riskTieRule]) q.set("rtie", TIE_CODES[settings.riskTieRule]);
  return `/odds.html?${q.toString()}`;
}
