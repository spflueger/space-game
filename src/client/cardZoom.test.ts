import { describe, it, expect } from "vitest";
import { noteLeader, zoomPosition } from "./cardZoom.js";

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
  const bubble = box(200, 20, 220, 40);

  it("runs straight to the bubble when the note is level with it", () => {
    expect(noteLeader(box(260, 20, 400, 40), bubble)).toEqual({ d: "M255 30H220", end: { x: 220, y: 30 } });
  });

  it("runs across, then up to a bubble above the note", () => {
    expect(noteLeader(box(260, 50, 400, 70), bubble)).toEqual({ d: "M255 60H210V40", end: { x: 210, y: 40 } });
  });

  it("runs across, then down to a bubble below the note", () => {
    expect(noteLeader(box(260, 0, 400, 10), bubble, 0)).toEqual({ d: "M260 5H210V20", end: { x: 210, y: 20 } });
  });
});
