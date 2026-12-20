import { describe, it, expect } from "vitest";
import { FAN_MAX_ROTATE, FAN_VISIBLE, decisionPlacement, fanSlots, FAN_MIN_STEP, FAN_NATURAL_STEP, fanLayout, fanSwipeOffset, fanTap, isFanSwipe, revealOffset } from "./handFan.js";

const card = { cardWidth: 100, cardHeight: 140 };

describe("fanLayout (DDR-013 §5)", () => {
  it("lays out nothing for an empty hand", () => {
    expect(fanLayout({ count: 0, width: 800, ...card, selected: null })).toEqual({ cards: [], step: 0, offset: 0, maxOffset: 0 });
  });

  it("centres a single card, upright", () => {
    const { cards } = fanLayout({ count: 1, width: 800, ...card, selected: null });
    expect(cards[0]).toMatchObject({ x: 400, y: 0, rotate: 0, inWindow: true });
  });

  it("spreads 5 cards on a wide screen with a slight overlap, symmetric arc", () => {
    const { cards, step, maxOffset } = fanLayout({ count: 5, width: 1200, ...card, selected: null });
    expect(step).toBeCloseTo(100 * FAN_NATURAL_STEP);
    expect(maxOffset).toBe(0);
    expect(cards[2]).toMatchObject({ x: 600, y: 0, rotate: 0 });
    expect(cards[0]!.rotate).toBeCloseTo(-cards[4]!.rotate);
    expect(cards[4]!.rotate).toBeCloseTo(FAN_MAX_ROTATE);
    expect(cards[0]!.y).toBeCloseTo(cards[4]!.y);
    expect(cards[0]!.y).toBeGreaterThan(0);
    // Later cards lie on top
    expect(cards.map((c) => c.z)).toEqual([...cards.map((c) => c.z)].sort((a, b) => a - b));
  });

  it("bends a small hand less than a full one", () => {
    const { cards } = fanLayout({ count: 3, width: 1200, ...card, selected: null });
    expect(Math.abs(cards[0]!.rotate)).toBeLessThan(FAN_MAX_ROTATE);
  });

  it("squeezes 5 cards on a narrow screen, but never below the readable step", () => {
    const { step, maxOffset } = fanLayout({ count: 5, width: 340, ...card, selected: null });
    expect(step).toBe(60);
    expect(step).toBeGreaterThanOrEqual(100 * FAN_MIN_STEP);
    expect(maxOffset).toBe(0);
  });

  it("shows a window of a large hand and stacks the rest at the edges", () => {
    const layout = fanLayout({ count: 12, width: 400, ...card, selected: null, offset: 3 });
    // (400 − 100) / 50 + 1 = 7 cards fit at the smallest step
    expect(layout.maxOffset).toBe(5);
    expect(layout.offset).toBe(3);
    expect(layout.cards.filter((c) => c.inWindow)).toHaveLength(7);
    expect(layout.cards.slice(0, 3).every((c) => !c.inWindow && c.rotate === -FAN_MAX_ROTATE)).toBe(true);
    expect(layout.cards.slice(10).every((c) => !c.inWindow && c.rotate === FAN_MAX_ROTATE)).toBe(true);
    // Stacked cards stay near the window's edges
    expect(layout.cards[0]!.x).toBeLessThan(layout.cards[3]!.x);
    expect(layout.cards[11]!.x).toBeGreaterThan(layout.cards[9]!.x);
  });

  it("clamps the window offset", () => {
    expect(fanLayout({ count: 12, width: 400, ...card, selected: null, offset: 99 }).offset).toBe(5);
    expect(fanLayout({ count: 12, width: 400, ...card, selected: null, offset: -4 }).offset).toBe(0);
    expect(fanLayout({ count: 4, width: 1200, ...card, selected: null, offset: 2 }).offset).toBe(0);
  });

  it("lifts the selected card out of the fan, fully visible and upright, and closes the gap", () => {
    const plain = fanLayout({ count: 5, width: 1200, ...card, selected: null });
    const { cards } = fanLayout({ count: 5, width: 1200, ...card, selected: 1 });
    expect(cards[1]).toMatchObject({ y: -140 * (1 - FAN_VISIBLE), rotate: 0, selected: true, z: 6 });
    // The four others form a centred fan of four
    const rest = cards.filter((c) => !c.selected);
    expect((rest[0]!.x + rest[3]!.x) / 2).toBeCloseTo(600);
    expect(rest[1]!.x - rest[0]!.x).toBeCloseTo(plain.step);
    // Over the gap between its old neighbours
    expect(cards[1]!.x).toBeCloseTo((cards[0]!.x + cards[2]!.x) / 2);
  });

  it("keeps a selected end card inside the fan's width and ignores a selection out of range", () => {
    const { cards } = fanLayout({ count: 5, width: 340, ...card, selected: 4 });
    expect(cards[4]!.x).toBeLessThanOrEqual(340 - 50);
    expect(fanLayout({ count: 3, width: 800, ...card, selected: 7 }).cards.some((c) => c.selected)).toBe(false);
  });
});

