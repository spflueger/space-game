import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import { createHttpServer } from "./http.js";
import { PROFILE_COOKIE } from "./identity.js";

interface Res {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: any;
}

function request(
  port: number,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, path, method: options.method ?? "GET", headers: { "Content-Type": "application/json", ...options.headers } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          let body: any = data;
          try {
            body = JSON.parse(data);
          } catch {
            // not JSON
          }
          resolve({ status: res.statusCode ?? 500, headers: res.headers, body });
        });
      }
    );
    req.on("error", reject);
    if (options.body !== undefined) req.write(JSON.stringify(options.body));
    req.end();
  });
}

/**
 * A browser profile: one cookie jar shared by all its tabs. A tab is just another caller with the
 * same jar and no state of its own (no token), like a fresh tab, a reload or a browser restart.
 */
class BrowserProfile {
  private cookie = "";
  constructor(private readonly port: number) {}

  async call(path: string, options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Res> {
    const res = await request(this.port, path, {
      ...options,
      headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...options.headers },
    });
    const set = res.headers["set-cookie"]?.find((c) => c.startsWith(`${PROFILE_COOKIE}=`));
    if (set) this.cookie = set.split(";")[0]!;
    return res;
  }

  get cookieHeader(): string {
    return this.cookie;
  }
}

