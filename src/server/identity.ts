import crypto from "node:crypto";

/**
 * Browser profile identity (SPEC §7.1, "Identity and rooms").
 *
 * Every browser profile gets one long-lived, random secret in an HttpOnly cookie. The server keeps
 * only a SHA-256 hash of it and maps it to a server-generated profile id. All tabs, reloads and
 * restarts of the same browser profile send the same cookie, so they are the same player; another
 * browser profile has its own cookie jar and so its own identity.
 *
 * The client never states who it is: a player id or profile id in a request body is never used as
 * proof of identity. Seat tokens stay what they were (per-seat capabilities), and the server hands
 * them out only to the profile the seat is bound to.
 */

export const PROFILE_COOKIE = "sg_profile";
/** Cookie lifetime: one year, renewed whenever the server sees the cookie again. */
export const PROFILE_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;
/** Profiles not seen for this long are forgotten (the cookie then simply gets a new profile). */
export const PROFILE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Longest accepted commander name. */
export const MAX_NAME_LENGTH = 24;

export interface Profile {
  /** Server-generated id; never accepted from a client */
  readonly id: string;
  /** Last commander name used by this browser profile, shared by all its tabs */
  name: string;
  lastSeenAt: number;
}

export interface ProfileClock {
  now(): number;
}

/** Parses a `Cookie` request header into name → value. Malformed parts are skipped. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const raw = part.slice(eq + 1).trim();
    if (!name || name in result) continue;
    try {
      result[name] = decodeURIComponent(raw);
    } catch {
      // not URI-encoded: ignore this cookie
    }
  }
  return result;
}

/**
 * The `Set-Cookie` value for a profile secret. HttpOnly keeps it away from page scripts,
 * SameSite=Lax keeps it off cross-site POSTs (CSRF), Secure is added behind HTTPS.
 */
export function profileCookie(secret: string, secure: boolean): string {
  return [
    `${PROFILE_COOKIE}=${encodeURIComponent(secret)}`,
    "Path=/",
    `Max-Age=${PROFILE_COOKIE_MAX_AGE_S}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** A commander name as stored: trimmed, control characters removed, at most MAX_NAME_LENGTH. */
export function cleanName(name: unknown): string {
  if (typeof name !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH);
}

const hashSecret = (secret: string): string => crypto.createHash("sha256").update(secret).digest("hex");

/** Secrets are 32 random bytes in base64url (43 characters). Anything else is rejected unread. */
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export class ProfileStore {
  private readonly byHash = new Map<string, Profile>();

  constructor(
    private readonly clock: ProfileClock = { now: () => Date.now() },
    private readonly ttlMs: number = PROFILE_TTL_MS
  ) {}

  /** The profile for a cookie secret, or undefined when the secret is unknown or expired. */
  public resolve(secret: string | undefined): Profile | undefined {
    if (!secret || !SECRET_PATTERN.test(secret)) return undefined;
    const hash = hashSecret(secret);
    const profile = this.byHash.get(hash);
    if (!profile) return undefined;
    const now = this.clock.now();
    if (now - profile.lastSeenAt > this.ttlMs) {
      this.byHash.delete(hash);
      return undefined;
    }
    profile.lastSeenAt = now;
    return profile;
  }

  /** Creates a new profile and returns it with its secret (the secret is not kept). */
  public create(): { profile: Profile; secret: string } {
    const secret = crypto.randomBytes(32).toString("base64url");
    const profile: Profile = { id: crypto.randomUUID(), name: "", lastSeenAt: this.clock.now() };
    this.byHash.set(hashSecret(secret), profile);
    return { profile, secret };
  }

  /** Forgets profiles that have not been seen within the TTL. */
  public prune(): void {
    const now = this.clock.now();
    for (const [hash, profile] of this.byHash) {
      if (now - profile.lastSeenAt > this.ttlMs) this.byHash.delete(hash);
    }
  }

  public get size(): number {
    return this.byHash.size;
  }
}
