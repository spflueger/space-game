import { describe, it, expect } from "vitest";
import { centrePosition, liftPosition, longPressHintSeen, markLongPressHintSeen, noteLeader, zoomPosition } from "./cardZoom.js";

const size = { width: 200, height: 280 };

describe("card zoom position", () => {
  it("goes right of the card when it fits, vertically centred and clamped", () => {
    expect(zoomPosition({ left: 100, top: 300, right: 190, bottom: 360 }, size, { width: 1200, height: 800 })).toEqual({ left: 200, top: 190 });
    // Near the bottom: clamped inside the viewport
    expect(zoomPosition({ left: 100, top: 740, right: 190, bottom: 790 }, size, { width: 1200, height: 800 }).top).toBe(512);
  });

  it("goes left when the right side is full, else above or below on narrow screens", () => {
    expect(zoomPosition({ left: 1000, top: 300, right: 1090, bottom: 360 }, size, { width: 1200, height: 800 }).left).toBe(790);
    const phone = { width: 360, height: 740 };
    const above = zoomPosition({ left: 130, top: 600, right: 220, bottom: 660 }, size, phone);
    expect(above).toEqual({ left: 75, top: 310 });
    const below = zoomPosition({ left: 100, top: 20, right: 200, bottom: 80 }, size, phone);
    expect(below).toEqual({ left: 50, top: 90 });
  });

  it("always stays inside the viewport", () => {
    for (const x of [0, 50, 150, 300]) {
      for (const y of [0, 200, 500, 700]) {
        const p = zoomPosition({ left: x, top: y, right: x + 60, bottom: y + 40 }, size, { width: 360, height: 740 });
        expect(p.left).toBeGreaterThanOrEqual(8);
        expect(p.left + size.width).toBeLessThanOrEqual(352);
        expect(p.top).toBeGreaterThanOrEqual(8);
        expect(p.top + size.height).toBeLessThanOrEqual(732);
      }
    }
  });
});

describe("card zoom note leader lines", () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  // The card from x 0 to 240 below a 24 px lane strip, the notes from x 264
  const card = box(0, 24, 240, 360);

  it("runs from the note around the top of the card down to its bubble, never across the card", () => {
    // One line: the gap column halfway, the lane 4 px above the card
    expect(noteLeader(box(264, 50, 414, 70), box(10, 29, 30, 49), card, 0, 1)).toEqual({
      d: "M259 60H244V20H20V29",
      end: { x: 20, y: 29 },
    });
  });

  it("nests the lines: the leftmost bubble takes the highest lane and the column nearest the notes", () => {
    const bubbles = [box(10, 29, 30, 49), box(180, 29, 200, 49), box(205, 29, 225, 49)];
    const notes = [box(264, 44, 414, 64), box(264, 70, 414, 90), box(264, 96, 414, 116)];
    const lines = notes.map((n, i) => noteLeader(n, bubbles[i], card, i, 3));
    expect(lines.map((l) => l.d)).toEqual([
      "M259 54H252V12H20V29",
      "M259 80H248V16H190V29",
      "M259 106H244V20H215V29",
    ]);
  });

  it("squeezes the columns into a narrow gap", () => {
    const { d } = noteLeader(box(255, 50, 400, 70), box(10, 29, 30, 49), card, 0, 4);
    // 10 px gap for 4 lines: 2 px apart
    expect(d).toBe("M250 60H248V8H20V29");
  });
});

describe("card hover lift and touch zoom (SPEC §3.8.1)", () => {
  it("grows out of the card itself, raised and inside the viewport", () => {
    // Mid screen: centred on the card, a little higher
    expect(liftPosition({ left: 500, top: 300, right: 600, bottom: 440 }, size, { width: 1200, height: 800 })).toEqual({ left: 450, top: 218 });
    // In a bottom bar: pushed up from the bottom edge, still centred over the card
    expect(liftPosition({ left: 500, top: 690, right: 600, bottom: 790 }, size, { width: 1200, height: 800 })).toEqual({ left: 450, top: 512 });
    // At the left edge: clamped
    expect(liftPosition({ left: 0, top: 690, right: 90, bottom: 790 }, size, { width: 1200, height: 800 }).left).toBe(8);
    // With notes to the right only the card part is centred on the hovered card
    expect(liftPosition({ left: 500, top: 300, right: 600, bottom: 440 }, { width: 380, height: 280 }, { width: 1200, height: 800 }, 240).left).toBe(430);
  });

  it("opens a long-pressed card in the middle of the screen", () => {
    expect(centrePosition({ width: 340, height: 360 }, { width: 400, height: 800 })).toEqual({ left: 30, top: 220 });
    expect(centrePosition({ width: 500, height: 900 }, { width: 400, height: 800 })).toEqual({ left: 8, top: 8 });
  });

  it("remembers the one-time long-press hint", () => {
    const data: Record<string, string> = {};
    const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
    expect(longPressHintSeen(storage)).toBe(false);
    markLongPressHintSeen(storage);
    expect(longPressHintSeen(storage)).toBe(true);
    expect(longPressHintSeen(null)).toBe(false);
  });
});
