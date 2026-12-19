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

  it("rises a little from the bubble and runs straight across to its note above the card", () => {
    // The card's top at y 100, its bubble just inside it, the note above the card's right corner
    expect(noteLeader(box(256, 80, 406, 100), box(200, 105, 220, 124))).toEqual({ d: "M251 90H210V105", end: { x: 210, y: 105 } });
  });

  it("gives the leftmost bubble the top note, so the lines never cross", () => {
    const notes = [box(256, 30, 406, 50), box(256, 56, 406, 76), box(256, 82, 406, 102)];
    const bubbles = [box(5, 105, 30, 124), box(180, 105, 200, 124), box(205, 105, 225, 124)];
    expect(notes.map((n, i) => noteLeader(n, bubbles[i], 0).d)).toEqual(["M256 40H17.5V105", "M256 66H190V105", "M256 92H215V105"]);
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
    expect(liftPosition({ left: 500, top: 300, right: 600, bottom: 440 }, { width: 380, height: 280 }, { width: 1200, height: 800 }, { width: 240, top: 0, height: 280 }).left).toBe(430);
  });

  it("centres the card itself, not the notes above it, on the hovered card", () => {
    // Notes take the top 100 px of a 440 px box; the card below them is 340 px high
    const p = liftPosition({ left: 500, top: 300, right: 600, bottom: 440 }, { width: 420, height: 440 }, { width: 1200, height: 800 }, { width: 240, top: 100, height: 340 });
    expect(p).toEqual({ left: 430, top: 370 - 100 - 170 - 12 });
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
