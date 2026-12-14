import { describe, it, expect } from "vitest";
import { devViewerLabels } from "./devViewers.js";

describe("devViewerLabels (T99)", () => {
  it("lists the DEV viewers in seat order, the own seat as you", () => {
    const seats = {
      "player-10": { id: "player-10", name: "Zed", devViewing: true },
      "player-2": { id: "player-2", name: "Bea", devViewing: true },
      "player-1": { id: "player-1", name: "Ada", devViewing: false },
      "player-3": { id: "player-3", name: "Cy" },
    };
    expect(devViewerLabels(seats, "player-2")).toEqual(["you", "Zed"]);
    expect(devViewerLabels(seats, "player-1")).toEqual(["Bea", "Zed"]);
  });

  it("is empty without seats or viewers", () => {
    expect(devViewerLabels(null, "player-1")).toEqual([]);
    expect(devViewerLabels({ a: { id: "a", name: "A" } }, "a")).toEqual([]);
  });
});
