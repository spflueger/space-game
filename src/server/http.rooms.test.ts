import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import { createHttpServer } from "./http.js";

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
 * A browser: it registers a player id on its first call and sends it with every request, like the
 * client keeps it in localStorage (SPEC §7.1). Every tab of the browser is just another call.
 */
class Browser {
  private id = "";
  constructor(private readonly port: number) {}

  async playerId(): Promise<string> {
    if (!this.id) this.id = (await request(this.port, "/api/players", { method: "POST", body: {} })).body.playerId;
    return this.id;
  }

  async call(path: string, options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Res> {
    return request(this.port, path, { ...options, headers: { "x-player-id": await this.playerId(), ...options.headers } });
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

  const createRoom = async (host: Browser, name: string, config: Record<string, unknown> = {}) => {
    const res = await host.call("/api/games", { method: "POST", body: { name, config: { roundDurationSeconds: 300, ...config } } });
    expect(res.status).toBe(201);
    return res.body as { gameId: string; seatId: string };
  };

  describe("player ids", () => {
    it("registers a player with a server-generated id and a name", async () => {
      const res = await request(port, "/api/players", { method: "POST", body: { name: " Ada " } });
      expect(res.status).toBe(201);
      expect(res.body.playerId).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.name).toBe("Ada");
      const me = await request(port, "/api/players/me", { headers: { "x-player-id": res.body.playerId } });
      expect(me.body).toEqual({ playerId: res.body.playerId, name: "Ada", rooms: [] });
      const renamed = await request(port, "/api/players/me", {
        method: "POST",
        headers: { "x-player-id": res.body.playerId },
        body: { name: "Grace" },
      });
      expect(renamed.body.name).toBe("Grace");
    });

    it("answers 401 to a missing or unknown player id", async () => {
      expect((await request(port, "/api/players/me")).status).toBe(401);
      const unknown = await request(port, "/api/games", { method: "POST", headers: { "x-player-id": "nobody" }, body: {} });
      expect(unknown.status).toBe(401);
      expect(unknown.body.code).toBe("unknown_player");
    });

    it("gives every tab of a browser the same seat, and joining again never a second one", async () => {
      const browser = new Browser(port);
      const created = await createRoom(browser, "Ada");

      const me = await browser.call("/api/players/me");
      expect(me.body.name).toBe("Ada");
      expect(me.body.rooms).toEqual([expect.objectContaining({ gameId: created.gameId, seatId: "player-1", phase: "waiting" })]);
      expect((await browser.call(`/api/games/${created.gameId}/lobby`)).body.mySeatId).toBe("player-1");

      const ready = await browser.call(`/api/games/${created.gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      expect(ready.body.seatId).toBe("player-1");

      const again = await browser.call(`/api/games/${created.gameId}/join`, { method: "POST", body: { name: "Ada" } });
      expect(again.body.seatId).toBe("player-1");
      const seats = (await browser.call(`/api/games/${created.gameId}/lobby`)).body.seats;
      expect(Object.values(seats).filter((s: any) => !s.isBot)).toHaveLength(1);
    });

    it("keeps different players separate", async () => {
      const alice = new Browser(port);
      const bob = new Browser(port);
      const { gameId } = await createRoom(alice, "Alice");
      const join = await bob.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Bob" } });
      expect(join.body.seatId).toBe("player-2");

      expect((await alice.call(`/api/games/${gameId}/lobby`)).body.mySeatId).toBe("player-1");
      expect((await bob.call(`/api/games/${gameId}/lobby`)).body.mySeatId).toBe("player-2");
      expect((await bob.call("/api/players/me")).body.rooms.map((r: any) => r.seatId)).toEqual(["player-2"]);

      // Without a player id: no seat; a seat id as player id proves nothing
      expect((await request(port, `/api/games/${gameId}/lobby`)).body.mySeatId).toBeNull();
      expect((await request(port, `/api/games/${gameId}/state`)).status).toBe(401);
      expect((await request(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": "player-1" } })).status).toBe(401);
    });

    it("moves the seat with a seat switch and loses it when kicked", async () => {
      const host = new Browser(port);
      const guest = new Browser(port);
      const { gameId } = await createRoom(host, "Host", { playerCount: 3, planetCount: 9 });
      await guest.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Guest" } });
      const moved = await guest.call(`/api/games/${gameId}/claim-slot`, { method: "POST", body: { seatId: "player-3" } });
      expect(moved.body.seatId).toBe("player-3");
      expect((await guest.call(`/api/games/${gameId}/lobby`)).body.mySeatId).toBe("player-3");

      await host.call(`/api/games/${gameId}/kick`, { method: "POST", body: { seatId: "player-3" } });
      expect((await guest.call(`/api/games/${gameId}/lobby`)).body.mySeatId).toBeNull();
      expect((await guest.call("/api/players/me")).body.rooms).toEqual([]);
      expect((await guest.call(`/api/games/${gameId}/state`)).status).toBe(403);
    });

    it("shares the queued orders and everyone's ready ticks with every tab", async () => {
      const browser = new Browser(port);
      const { gameId } = await createRoom(browser, "Planner", { playerCount: 3, planetCount: 9 });
      const other = new Browser(port);
      await other.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Other" } });
      await browser.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await other.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      expect((await browser.call(`/api/games/${gameId}/start`, { method: "POST" })).status).toBe(200);

      const state = await browser.call(`/api/games/${gameId}/state`);
      const home = Object.values(state.body.view.planets).find((p: any) => p.ownerId === "player-1") as any;
      const orders = [{ type: "GENERATE", playerId: "player-1", planetId: home.id }];
      expect((await browser.call(`/api/games/${gameId}/orders`, { method: "POST", body: { orders } })).status).toBe(200);
      await other.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });

      // "Another tab": same player id, fresh request
      const tab2 = await browser.call(`/api/games/${gameId}/state`);
      expect(tab2.body.pendingOrders).toEqual(orders);
      expect(tab2.body.seats["player-2"].ready).toBe(true);
      expect(tab2.body.seats["player-1"].ready).toBe(false);
      expect(tab2.body.seats["player-1"].ownerId).toBeUndefined();
      expect(JSON.stringify(tab2.body)).not.toContain(await other.playerId());
    });
  });

  describe("multiple rooms", () => {
    it("runs five rooms side by side without any interference", async () => {
      const hosts = Array.from({ length: 5 }, () => new Browser(port));
      const rooms: Array<{ gameId: string }> = [];
      for (let i = 0; i < hosts.length; i++) {
        rooms.push(await createRoom(hosts[i]!, `Host ${i + 1}`, { seed: 100 + i, planetCount: 6 + 2 * i }));
      }
      expect(new Set(rooms.map((r) => r.gameId)).size).toBe(5);
      expect(rooms.every((r) => /^game-[0-9a-z]{6}$/.test(r.gameId))).toBe(true);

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

      // Each room's state is its own: a player's seat never works in another room
      expect((await hosts[3]!.call(`/api/games/${rooms[2]!.gameId}/state`)).status).toBe(403);
      expect((await hosts[2]!.call(`/api/games/${rooms[3]!.gameId}/state`)).status).toBe(403);
      expect((await hosts[2]!.call(`/api/games/${rooms[2]!.gameId}/state`)).body.seat.id).toBe("player-1");

      // The room list shows every room with its phase
      const list = await hosts[0]!.call("/api/games");
      const byId = Object.fromEntries(list.body.games.map((g: any) => [g.id, g]));
      expect(rooms.map((r) => byId[r.gameId].phase)).toEqual(["active", "completed", "active", "active", "waiting"]);
      expect(byId[rooms[0]!.gameId].mySeatId).toBe("player-1");
      expect(byId[rooms[1]!.gameId].mySeatId).toBeNull();
      expect(byId[rooms[4]!.gameId]).toMatchObject({ hostName: "Host 5", openSeats: 1 });
      // Newer rooms have a later (or equal) creation time
      const times = rooms.map((r) => byId[r.gameId].createdAt as number);
      expect([...times].sort((x, y) => x - y)).toEqual(times);
    });

    it("lets a player create a room while another room's host is AFK, and lets one player hold seats in several rooms", async () => {
      const afk = new Browser(port);
      await createRoom(afk, "Afk");
      const player = new Browser(port);
      const a = await createRoom(player, "Busy");
      const b = await createRoom(player, "Busy");
      expect(a.gameId).not.toBe(b.gameId);
      const rooms = (await player.call("/api/players/me")).body.rooms.map((r: any) => r.gameId);
      expect(rooms).toEqual(expect.arrayContaining([a.gameId, b.gameId]));
    });

    it("lets only the host close a waiting room, and never a running one", async () => {
      const host = new Browser(port);
      const guest = new Browser(port);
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
        const browser = new Browser(smallPort);
        for (let i = 0; i < 2; i++) expect((await browser.call("/api/games", { method: "POST", body: {} })).status).toBe(201);
        expect((await browser.call("/api/games", { method: "POST", body: {} })).status).toBe(409);
      } finally {
        await new Promise<void>((resolve) => small.close(() => resolve()));
      }
    });
  });

  describe("surrender and spectators over HTTP", () => {
    const startThreePlayerGame = async (config: Record<string, unknown> = {}) => {
      const p1 = new Browser(port);
      const p2 = new Browser(port);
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

  describe("watchers over HTTP (SPEC §3.5 \"Watching\")", () => {
    it("lets anyone watch a casual game live with the whole map and the full log, never the cards", async () => {
      const host = new Browser(port);
      const watcher = new Browser(port);
      const { gameId } = await createRoom(host, "Host", { cardMode: "commandDeck" });
      expect((await watcher.call("/api/games")).body.games.find((g: any) => g.id === gameId)).toMatchObject({ canWatch: true, watching: false });

      const watch = await watcher.call(`/api/games/${gameId}/watch`, { method: "POST" });
      expect(watch.status).toBe(200);
      expect(watch.body.spectatorId).toBe("spectator-1");
      const lobby = await watcher.call(`/api/games/${gameId}/lobby`);
      expect(lobby.body).toMatchObject({ mySeatId: null, mySpectatorId: "spectator-1" });
      expect(lobby.body.spectators).toEqual([{ id: "spectator-1", name: "Spectator", resigned: false }]);
      expect(JSON.stringify(lobby.body)).not.toContain(await watcher.playerId());

      await host.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await host.call(`/api/games/${gameId}/start`, { method: "POST" });
      await host.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });
      // Command Deck: the second ready ends the market phase (DDR-013 §1)
      await host.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });

      const state = await watcher.call(`/api/games/${gameId}/state`);
      expect(state.status).toBe(200);
      expect(state.body).toMatchObject({ watching: true, spectator: true, spectatorReveal: true, pendingOrders: [] });
      expect(Object.values(state.body.view.planets).every((p: any) => typeof p.forces === "number")).toBe(true);
      expect(state.body.view.allCards).toBeUndefined();
      expect(state.body.view.cards).toBeUndefined();
      expect(state.body.eventLog.length).toBeGreaterThan(0);

      // Watchers never act
      expect((await watcher.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } })).status).toBe(403);
      expect((await watcher.call(`/api/games/${gameId}/pause`, { method: "POST" })).status).toBe(403);
      const lobbyAfter = await watcher.call(`/api/games/${gameId}/lobby`);
      expect(lobbyAfter.body.onlineSeatIds).toEqual(["player-1"]);

      expect((await watcher.call(`/api/games/${gameId}/unwatch`, { method: "POST" })).body.wasWatching).toBe(true);
      expect((await watcher.call(`/api/games/${gameId}/state`)).status).toBe(403);
    });

    it("shows a watcher the whole Deep Space map and the past rounds, never the cards", async () => {
      const host = new Browser(port);
      const watcher = new Browser(port);
      const { gameId } = await createRoom(host, "Host", { deepSpace: true, cardMode: "commandDeck", actionBudgetMode: "deck" });
      await watcher.call(`/api/games/${gameId}/watch`, { method: "POST" });
      await host.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await host.call(`/api/games/${gameId}/start`, { method: "POST" });

      const state = await watcher.call(`/api/games/${gameId}/state`);
      const hostView = await host.call(`/api/games/${gameId}/state`);
      const all = Object.keys(state.body.view.planets);
      expect(all.length).toBeGreaterThan(Object.keys(hostView.body.view.planets).length);
      expect(Object.values(state.body.view.planets).every((p: any) => typeof p.forces === "number")).toBe(true);

      await host.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });
      // Command Deck: the second ready ends the market phase (DDR-013 §1)
      await host.call(`/api/games/${gameId}/ready`, { method: "POST", body: { ready: true } });
      const history = await watcher.call(`/api/games/${gameId}/history`);
      expect(history.status).toBe(200);
      expect(history.body.rounds.length).toBe(1);
      expect(history.body.rounds[0].stateBefore.cards).toBeUndefined();
      expect(history.body.currentState.cards).toBeUndefined();
      expect(history.body.currentState.planets).toBeDefined();
      // The host still has no history while the game runs
      expect((await host.call(`/api/games/${gameId}/history`)).status).toBe(403);
    });

    it("limits outside watchers to maxSpectators and lets the host remove one", async () => {
      const small = createHttpServer({ maxSpectators: 1 });
      await new Promise<void>((resolve) => small.listen(0, "127.0.0.1", () => resolve()));
      const smallPort = (small.address() as { port: number }).port;
      try {
        const host = new Browser(smallPort);
        const { gameId } = (await host.call("/api/games", { method: "POST", body: { name: "Host" } })).body;
        const first = new Browser(smallPort);
        const second = new Browser(smallPort);
        expect((await first.call(`/api/games/${gameId}/watch`, { method: "POST" })).status).toBe(200);
        expect((await second.call(`/api/games/${gameId}/watch`, { method: "POST" })).status).toBe(409);
        expect((await host.call("/api/games")).body.games[0].canWatch).toBe(false);
        // Only the host removes watchers
        expect((await second.call(`/api/games/${gameId}/kick`, { method: "POST", body: { spectatorId: "spectator-1" } })).status).toBe(403);
        expect((await host.call(`/api/games/${gameId}/kick`, { method: "POST", body: { spectatorId: "spectator-1" } })).status).toBe(200);
        expect((await second.call(`/api/games/${gameId}/watch`, { method: "POST" })).status).toBe(200);
      } finally {
        await new Promise<void>((resolve) => small.close(() => resolve()));
      }
    });

    it("lets a watcher take a free seat, which ends watching, and refuses watching from a seat", async () => {
      const host = new Browser(port);
      const guest = new Browser(port);
      const { gameId } = await createRoom(host, "Host");
      expect((await host.call(`/api/games/${gameId}/watch`, { method: "POST" })).status).toBe(409);
      await guest.call(`/api/games/${gameId}/watch`, { method: "POST" });
      const join = await guest.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Guest" } });
      expect(join.body.seatId).toBe("player-2");
      const lobby = await guest.call(`/api/games/${gameId}/lobby`);
      expect(lobby.body).toMatchObject({ mySeatId: "player-2", mySpectatorId: null, spectators: [] });
    });

    it("refuses watchers in competitive games, where a resigned player leaves the room", async () => {
      const host = new Browser(port);
      const guest = new Browser(port);
      const { gameId } = await createRoom(host, "Host", { matchType: "competitive", playerCount: 3, planetCount: 9 });
      expect((await guest.call("/api/games")).body.games.find((g: any) => g.id === gameId).canWatch).toBe(false);
      expect((await guest.call(`/api/games/${gameId}/watch`, { method: "POST" })).status).toBe(409);

      await guest.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Guest" } });
      for (const p of [host, guest]) await p.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
      await host.call(`/api/games/${gameId}/start`, { method: "POST" });
      const quit = await guest.call(`/api/games/${gameId}/quit`, { method: "POST", body: { permanent: true } });
      expect(quit.body.watching).toBe(false);
      expect((await guest.call(`/api/games/${gameId}/state`)).status).toBe(403);
    });

    it("lets a resigned player of a casual game watch on, outside the limit", async () => {
      const small = createHttpServer({ maxSpectators: 0 });
      await new Promise<void>((resolve) => small.listen(0, "127.0.0.1", () => resolve()));
      const smallPort = (small.address() as { port: number }).port;
      try {
        const host = new Browser(smallPort);
        const guest = new Browser(smallPort);
        const { gameId } = (await host.call("/api/games", { method: "POST", body: { name: "Host", config: { playerCount: 3, planetCount: 9 } } })).body;
        await guest.call(`/api/games/${gameId}/join`, { method: "POST", body: { name: "Guest" } });
        for (const p of [host, guest]) await p.call(`/api/games/${gameId}/lobby/ready`, { method: "POST", body: { ready: true } });
        await host.call(`/api/games/${gameId}/start`, { method: "POST" });
        const quit = await guest.call(`/api/games/${gameId}/quit`, { method: "POST", body: { permanent: true } });
        expect(quit.body.watching).toBe(true);
        const lobby = await guest.call(`/api/games/${gameId}/lobby`);
        expect(lobby.body.spectators).toEqual([{ id: "spectator-1", name: "Guest", resigned: true }]);
        expect((await guest.call(`/api/games/${gameId}/state`)).body.watching).toBe(true);
        expect((await guest.call(`/api/games/${gameId}/history`)).status).toBe(200);
        expect((await guest.call("/api/players/me")).body.rooms).toEqual([
          expect.objectContaining({ gameId, seatId: null, watching: true }),
        ]);
      } finally {
        await new Promise<void>((resolve) => small.close(() => resolve()));
      }
    });
  });

  describe("planet count validation on the server", () => {
    it("rejects planet counts that are not multiples of the player count or beyond 100", async () => {
      for (const [playerCount, planetCount] of [[4, 21], [4, 22], [3, 100], [2, 102], [4, 104]]) {
        const res = await new Browser(port).call("/api/games", { method: "POST", body: { config: { playerCount, planetCount } } });
        expect(res.status).toBe(400);
        expect(res.body.details.map((d: any) => d.field)).toContain("planetCount");
      }
    });

    it("accepts the 100-planet maps and rejects an invalid lobby edit", async () => {
      const host = new Browser(port);
      const { gameId } = await createRoom(host, "Big", { playerCount: 4, planetCount: 100 });
      expect((await host.call(`/api/games/${gameId}/lobby`)).body.mapPreview.planets).toHaveLength(100);
      const bad = await host.call(`/api/games/${gameId}/config`, { method: "POST", body: { config: { playerCount: 3 } } });
      expect(bad.status).toBe(400);
      const good = await host.call(`/api/games/${gameId}/config`, { method: "POST", body: { config: { playerCount: 3, planetCount: 99 } } });
      expect(good.status).toBe(200);
    });
  });
});
