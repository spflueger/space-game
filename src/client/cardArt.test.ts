import { describe, it, expect } from "vitest";
import { CARDS } from "../engine/cards.js";
import { allCardArt, cardArt, CARD_ART_FALLBACKS } from "./cardArt.js";

describe("card art", () => {
  it("has an own SVG for every card of the card table and a fallback per colour", () => {
    const all = allCardArt();
    expect(Object.keys(all).sort()).toEqual(Object.keys(CARDS).sort());
    const fallbacks = new Set(Object.values(CARD_ART_FALLBACKS));
    for (const [id, svg] of Object.entries(all)) {
      expect(svg.startsWith("<svg"), id).toBe(true);
      expect(svg.endsWith("</svg>"), id).toBe(true);
      expect(fallbacks.has(svg), `${id} uses a fallback`).toBe(false);
      // Inline many times on one page: no ids, no scripts
      expect(svg).not.toMatch(/\sid=|<script|on\w+=/);
    }
    expect(cardArt("unknownCard")).toBe(CARD_ART_FALLBACKS.industry);
  });
});
