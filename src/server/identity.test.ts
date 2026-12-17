import { describe, it, expect } from "vitest";
import { cleanName, parseCookies, PROFILE_COOKIE, profileCookie, ProfileStore, PROFILE_TTL_MS } from "./identity.js";

describe("parseCookies", () => {
  it("reads name=value pairs and decodes values", () => {
    expect(parseCookies("a=1; sg_profile=abc%2Dx; b=two")).toEqual({ a: "1", sg_profile: "abc-x", b: "two" });
  });

  it("ignores malformed parts and keeps the first of duplicate names", () => {
    expect(parseCookies("junk; =x; a=1; a=2; bad=%E0%A4%A")).toEqual({ a: "1" });
    expect(parseCookies(undefined)).toEqual({});
  });
});

describe("profileCookie", () => {
  it("is HttpOnly, SameSite=Lax, long-lived and Secure only behind HTTPS", () => {
    const plain = profileCookie("s3cret", false);
    expect(plain).toContain(`${PROFILE_COOKIE}=s3cret`);
    expect(plain).toContain("HttpOnly");
    expect(plain).toContain("SameSite=Lax");
    expect(plain).toContain("Path=/");
    expect(plain).toMatch(/Max-Age=\d{7,}/);
    expect(plain).not.toContain("Secure");
    expect(profileCookie("s3cret", true)).toContain("Secure");
  });
});

describe("cleanName", () => {
  it("trims, strips control characters and caps the length", () => {
    expect(cleanName("  Ada\u0000 Lovelace\n ")).toBe("Ada Lovelace");
    expect(cleanName("x".repeat(40))).toHaveLength(24);
    expect(cleanName(42)).toBe("");
  });
});

describe("ProfileStore", () => {
  it("resolves the same profile for the same secret (every tab of a browser profile)", () => {
    const store = new ProfileStore();
    const { profile, secret } = store.create();
    expect(store.resolve(secret)).toBe(profile);
    expect(store.resolve(secret)!.id).toBe(profile.id);
  });

  it("keeps different browser profiles apart and never resolves unknown or malformed secrets", () => {
    const store = new ProfileStore();
    const a = store.create();
    const b = store.create();
    expect(a.profile.id).not.toBe(b.profile.id);
    expect(a.secret).not.toBe(b.secret);
    expect(store.resolve(b.secret)).toBe(b.profile);
    expect(store.resolve(undefined)).toBeUndefined();
    expect(store.resolve("")).toBeUndefined();
    // A profile id is not a secret: presenting it proves nothing
    expect(store.resolve(a.profile.id)).toBeUndefined();
    expect(store.resolve("A".repeat(43))).toBeUndefined();
  });

  it("forgets profiles not seen within the TTL, and renews on every use", () => {
    let now = 1_000;
    const store = new ProfileStore({ now: () => now });
    const kept = store.create();
    const dropped = store.create();
    now += PROFILE_TTL_MS - 1;
    expect(store.resolve(kept.secret)).toBe(kept.profile);
    now += 2;
    expect(store.resolve(kept.secret)).toBe(kept.profile);
    expect(store.resolve(dropped.secret)).toBeUndefined();
    now += PROFILE_TTL_MS + 1;
    store.prune();
    expect(store.size).toBe(0);
  });
});