describe("HTTP identity, rooms, surrender and spectators", () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = createHttpServer({ devMode: false });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    port = (server.address() as { port: number }).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const createRoom = async (host: BrowserProfile, name: string, config: Record<string, unknown> = {}) => {
    const res = await host.call("/api/games", { method: "POST", body: { name, config: { roundDurationSeconds: 300, ...config } } });
    expect(res.status).toBe(201);
    return res.body as { gameId: string; token: string; seatId: string };
  };

  describe("persistent player identity", () => {
    it("sets an HttpOnly, SameSite profile cookie", async () => {
      const res = await request(port, "/api/session");
      const cookie = res.headers["set-cookie"]!.find((c) => c.startsWith(PROFILE_COOKIE))!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Lax");
      expect(res.body).toEqual({ name: "", rooms: [] });
    });

    it("gives every tab of a browser profile the same seat, name and token, without any client-side login", async () => {
      const browser = new BrowserProfile(port);
      const created = await createRoom(browser, "Ada");

      // A second tab (or a reload, or a browser restart with the same profile) knows nothing but the cookie
      const session = await browser.call("/api/session");
      expect(session.body.name).toBe("Ada");
      expect(session.body.rooms).toEqual([
        expect.objectContaining({ gameId: created.gameId, seatId: "player-1", token: created.token, phase: "waiting" }),
      ]);
      const lobby = await browser.call(`/api/games/${created.gameId}/lobby`);
      expect(lobby.body.you).toEqual({ seatId: "player-1", name: "Ada", token: created.token });

      // Authenticated calls work by cookie alone, as the same seat
      const ready = await browser.call(`/api/games/${created.gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      expect(ready.status).toBe(200);
      expect(ready.body.seatId).toBe("player-1");

      // Joining again from another tab returns the same seat, never a second one
      const again = await browser.call(`/api/games/${created.gameId}/join`, { method: "POST", body: { name: "Ada", fresh: true } });
      expect(again.body.seatId).toBe("player-1");
      const seats = (await browser.call(`/api/games/${created.gameId}/lobby`)).body.seats;
      expect(Object.values(seats).filter((s: any) => !s.isBot)).toHaveLength(1);
    });

    it("keeps different browser profiles separate", async () => {
      const alice = new BrowserProfile(port);
      const bob = new BrowserProfile(port);
      const { gameId } = await createRoom(alice, "Alice");
      const join = await bob.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Bob" } });
      expect(join.body.seatId).toBe("player-2");
      expect(alice.cookieHeader).not.toBe(bob.cookieHeader);

      expect((await alice.call(`/api/games/${gameId}/lobby`)).body.you.seatId).toBe("player-1");
      expect((await bob.call(`/api/games/${gameId}/lobby`)).body.you.seatId).toBe("player-2");
      expect((await bob.call("/api/session")).body.rooms.map((r: any) => r.seatId)).toEqual(["player-2"]);

      // A stranger without a cookie sees no seat and gets no token
      const stranger = new BrowserProfile(port);
      expect((await stranger.call(`/api/games/${gameId}/lobby`)).body.you).toBeNull();
      expect((await stranger.call(`/api/games/${gameId}/state`)).status).toBe(401);
    });

    it("never trusts a client-supplied player id or a forged cookie", async () => {
      const owner = new BrowserProfile(port);
      const { gameId } = await createRoom(owner, "Owner");

      // Claiming to be player-1 in headers, query or body proves nothing
      const spoof = await request(port, `/api/games/${gameId}/state?playerId=player-1`, {
        headers: { "x-player-id": "player-1" },
      });
      expect(spoof.status).toBe(401);
      const forged = await request(port, `/api/games/${gameId}/lobby/ready`, {
        method: "POST",
        headers: { Cookie: `${PROFILE_COOKIE}=${"A".repeat(43)}` },
        body: { seatId: "player-1", playerId: "player-1", ready: true },
      });
      expect(forged.status).toBe(401);
      // A new profile is issued for the forged cookie, with no seats
      const forgedSession = await request(port, "/api/session", { headers: { Cookie: `${PROFILE_COOKIE}=${"A".repeat(43)}` } });
      expect(forgedSession.body.rooms).toEqual([]);
    });

    it("loses the seat binding when the player is kicked", async () => {
      const host = new BrowserProfile(port);
      const guest = new BrowserProfile(port);
      const { gameId, token } = await createRoom(host, "Host");
      await guest.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Guest" } });
      await host.call(`/api/games/${gameId}/kick`, { method: "POST", headers: { "x-player-token": token }, body: { seatId: "player-2" } });
      expect((await guest.call(`/api/games/${gameId}/lobby`)).body.you).toBeNull();
      expect((await guest.call("/api/session")).body.rooms).toEqual([]);
    });

    it("shares the queued orders and everyone's ready ticks with every tab", async () => {
      const browser = new BrowserProfile(port);
      const { gameId } = await createRoom(browser, "Planner", { playerCount: 3, planetCount: 9 });
      const other = new BrowserProfile(port);
      await other.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Other" } });
      await browser.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await other.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      expect((await browser.call(`/api/games/${gameId}/start`, { method: "POST" })).status).toBe(200);

      const state = await browser.call(`/api/games/${gameId}/state`);
      const home = Object.values(state.body.view.planets).find((p: any) => p.ownerId === "player-1") as any;
      const orders = [{ type: "GENERATE", playerId: "player-1", planetId: home.id }];
      expect((await browser.call(`/api/games/${gameId}/orders`, { method: "POST", body: { orders } })).status).toBe(200);
      await other.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });

      // "Another tab": same cookie jar, fresh request
      const tab2 = await browser.call(`/api/games/${gameId}/state`);
      expect(tab2.body.pendingOrders).toEqual(orders);
      expect(tab2.body.seats["player-2"].ready).toBe(true);
      expect(tab2.body.seats["player-1"].ready).toBe(false);
      expect(tab2.body.seats["player-1"].token).toBeUndefined();
      expect(tab2.body.seats["player-1"].profileId).toBeUndefined();
    });
  });

  describe("multiple rooms", () => {
    it("runs five rooms side by side without any interference", async () => {
      const hosts = Array.from({ length: 5 }, () => new BrowserProfile(port));
      const rooms: Array<{ gameId: string; token: string }> = [];
      for (let i = 0; i < hosts.length; i++) {
        rooms.push(await createRoom(hosts[i]!, `Host ${i + 1}`, { seed: 100 + i, planetCount: 6 + 2 * i }));
      }
      expect(new Set(rooms.map((r) => r.gameId)).size).toBe(5);
      expect(new Set(rooms.map((r) => r.token)).size).toBe(5);

      // Start rooms 0–3; room 4 stays waiting
      for (let i = 0; i < 4; i++) {
        await hosts[i]!.call(`/api/games/${rooms[i]!.gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
        expect((await hosts[i]!.call(`/api/games/${rooms[i]!.gameId}/start`, { method: "POST" })).status).toBe(200);
      }
      // Room 0 plays two rounds; room 1 surrenders (completed)
      for (let r = 0; r < 2; r++) {
        await hosts[0]!.call(`/api/games/${rooms[0]!.gameId}/ready`, { method: "POST", body: { ready: true } });
      }
      expect((await hosts[1]!.call(`/api/games/${rooms[1]!.gameId}/surrender`, { method: "POST" })).status).toBe(200);

      const rounds = await Promise.all(
        rooms.map(async (room, i) => (await hosts[i]!.call(`/api/games/${room.gameId}/lobby`)).body)
      );
      expect(rounds.map((l) => l.status)).toEqual(["in_progress", "game_over", "in_progress", "in_progress", "lobby"]);
      // Room 1 resolved its round at once when only the bot was left
      expect(rounds.map((l) => l.roundInfo.round)).toEqual([3, 2, 1, 1, 1]);
      expect(rounds.map((l) => l.config.planetCount)).toEqual([6, 8, 10, 12, 14]);

      // Each room's state is its own: a player's token or cookie never works in another room
      expect((await request(port, `/api/games/${rooms[2]!.gameId}/state`, { headers: { "x-player-token": rooms[3]!.token } })).status).toBe(403);
      expect((await hosts[2]!.call(`/api/games/${rooms[3]!.gameId}/state`)).status).toBe(401);
      expect((await hosts[2]!.call(`/api/games/${rooms[2]!.gameId}/state`)).body.seat.id).toBe("player-1");

      // The room list shows every room with its phase
      const list = await hosts[0]!.call("/api/games");
      const byId = Object.fromEntries(list.body.games.map((g: any) => [g.id, g]));
      expect(rooms.map((r) => byId[r.gameId].phase)).toEqual(["active", "completed", "active", "active", "waiting"]);
      expect(byId[rooms[0]!.gameId].mySeatId).toBe("player-1");
      expect(byId[rooms[1]!.gameId].mySeatId).toBeNull();
      expect(byId[rooms[4]!.gameId]).toMatchObject({ hostName: "Host 5", openSeats: 1 });
    });

    it("lets a player create a room while another room's host is AFK, and lets one profile hold seats in several rooms", async () => {
      const afk = new BrowserProfile(port);
      await createRoom(afk, "Afk");
      const player = new BrowserProfile(port);
      const a = await createRoom(player, "Busy");
      const b = await createRoom(player, "Busy");
      expect(a.gameId).not.toBe(b.gameId);
      const rooms = (await player.call("/api/session")).body.rooms.map((r: any) => r.gameId);
      expect(rooms).toEqual(expect.arrayContaining([a.gameId, b.gameId]));
    });

    it("lets only the host close a waiting room, and never a running one", async () => {
      const host = new BrowserProfile(port);
      const guest = new BrowserProfile(port);
      const waiting = await createRoom(host, "Closer");
      await guest.call(`/api/games/${waiting.gameId}/join`, { method: "POST", body: { name: "Guest" } });
      expect((await guest.call(`/api/games/${waiting.gameId}/close`, { method: "POST" })).status).toBe(403);
      expect((await host.call(`/api/games/${waiting.gameId}/close`, { method: "POST" })).status).toBe(200);
      expect((await host.call(`/api/games/${waiting.gameId}/lobby`)).status).toBe(404);

      const running = await createRoom(host, "Closer");
      await host.call(`/api/games/${running.gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await host.call(`/api/games/${running.gameId}/start`, { method: "POST" });
      expect((await host.call(`/api/games/${running.gameId}/close`, { method: "POST" })).status).toBe(409);
    });

    it("refuses a room beyond the server's room limit", async () => {
      const small = createHttpServer({ maxRooms: 2 });
      await new Promise<void>((resolve) => small.listen(0, "127.0.0.1", () => resolve()));
      const smallPort = (small.address() as { port: number }).port;
      try {
        for (let i = 0; i < 2; i++) expect((await request(smallPort, "/api/games", { method: "POST", body: {} })).status).toBe(201);
        expect((await request(smallPort, "/api/games", { method: "POST", body: {} })).status).toBe(409);
      } finally {
        await new Promise<void>((resolve) => small.close(() => resolve()));
      }
    });
  });

  describe("surrender and spectators over HTTP", () => {
    const startThreePlayerGame = async (config: Record<string, unknown> = {}) => {
      const p1 = new BrowserProfile(port);
      const p2 = new BrowserProfile(port);
      const { gameId } = await createRoom(p1, "One", { playerCount: 3, planetCount: 9, ...config });
      await p2.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Two" } });
      for (const p of [p1, p2]) await p.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await p1.call(`/api/games/${gameId}/start`, { method: "POST" });
      return { gameId, p1, p2 };
    };

    it("turns a surrendered player into a spectator who sees the whole map in a casual game", async () => {
      const { gameId, p2 } = await startThreePlayerGame();
      const before = await p2.call(`/api/games/${gameId}/state`);
      const hidden = Object.values(before.body.view.planets).filter((p: any) => p.forces === null || p.forces === undefined);
      expect(hidden.length).toBeGreaterThan(0);

      expect((await p2.call(`/api/games/${gameId}/surrender`, { method: "POST" })).status).toBe(200);
      const after = await p2.call(`/api/games/${gameId}/state`);
      expect(after.body.spectator).toBe(true);
      expect(after.body.spectatorReveal).toBe(true);
      expect(after.body.seat.surrendered).toBe(true);
      expect(Object.values(after.body.view.planets).every((p: any) => typeof p.forces === "number")).toBe(true);
      // Cards of other players are DEV-only, never for spectators
      expect(after.body.view.allCards).toBeUndefined();
    });

    it("keeps the fog for players who are out of a competitive game", async () => {
      const { gameId, p2 } = await startThreePlayerGame({ matchType: "competitive" });
      await p2.call(`/api/games/${gameId}/surrender`, { method: "POST" });
      const after = await p2.call(`/api/games/${gameId}/state`);
      expect(after.body.spectator).toBe(true);
      expect(after.body.spectatorReveal).toBe(false);
      expect(Object.values(after.body.view.planets).some((p: any) => typeof p.forces !== "number")).toBe(true);
    });

    it("refuses orders, ready, pause and a second surrender from a spectator", async () => {
      const { gameId, p1, p2 } = await startThreePlayerGame();
      const state = await p2.call(`/api/games/${gameId}/state`);
      const home = Object.values(state.body.view.planets).find((p: any) => p.ownerId === "player-2") as any;
      await p2.call(`/api/games/${gameId}/surrender`, { method: "POST" });

      const orders = await p2.call(`/api/games/${gameId}/orders`, {
        method: "POST",
        body: { orders: [{ type: "GENERATE", playerId: "player-2", planetId: home.id }] },
      });
      expect(orders.status).toBe(400);
      expect((await p2.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } })).body.success).toBe(false);
      expect((await p2.call(`/api/games/${gameId}/pause`, { method: "POST" })).status).toBe(409);
      expect((await p2.call(`/api/games/${gameId}/surrender`, { method: "POST" })).status).toBe(409);

      // The surrender lands with the next resolution; the remaining human's ready resolves the round
      await p1.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });
      const p1State = await p1.call(`/api/games/${gameId}/state`);
      expect(p1State.body.roundInfo.round).toBe(2);
      expect(p1State.body.view.planets[home.id].ownerId).not.toBe("player-2");
      expect(p1State.body.eventLog.some((e: any) => e.type === "PLAYER_SURRENDERED" && e.playerId === "player-2")).toBe(true);
    });

    it("does not stop a running game when its creator leaves", async () => {
      const { gameId, p1, p2 } = await startThreePlayerGame();
      expect((await p1.call(`/api/games/${gameId}/quit`, { method: "POST", body: { permanent: true } })).body.gameDeleted).toBe(false);
      const lobby = await p2.call(`/api/games/${gameId}/lobby`);
      expect(lobby.body.status).toBe("in_progress");
      expect(lobby.body.creatorSeatId).toBe("player-2");
      await p2.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });
      expect((await p2.call(`/api/games/${gameId}/state`)).body.roundInfo.round).toBe(2);
    });
  });

  describe("planet count validation on the server", () => {
    it("rejects planet counts that are not multiples of the player count or beyond 100", async () => {
      for (const [playerCount, planetCount] of [[4, 21], [4, 22], [3, 100], [2, 102], [4, 104]]) {
        const res = await request(port, "/api/games", { method: "POST", body: { config: { playerCount, planetCount } } });
        expect(res.status).toBe(400);
        expect(res.body.details.map((d: any) => d.field)).toContain("planetCount");
      }
    });

    it("accepts the 100-planet maps and rejects an invalid lobby edit", async () => {
      const host = new BrowserProfile(port);
      const { gameId } = await createRoom(host, "Big", { playerCount: 4, planetCount: 100 });
      expect((await host.call(`/api/games/${gameId}/lobby`)).body.mapPreview.planets).toHaveLength(100);
      const bad = await host.call(`/api/games/${gameId}/config`, { method: "POST", body: { config: { playerCount: 3 } } });
      expect(bad.status).toBe(400);
      const good = await host.call(`/api/games/${gameId}/config`, { method: "POST", body: { config: { playerCount: 3, planetCount: 99 } } });
      expect(good.status).toBe(200);
    });
  });
});
