import { describe, expect, it } from "vitest";
import { CARD_BAR_STORAGE_KEY, loadCardBarTall, saveCardBarTall, type CardBarStorage } from "./cardBar.js";

describe("card bar size", () => {
  const memory = (): CardBarStorage & { data: Record<string, string> } => {
    const data: Record<string, string> = {};
    return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
  };

  it("is compact by default and remembers the choice", () => {
    const storage = memory();
    expect(loadCardBarTall(null)).toBe(false);
    expect(loadCardBarTall(storage)).toBe(false);
    saveCardBarTall(storage, true);
    expect(storage.data[CARD_BAR_STORAGE_KEY]).toBe("tall");
    expect(loadCardBarTall(storage)).toBe(true);
    saveCardBarTall(storage, false);
    expect(loadCardBarTall(storage)).toBe(false);
  });

  it("survives a storage that throws", () => {
    const broken: CardBarStorage = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
    };
    expect(loadCardBarTall(broken)).toBe(false);
    expect(() => saveCardBarTall(broken, true)).not.toThrow();
  });
});
