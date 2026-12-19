import { afterEach, describe, expect, it } from "vitest";
import { MOUSE_QUERY, inputModeFrom, isTouchInput, readInputMode } from "./inputMode.js";

const fakeWindow = (mouse: boolean) =>
  ({ matchMedia: (q: string) => ({ matches: q === MOUSE_QUERY ? mouse : false }) }) as unknown as Pick<Window, "matchMedia">;

describe("input type (SPEC §3.9)", () => {
  it("is mouse for a precise pointer that hovers, else touch", () => {
    expect(inputModeFrom(true)).toBe("mouse");
    expect(inputModeFrom(false)).toBe("touch");
    expect(readInputMode(fakeWindow(true))).toBe("mouse");
    expect(readInputMode(fakeWindow(false))).toBe("touch");
  });

  it("falls back to mouse without matchMedia", () => {
    expect(readInputMode(undefined)).toBe("mouse");
    expect(readInputMode({} as Pick<Window, "matchMedia">)).toBe("mouse");
  });

  describe("isTouchInput", () => {
    const g = globalThis as { document?: unknown };
    const saved = g.document;
    afterEach(() => {
      g.document = saved;
    });

    it("reads the published data-input", () => {
      g.document = { documentElement: { dataset: { input: "touch" } } };
      expect(isTouchInput()).toBe(true);
      g.document = { documentElement: { dataset: { input: "mouse" } } };
      expect(isTouchInput()).toBe(false);
    });
  });
});
