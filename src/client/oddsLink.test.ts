import { describe, expect, it } from "vitest";
import { battleOddsUrl } from "./oddsLink.js";

const params = (url: string) => Object.fromEntries(new URL(url, "http://x").searchParams);

describe("battleOddsUrl (SPEC §3.8.1 battle odds page)", () => {
  it("passes the duel settings with the page's short tie codes", () => {
    const url = battleOddsUrl({ combatModel: "duel", dieSides: 10, exchangesPerRound: 2, duelMaxRatio: 3, duelTieRule: "defender" });
    expect(url.startsWith("/odds.html?")).toBe(true);
    expect(params(url)).toMatchObject({ model: "duel", sides: "10", exch: "2", ratio: "3", tie: "def" });
  });

  it("uses the Risk die sides in the Risk model, not the duel die", () => {
    const url = battleOddsUrl({ combatModel: "risk", dieSides: 10, riskDieSides: 8, exchangesPerRound: 0, riskAttackerDice: 4, riskDefenderDice: 3, riskTieRule: "attacker" });
    expect(params(url)).toMatchObject({ model: "risk", sides: "8", exch: "0", maxA: "4", maxD: "3", rtie: "att" });
  });

  it("leaves out missing or invalid values so the page keeps its defaults", () => {
    const p = params(battleOddsUrl({ combatModel: "duel", dieSides: Number("x") }));
    expect(p).toEqual({ model: "duel" });
  });
});
