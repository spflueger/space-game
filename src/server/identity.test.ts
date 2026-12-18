import { describe, it, expect } from "vitest";
import { cleanName, PlayerStore, PLAYER_TTL_MS } from "./identity.js";

describe("cleanName", () => {
  it("trims, strips control characters and caps the length", () => {
    expect(cleanName("  Ada\u0000 Lovelace\n ")).toBe("Ada Lovelace");
    expect(cleanName("x".repeat(40))).toHaveLength(24);
    expect(cleanName(42)).toBe("");
  });
});

describe("PlayerStore", () => {
  it("registers players with distinct UUIDs and finds them by id", () => {
    const store = new PlayerStore();
    const a = store.register("  Ada ");
    const b = store.register();
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.id).not.toBe(b.id);
    expect(a.name).toBe("Ada");
    expect(b.name).toBe("");
    expect(store.get(a.id)).toBe(a);
    expect(store.get(b.id)).toBe(b);
  });

  it("never finds unknown or missing ids", () => {
    const store = new PlayerStore();
    store.register();
    expect(store.get(undefined)).toBeUndefined();
    expect(store.get(null)).toBeUndefined();
    expect(store.get("")).toBeUndefined();
    expect(store.get("player-1")).toBeUndefined();
  });

  it("forgets players not seen within the TTL, and renews on every use", () => {
    let now = 1_000;
    const store = new PlayerStore({ now: () => now });
    const kept = store.register();
    const dropped = store.register();
    now += PLAYER_TTL_MS - 1;
    expect(store.get(kept.id)).toBe(kept);
    now += 2;
    expect(store.get(kept.id)).toBe(kept);
    expect(store.get(dropped.id)).toBeUndefined();
    now += PLAYER_TTL_MS + 1;
    store.prune();
    expect(store.size).toBe(0);
  });
});