describe("fan interaction (DDR-013 §5)", () => {
  it("selects on the first tap and plays on the second", () => {
    expect(fanTap(null, 2, false)).toEqual({ selected: 2, play: false });
    expect(fanTap(2, 2, false)).toEqual({ selected: null, play: true });
    expect(fanTap(2, 4, false)).toEqual({ selected: 4, play: false });
  });

  it("plays a mouse click at once: hovering already slid the card out", () => {
    expect(fanTap(null, 2, false, true)).toEqual({ selected: null, play: true });
    expect(fanTap(4, 2, false, true)).toEqual({ selected: null, play: true });
  });

  it("plays at once while a target is picked in the hand", () => {
    expect(fanTap(1, 3, true)).toEqual({ selected: 1, play: true });
  });

  it("tells a sideways swipe on a large fan from a drag", () => {
    expect(isFanSwipe(30, 5, true)).toBe(true);
    expect(isFanSwipe(-30, 5, true)).toBe(true);
    expect(isFanSwipe(30, 25, true)).toBe(false);
    expect(isFanSwipe(8, 0, true)).toBe(false);
    expect(isFanSwipe(30, 0, false)).toBe(false);
  });

  it("moves the window by whole cards and clamps it", () => {
    expect(fanSwipeOffset(3, -100, 50, 5)).toBe(5);
    expect(fanSwipeOffset(3, -50, 50, 5)).toBe(4);
    expect(fanSwipeOffset(3, 120, 50, 5)).toBe(1);
    expect(fanSwipeOffset(1, 400, 50, 5)).toBe(0);
    expect(fanSwipeOffset(2, 100, 0, 5)).toBe(2);
  });

  it("brings a stacked card into the window", () => {
    expect(revealOffset(1, 3, 7, 5)).toBe(1);
    expect(revealOffset(11, 3, 7, 5)).toBe(5);
    expect(revealOffset(10, 0, 7, 5)).toBe(4);
    expect(revealOffset(5, 3, 7, 5)).toBe(3);
  });

  it("puts the decision bar just above the lifted card, inside the fan", () => {
    // Card lifted 42 px: its top is at 8 - 42 = -34; the bar ends 8 px above that
    expect(decisionPlacement(300, -42, 600, { width: 200, height: 40 })).toEqual({ left: 200, top: -82, reserve: 82 });
    // Near the edges the bar is pushed back inside the fan
    expect(decisionPlacement(20, -42, 600, { width: 200, height: 40 }).left).toBe(0);
    expect(decisionPlacement(590, -42, 600, { width: 200, height: 40 }).left).toBe(400);
    // Wider than the fan: centred on the fan
    expect(decisionPlacement(100, -42, 150, { width: 250, height: 40 }).left).toBe(-50);
  });

  it("makes room for the larger of the hand size and the held hand", () => {
    expect(fanSlots(5, 3)).toBe(5);
    expect(fanSlots(5, 8)).toBe(8);
    expect(fanSlots(0, 0)).toBe(1);
  });
});
