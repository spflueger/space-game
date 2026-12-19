import { describe, expect, it } from "vitest";
import { needsFreeMap, sheetFlowStep } from "./phoneCardFlow.js";

describe("phone card flow (SPEC §3.8.1, owner 2026-12-19)", () => {
  it("frees the map on a portrait phone while a card waits for a planet or is dragged", () => {
    expect(needsFreeMap("sheet", { cardId: "supply", targets: {} }, false)).toBe(true);
    expect(needsFreeMap("sheet", null, true)).toBe(true);
    // Every target picked, no play, effect choice and confirm stay in the hand
    expect(needsFreeMap("sheet", { cardId: "supply", targets: { produce: "a" } }, false)).toBe(false);
    expect(needsFreeMap("sheet", null, false)).toBe(false);
    expect(needsFreeMap("sheet", { cardId: "reconDrone", targets: {}, choosing: true }, false)).toBe(false);
    expect(needsFreeMap("sheet", { cardId: "logisticsHub", targets: {}, confirming: true }, false)).toBe(false);
    // A Scrap target is a hand card: the sheet stays
    expect(needsFreeMap("sheet", { cardId: "salvageYard", targets: {} }, false)).toBe(false);
  });

  it("never touches the sheet on other layouts", () => {
    expect(needsFreeMap("wide", { cardId: "supply", targets: {} }, true)).toBe(false);
    expect(needsFreeMap("side", { cardId: "supply", targets: {} }, true)).toBe(false);
  });

  it("closes an open sheet and reopens it when the play is done", () => {
    let s = sheetFlowStep(null, true, true);
    expect(s).toEqual({ flow: { reopen: true }, sheetOpen: false });
    // A second target keeps it closed
    s = sheetFlowStep(s.flow, true, s.sheetOpen);
    expect(s).toEqual({ flow: { reopen: true }, sheetOpen: false });
    s = sheetFlowStep(s.flow, false, s.sheetOpen);
    expect(s).toEqual({ flow: null, sheetOpen: true });
  });

  it("leaves a closed sheet closed (a drag from the peeking hand)", () => {
    const s = sheetFlowStep(null, true, false);
    expect(sheetFlowStep(s.flow, false, false)).toEqual({ flow: null, sheetOpen: false });
  });

  it("does nothing while nothing changes", () => {
    expect(sheetFlowStep(null, false, true)).toEqual({ flow: null, sheetOpen: true });
    expect(sheetFlowStep(null, false, false)).toEqual({ flow: null, sheetOpen: false });
  });
});
