import { describe, it, expect, vi } from "vitest";
import { createPlayerClient, PLAYER_ID_KEY, playerIdKey } from "./playerId.js";

class MemoryStore {
  readonly data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fake server: knows the given player ids, registers new ones as p1, p2, … */
function fakeServer(known: Set<string>) {
  let next = 1;
  const calls: Array<{ url: string; id: string | null }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const id = new Headers(init?.headers).get("x-player-id");
    calls.push({ url, id });
    if (url === "/api/players") {
      const playerId = `p${next++}`;
      known.add(playerId);
      return json(201, { playerId, name: JSON.parse(String(init?.body)).name });
    }
    if (!id || !known.has(id)) return json(401, { error: "Unknown player", code: "unknown_player" });
    return json(200, { ok: true, id });
  });
  return { fetch, calls };
}

describe("playerIdKey", () => {
  it("uses one key per browser, and a separate one per ?as label", () => {
    expect(playerIdKey("")).toBe(PLAYER_ID_KEY);
    expect(playerIdKey("?game=x")).toBe(PLAYER_ID_KEY);
    expect(playerIdKey("?as=2")).toBe(`${PLAYER_ID_KEY}:2`);
    expect(playerIdKey("?as=bob%20<x>")).toBe(`${PLAYER_ID_KEY}:bobx`);
    expect(playerIdKey("?as=")).toBe(PLAYER_ID_KEY);
  });
});

describe("createPlayerClient", () => {
  it("registers once, stores the id and sends it with every request", async () => {
    const store = new MemoryStore();
    const server = fakeServer(new Set());
    const client = createPlayerClient({ store, key: PLAYER_ID_KEY, fetch: server.fetch, name: () => "Ada" });

    const [a, b] = await Promise.all([client.fetch("/api/games"), client.fetch("/api/games/x/lobby")]);
    expect(await a.json()).toEqual({ ok: true, id: "p1" });
    expect(await b.json()).toEqual({ ok: true, id: "p1" });
    expect(store.getItem(PLAYER_ID_KEY)).toBe("p1");
    expect(server.calls.filter((c) => c.url === "/api/players")).toHaveLength(1);
    expect(server.fetch.mock.calls[0]![1]!.body).toBe(JSON.stringify({ name: "Ada" }));
  });

  it("keeps the stored id across page loads (every tab is the same player)", async () => {
    const store = new MemoryStore();
    store.setItem(PLAYER_ID_KEY, "known");
    const server = fakeServer(new Set(["known"]));
    const tab = createPlayerClient({ store, key: PLAYER_ID_KEY, fetch: server.fetch, name: () => "" });
    expect(await (await tab.fetch("/api/games")).json()).toEqual({ ok: true, id: "known" });
    expect(server.calls.some((c) => c.url === "/api/players")).toBe(false);
  });

  it("registers again when the server no longer knows the id, and retries the request", async () => {
    const store = new MemoryStore();
    store.setItem(PLAYER_ID_KEY, "stale");
    const server = fakeServer(new Set());
    const client = createPlayerClient({ store, key: PLAYER_ID_KEY, fetch: server.fetch, name: () => "Ada" });
    const res = await client.fetch("/api/games/x/state", { headers: { Accept: "application/json" } });
    expect(await res.json()).toEqual({ ok: true, id: "p1" });
    expect(store.getItem(PLAYER_ID_KEY)).toBe("p1");
  });

  it("takes over an id another tab registered instead of registering a second player", async () => {
    const store = new MemoryStore();
    store.setItem(PLAYER_ID_KEY, "stale");
    const known = new Set<string>();
    const server = fakeServer(known);
    const base = server.fetch;
    // The other tab registers "fresh" while this request is on its way
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const res = await base(url, init);
      if (res.status === 401) {
        known.add("fresh");
        store.setItem(PLAYER_ID_KEY, "fresh");
      }
      return res;
    });
    const client = createPlayerClient({ store, key: PLAYER_ID_KEY, fetch, name: () => "" });
    expect(await (await client.fetch("/api/games")).json()).toEqual({ ok: true, id: "fresh" });
    expect(server.calls.some((c) => c.url === "/api/players")).toBe(false);
  });

  it("passes other 401 answers through unchanged and works without storage", async () => {
    const fetch = vi.fn(async (url: string) =>
      url === "/api/players" ? json(201, { playerId: "mem" }) : json(401, { error: "nope" })
    );
    const client = createPlayerClient({ store: null, key: PLAYER_ID_KEY, fetch, name: () => "" });
    expect((await client.fetch("/api/x")).status).toBe(401);
    expect(await client.playerId()).toBe("mem");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
