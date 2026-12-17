import { describe, it, expect } from "vitest";
import {
  cardBarTabs,
  isCompactLayout,
  layoutMode,
  nextSeenEventCount,
  newEventBadge,
} from "./layout.js";

describe("isCompactLayout", () => {
  it("is compact up to 800px wide for any pointer", () => {
    expect(isCompactLayout(360, false)).toBe(true);
    expect(isCompactLayout(800, false)).toBe(true);
    expect(isCompactLayout(360, true)).toBe(true);
  });

  it("is wide above 800px with a fine pointer", () => {
    expect(isCompactLayout(801, false)).toBe(false);
    expect(isCompactLayout(1280, false)).toBe(false);
  });

  it("extends compact to 960px for coarse pointers (landscape phones)", () => {
    expect(isCompactLayout(812, true)).toBe(true);
    expect(isCompactLayout(960, true)).toBe(true);
    expect(isCompactLayout(961, true)).toBe(false);
    expect(isCompactLayout(1366, true)).toBe(false);
  });
});

describe("layoutMode", () => {
  it("is wide on desktop", () => {
    expect(layoutMode(1440, 900, false)).toBe("wide");
    expect(layoutMode(1024, 768, true)).toBe("wide");
  });

  it("is a bottom sheet on a portrait phone", () => {
    expect(layoutMode(360, 640, true)).toBe("sheet");
    expect(layoutMode(390, 844, true)).toBe("sheet");
  });

  it("is side layout on a landscape phone", () => {
    expect(layoutMode(640, 360, true)).toBe("side");
    expect(layoutMode(844, 390, true)).toBe("side");
  });

  it("keeps a portrait phone with an open keyboard on the sheet layout", () => {
    // Keyboard takes about half of a 640px tall screen: 360x320 is still portrait-ish.
    expect(layoutMode(360, 320, true)).toBe("sheet");
    expect(layoutMode(360, 241, true)).toBe("sheet");
  });

  it("switches to side exactly at the 1.5 aspect ratio", () => {
    expect(layoutMode(600, 400, true)).toBe("side");
    expect(layoutMode(599, 400, true)).toBe("sheet");
  });

  it("treats a narrow desktop window as compact too", () => {
    expect(layoutMode(700, 900, false)).toBe("sheet");
    expect(layoutMode(780, 400, false)).toBe("side");
  });
});

describe("nextSeenEventCount", () => {
  it("takes the first state as the baseline", () => {
    expect(nextSeenEventCount(null, 12, false)).toBe(12);
    expect(nextSeenEventCount(null, 0, true)).toBe(0);
  });

  it("follows the total while the sidebar is visible", () => {
    expect(nextSeenEventCount(5, 8, true)).toBe(8);
  });

  it("keeps the seen count while the sidebar is hidden", () => {
    expect(nextSeenEventCount(5, 8, false)).toBe(5);
    expect(nextSeenEventCount(5, 5, false)).toBe(5);
  });

  it("re-baselines when the log shrinks (restart)", () => {
    expect(nextSeenEventCount(9, 0, false)).toBe(0);
    expect(nextSeenEventCount(9, 3, true)).toBe(3);
  });
});

describe("newEventBadge", () => {
  it("is zero without a baseline", () => {
    expect(newEventBadge(null, 7)).toBe(0);
  });

  it("counts events after the seen count", () => {
    expect(newEventBadge(5, 8)).toBe(3);
    expect(newEventBadge(5, 5)).toBe(0);
  });

  it("never goes negative", () => {
    expect(newEventBadge(9, 3)).toBe(0);
  });

  it("shows no badge for history on rejoin, then counts new events", () => {
    const seen = nextSeenEventCount(null, 20, false);
    expect(newEventBadge(seen, 20)).toBe(0);
    const afterRound = nextSeenEventCount(seen, 24, false);
    expect(newEventBadge(afterRound, 24)).toBe(4);
    const afterOpen = nextSeenEventCount(afterRound, 24, true);
    expect(newEventBadge(afterOpen, 24)).toBe(0);
  });
});

describe("cardBarTabs", () => {
  it("uses tabs for played cards and market below 1100px", () => {
    expect(cardBarTabs(1024)).toBe(true);
    expect(cardBarTabs(1099)).toBe(true);
    expect(cardBarTabs(1100)).toBe(false);
    expect(cardBarTabs(1400)).toBe(false);
  });
});
