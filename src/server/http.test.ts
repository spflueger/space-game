import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHttpServer } from "./http.js";

/**
 * Creating or joining a room needs a registered player (SPEC §7.1). A test call without a player id
 * acts as a new player: it registers one first and returns its id in the body as `playerId`.
 */
async function makeRequest(
  port: number,
  path: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
  }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  const seats = (options?.method ?? "GET") === "POST" && (path === "/api/games" || path.endsWith("/join"));
  if (!seats || options?.headers?.["x-player-id"] !== undefined) return rawRequest(port, path, options);
  const playerId = (await rawRequest(port, "/api/players", { method: "POST", body: {} })).body.playerId as string;
  const res = await rawRequest(port, path, { ...options, headers: { ...options?.headers, "x-player-id": playerId } });
  if (res.status < 300 && res.body && typeof res.body === "object") res.body.playerId = playerId;
  return res;
}

function rawRequest(
  port: number,
  path: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
  }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: options?.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          ...options?.headers,
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          let parsed: any;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({
            status: res.statusCode ?? 500,
            headers: res.headers,
            body: parsed,
          });
        });
      }
    );

    req.on("error", reject);

    if (options?.body) {
      req.write(typeof options.body === "string" ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

describe("HTTP API", () => {
  let server: http.Server;
  let port: number;
  let tempDir: string;

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "space-game-http-test-"));
    fs.writeFileSync(path.join(tempDir, "index.html"), "<h1>Space Game</h1>");
    fs.writeFileSync(path.join(tempDir, "test.txt"), "hello text");

    server = createHttpServer({ staticDir: tempDir, devMode: true });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as any;
        port = addr.port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("responds 200 OK to /healthz", async () => {
    const res = await makeRequest(port, "/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("serves static index.html and files, rejecting traversal and missing files", async () => {
    const resRoot = await makeRequest(port, "/");
    expect(resRoot.status).toBe(200);
    expect(resRoot.body).toContain("<h1>Space Game</h1>");

    const resMissing = await makeRequest(port, "/does-not-exist.html");
    expect(resMissing.status).toBe(404);

    const resTraversal = await makeRequest(port, "/../package.json");
    expect(resTraversal.status).toBe(403);
  });

  it("starts with zero games on initial launch", async () => {
    const listRes = await makeRequest(port, "/api/games");
    expect(listRes.status).toBe(200);
    expect(listRes.body.games).toEqual([]);
  });

  it("creates a game and retrieves fog-filtered player view", async () => {
    // 1. Create game
    const createRes = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { humanPlayerCount: 1 },
    });
    expect(createRes.status).toBe(201);
    const { gameId, playerId, seatId } = createRes.body;
    expect(gameId).toBeDefined();
    expect(playerId).toBeDefined();
    expect(seatId).toBe("player-1");

    // 2. Query state without playerId -> 401
    const unauthRes = await makeRequest(port, `/api/games/${gameId}/state`);
    expect(unauthRes.status).toBe(401);

    // 3. Query state with an unknown player id -> 401, with a player who has no seat here -> 403
    const badTokenRes = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-id": "wrong-id" },
    });
    expect(badTokenRes.status).toBe(401);
    expect(badTokenRes.body.code).toBe("unknown_player");
    const stranger = (await makeRequest(port, "/api/players", { method: "POST", body: {} })).body.playerId;
    const notSeated = await makeRequest(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": stranger } });
    expect(notSeated.status).toBe(403);

    // 4. Query state with correct playerId -> 200 and fog-filtered view
    const stateRes = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-id": playerId },
    });
    expect(stateRes.status).toBe(200);
    expect(stateRes.body.view.playerId).toBe("player-1");
    // Enemy planet (p-1-0) has ownership and forces hidden under fog
    const pEnemy = stateRes.body.view.planets["p-1-0"];
    expect(pEnemy).toBeDefined();
    expect(pEnemy.ownerId).toBeNull();
    expect(pEnemy.forces).toBeNull();
  });

  it("answers order changes with the server's planning numbers and the orders it holds (ADR-002)", async () => {
    const { gameId, playerId } = (await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } })).body;
    const generate = { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" };
    const send = (orders: unknown[]) =>
      makeRequest(port, `/api/games/${gameId}/orders`, { method: "POST", headers: { "x-player-id": playerId }, body: { orders } });

    const accepted = await send([generate]);
    expect(accepted.status).toBe(200);
    const { budget, actionsLeft, forcesLeft } = accepted.body.planning;
    expect(budget).toBeGreaterThan(0);
    expect(actionsLeft).toBe(budget - 1);
    expect(forcesLeft["p-0-0"]).toBeGreaterThan(0);

    // Too many orders: rejected with reasons, and the answer names the orders the server still holds
    const rejected = await send(Array.from({ length: budget + 2 }, () => generate));
    expect(rejected.status).toBe(400);
    expect(rejected.body.rejections[0].reason).toMatch(/budget|GENERATE/);
    expect(rejected.body.pendingOrders).toEqual([generate]);
    expect(rejected.body.planning.actionsLeft).toBe(budget - 1);

    // Ready goes with the orders it locks in (ADR-002 §5): the only human is ready, so the round ends
    const ready = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: { orders: [generate], ready: true },
    });
    expect(ready.status).toBe(200);
    const after = await makeRequest(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": playerId } });
    expect(after.body.roundInfo.round).toBe(2);
  });

  it("validates and accepts orders, then marks ready", async () => {
    const createRes = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false },
    });
    const { gameId, playerId } = createRes.body;

    // Submit invalid orders (exceeding budget)
    const invalidOrders = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: {
        orders: [
          { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
          { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
          { type: "GENERATE", playerId: "player-1", planetId: "p-0-0" },
        ],
      },
    });
    expect(invalidOrders.status).toBe(400);

    // Submit valid order
    const validOrderRes = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: {
        orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }],
      },
    });
    expect(validOrderRes.status).toBe(200);

    // Mark ready
    const readyRes = await makeRequest(port, `/api/games/${gameId}/ready`, {
      method: "POST",
      headers: { "x-player-id": playerId },
    });
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.success).toBe(true);

    // Unready via POST /unready
    const unreadyRes = await makeRequest(port, `/api/games/${gameId}/unready`, {
      method: "POST",
      headers: { "x-player-id": playerId },
    });
    expect(unreadyRes.status).toBe(200);
    expect(unreadyRes.body.ready).toBe(false);

    // Submitting modified orders resets ready status
    await makeRequest(port, `/api/games/${gameId}/ready`, {
      method: "POST",
      headers: { "x-player-id": playerId },
    });
    const orderRes = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: {
        orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }],
      },
    });
    expect(orderRes.status).toBe(200);
    expect(orderRes.body.ready).toBe(false);
  });

  it("pauses and resumes the round timer, and reports it in roundInfo", async () => {
    const createRes = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false },
    });
    const { gameId, playerId } = createRes.body;
    const post = (sub: string, headers: Record<string, string> = { "x-player-id": playerId }) =>
      makeRequest(port, `/api/games/${gameId}/${sub}`, { method: "POST", headers });

    expect((await post("pause", {})).status).toBe(401);
    expect((await post("pause", { "x-player-id": "nope" })).status).toBe(401);
    expect((await post("resume")).status).toBe(409); // not paused yet

    const pauseRes = await post("pause");
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.roundInfo).toMatchObject({ paused: true, pausedBy: "player-1" });
    expect(pauseRes.body.roundInfo.timeRemainingMs).toBeGreaterThan(0);
    expect((await post("pause")).status).toBe(409); // already paused

    // Ready while paused does not resolve the round
    await post("ready");
    const state = await makeRequest(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": playerId } });
    expect(state.body.roundInfo).toMatchObject({ round: 1, paused: true, pausedBy: "player-1" });

    // Resume: everyone is still ready, so the round resolves right away
    const resumeRes = await post("resume");
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.roundInfo).toMatchObject({ round: 2, paused: false });
    expect(resumeRes.body.roundInfo.pausedBy).toBeUndefined();
  });

  describe("DEV game history", () => {
    it("requires a player seated in this game", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId } = body;
      expect((await makeRequest(port, `/api/games/${gameId}/history`)).status).toBe(401);
      const wrong = await makeRequest(port, `/api/games/${gameId}/history`, { headers: { "x-player-id": "nope" } });
      expect(wrong.status).toBe(401);
      const other = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
      const crossGame = await makeRequest(port, `/api/games/${gameId}/history`, {
        headers: { "x-player-id": other.body.playerId },
      });
      expect(crossGame.status).toBe(403);
      expect((await makeRequest(port, `/api/games/${gameId}/history?download=1`)).status).toBe(401);
    });

    it("returns config, seats without player ids, every round record and the current state", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId, playerId } = body;
      const headers = { "x-player-id": playerId };
      await makeRequest(port, `/api/games/${gameId}/orders`, {
        method: "POST",
        headers,
        body: { orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }] },
      });
      await makeRequest(port, `/api/games/${gameId}/ready`, { method: "POST", headers, body: {} });

      const history = await makeRequest(port, `/api/games/${gameId}/history`, { headers });
      expect(history.status).toBe(200);
      expect(history.headers["content-disposition"]).toBeUndefined();
      const record = history.body;
      expect(record.format).toBe("space-game-record/1");
      expect(record.config.seed).toBeDefined();
      expect(Object.keys(record.seats)).toEqual(["player-1", "player-2"]);
      expect(JSON.stringify(record.seats)).not.toContain("token");
      expect(record.rounds).toHaveLength(1);
      expect(record.rounds[0].round).toBe(1);
      expect(record.rounds[0].orders["player-1"]).toEqual([{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }]);
      expect(record.rounds[0].orders["player-2"].length).toBeGreaterThan(0);
      expect(record.rounds[0].stateBefore.planets["p-1-0"].forces).toBe(10); // enemy home, unfiltered
      expect(record.currentState.round).toBe(2);
    });

    it("offers the record as a download", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId, playerId } = body;
      const download = await makeRequest(port, `/api/games/${gameId}/history?download=1`, {
        headers: { "x-player-id": playerId },
      });
      expect(download.status).toBe(200);
      expect(download.headers["content-disposition"]).toBe(
        `attachment; filename="space-game-${gameId}-round-1.json"`
      );
      expect(download.body.rounds).toEqual([]);
      expect(download.body.currentState.round).toBe(1);
    });
  });

  describe("DEV viewer indicator (T99)", () => {
    it("tells every player which seat fetched hidden data, without player ids", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false, humanPlayerCount: 2 },
      });
      const { gameId, playerId } = body;
      const lobbyBefore = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(lobbyBefore.body.seats["player-1"].devViewing).toBe(false);
      expect(lobbyBefore.body.seats["player-2"].devViewing).toBe(false);

      // A normal state request does not count
      await makeRequest(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": playerId } });
      expect((await makeRequest(port, `/api/games/${gameId}/lobby`)).body.seats["player-1"].devViewing).toBe(false);

      await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, { headers: { "x-player-id": playerId } });
      const lobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(lobby.body.seats["player-1"].devViewing).toBe(true);
      expect(lobby.body.seats["player-2"].devViewing).toBe(false);
      expect(JSON.stringify(lobby.body.seats)).not.toContain(playerId);
    });

    it("counts the history endpoint as DEV view too", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId, playerId } = body;
      await makeRequest(port, `/api/games/${gameId}/history`, { headers: { "x-player-id": playerId } });
      const lobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(lobby.body.seats["player-1"].devViewing).toBe(true);
    });
  });

  describe("Command Deck over HTTP (DDR-004 §7)", () => {
    it("sends a player only their own cards, every player's only in the DEV view, and accepts card orders", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false, config: { cardMode: "commandDeck" } },
      });
      const { gameId, playerId } = body;
      const normal = await makeRequest(port, `/api/games/${gameId}/state`, { headers: { "x-player-id": playerId } });
      expect(normal.body.view.cards.hand).toHaveLength(5);
      expect(normal.body.view.allCards).toBeUndefined();
      expect(normal.body.view.cardMode).toBe("commandDeck");

      const dev = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, { headers: { "x-player-id": playerId } });
      expect(Object.keys(dev.body.view.allCards).sort()).toEqual(["player-1", "player-2"]);

      const hand: string[] = normal.body.view.cards.hand;
      const trade = hand.includes("trade");
      const orders = trade
        ? [{ type: "PLAY_CARD", playerId: "player-1", planetId: "", cardId: "trade" }]
        : [{ type: "PLAY_CARD", playerId: "player-1", planetId: "p-0-0", cardId: hand[0], targets: { produce: "p-0-0", assault: "p-1-0" } }];
      const res = await makeRequest(port, `/api/games/${gameId}/orders`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { orders },
      });
      expect(res.status).toBe(200);

      const gen = await makeRequest(port, `/api/games/${gameId}/orders`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }] },
      });
      expect(gen.status).toBe(400);
    });
  });

  it("plays a Draw card at once over /instant-play and counts it in later orders (DDR-010 §3)", async () => {
    const { body } = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false, config: { cardMode: "commandDeck", actionBudgetMode: "deck", startingDeck: { logisticsHub: 3, trade: 3 } } },
    });
    const { gameId, playerId } = body;
    const headers = { "x-player-id": playerId };
    const post = (b: unknown) => makeRequest(port, `/api/games/${gameId}/instant-play`, { method: "POST", headers, body: b });
    const hand: string[] = (await makeRequest(port, `/api/games/${gameId}/state`, { headers })).body.view.cards.hand;
    expect(hand).toContain("logisticsHub");

    expect((await post({})).status).toBe(400);
    expect((await post({ order: { type: "PLAY_CARD", cardId: "logisticsHub", targets: { x: 1 } } })).status).toBe(400);
    const notDraw = await post({ order: { type: "PLAY_CARD", playerId: "player-1", planetId: "", cardId: "trade" } });
    expect(notDraw.status).toBe(409);

    const ok = await post({ order: { type: "PLAY_CARD", playerId: "player-1", planetId: "", cardId: "logisticsHub" } });
    expect(ok.status).toBe(200);
    expect(ok.body.drawn).toHaveLength(1);
    const view = (await makeRequest(port, `/api/games/${gameId}/state`, { headers })).body.view;
    expect(view.cards.locked).toEqual([expect.objectContaining({ cardId: "logisticsHub", locked: true })]);
    expect(view.cards.hand).toHaveLength(5);

    // 3 actions, the Hub used 1 and gave 2: 4 Scans fit, a 5th does not
    const home = Object.values(view.planets as Record<string, { id: string; ownerId: string }>).find((p) => p.ownerId === "player-1")!.id;
    const scans = (n: number) => Array.from({ length: n }, () => ({ type: "SCAN", playerId: "player-1", planetId: home }));
    const orders = (n: number) => makeRequest(port, `/api/games/${gameId}/orders`, { method: "POST", headers, body: { orders: scans(n) } });
    expect((await orders(4)).status).toBe(200);
    expect((await orders(5)).status).toBe(400);
  });

  it("validates the room's deck settings and deals from them (DDR-004 §3)", async () => {
    const bad = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false, config: { cardMode: "commandDeck", startingDeck: { supply: 2, laser: 1 } } },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.details.map((d: { field: string }) => d.field)).toContain("startingDeck");
    const small = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false, config: { cardMode: "commandDeck", startingDeck: { supply: 4 } } },
    });
    expect(small.status).toBe(400);

    const ok = await makeRequest(port, "/api/games", {
      method: "POST",
      body: {
        startInLobby: false,
        config: { cardMode: "commandDeck", startingDeck: { strike: 7 }, marketDeck: { courier: 3, raider: 0 } },
      },
    });
    expect(ok.status).toBe(201);
    const st = await makeRequest(port, `/api/games/${ok.body.gameId}/state`, { headers: { "x-player-id": ok.body.playerId } });
    expect(new Set(st.body.view.cards.hand)).toEqual(new Set(["strike"]));
    expect(st.body.view.cards.offers).toEqual(["courier", "courier", "courier"]);
  });

  it("withholds planet owners from the public map preview while the game runs", async () => {
    const lobbyGame = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: true } });
    const lobbyPreview = await makeRequest(port, `/api/games/${lobbyGame.body.gameId}/map-preview`);
    // Before the start the preview shows the starting capitals
    expect(lobbyPreview.body.planets.filter((p: { ownerId: string | null }) => p.ownerId)).toHaveLength(2);

    const running = await makeRequest(port, "/api/games", { method: "POST", body: { startInLobby: false } });
    const { gameId } = running.body;
    const preview = await makeRequest(port, `/api/games/${gameId}/map-preview`);
    const lobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
    expect(lobby.body.status).toBe("in_progress");
    for (const planets of [preview.body.planets, lobby.body.mapPreview.planets]) {
      expect(planets.length).toBeGreaterThan(0);
      expect(planets.every((p: { ownerId: string | null }) => p.ownerId === null)).toBe(true);
    }
    // The map structure itself stays public
    expect(preview.body.routes.length).toBeGreaterThan(0);
  });

  it("supports dev mode revealAll and game restart with config update", async () => {
    const createRes = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { startInLobby: false },
    });
    const { gameId, playerId } = createRes.body;

    // 1. Get state normally -> enemy ownership and forces masked under fog
    const normalState = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-id": playerId },
    });
    // Find the enemy home planet (p-1-0 in 2-player game)
    const enemyPlanetId = "p-1-0";
    expect(normalState.body.view.planets[enemyPlanetId].ownerId).toBeNull();
    expect(normalState.body.view.planets[enemyPlanetId].forces).toBeNull();

    // 2. Get state with revealAll=true -> enemy forces and ownership revealed
    const devState = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
      headers: { "x-player-id": playerId },
    });
    expect(devState.body.view.planets[enemyPlanetId].ownerId).toBe("player-2");
    expect(devState.body.view.planets[enemyPlanetId].forces).toBeGreaterThan(0);

    // 3. GET /api/games/:id/config
    const configRes = await makeRequest(port, `/api/games/${gameId}/config`, {
      headers: { "x-player-id": playerId },
    });
    expect(configRes.status).toBe(200);
    expect(configRes.body.config.startingForces).toBeDefined();

    // 4. POST /api/games/:id/restart with new config
    const restartRes = await makeRequest(port, `/api/games/${gameId}/restart`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: {
        config: {
          startingForces: 25,
          seed: 42,
        },
      },
    });
    expect(restartRes.status).toBe(200);
    expect(restartRes.body.config.startingForces).toBe(25);
    expect(restartRes.body.config.seed).toBe(42);

    // 5. Query state after restart -> player-1 home has 25 forces
    const restartedState = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-id": playerId },
    });
    const ownPlanetId = Object.keys(restartedState.body.view.planets).find(
      (id) => restartedState.body.view.planets[id].ownerId === "player-1"
    )!;
    expect(restartedState.body.view.planets[ownPlanetId].forces).toBe(25);
  });

  it("returns detailed reasons when config validation fails on create or restart", async () => {
    // 1. Create game with invalid config (e.g. planetCount not divisible by playerCount)
    const invalidCreate = await makeRequest(port, "/api/games", {
      method: "POST",
      body: {
        config: {
          playerCount: 2,
          planetCount: 13,
        },
      },
    });
    expect(invalidCreate.status).toBe(400);
    expect(invalidCreate.body.error).toContain("Invalid game config:");
    expect(invalidCreate.body.error).toContain("planetCount (13) must be divisible by playerCount (2)");
    expect(invalidCreate.body.details).toEqual([
      { field: "planetCount", message: "planetCount (13) must be divisible by playerCount (2)" },
    ]);

    // 2. Restart existing game with invalid config (e.g. fractional extraRoutes and negative forces)
    const validGame = await makeRequest(port, "/api/games", { method: "POST" });
    const { gameId, playerId } = validGame.body;

    const invalidRestart = await makeRequest(port, `/api/games/${gameId}/restart`, {
      method: "POST",
      headers: { "x-player-id": playerId },
      body: {
        config: {
          extraRoutes: 2.5,
          startingForces: -5,
        },
      },
    });
    expect(invalidRestart.status).toBe(400);
    expect(invalidRestart.body.error).toContain("Invalid game config:");
    expect(invalidRestart.body.error).toContain("extraRoutes must be a whole number of route groups between 0 and 4");
    expect(invalidRestart.body.error).toContain("startingForces must be an integer > 0");
    expect(invalidRestart.body.details.length).toBe(2);

    // Ensure session is not destroyed if restart failed
    const checkState = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-id": playerId },
    });
    expect(checkState.status).toBe(200);
  });

  describe("battle log (eventLog)", () => {
    const playRound = async (gameId: string, playerId: string, planetId: string) => {
      await makeRequest(port, `/api/games/${gameId}/orders`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { orders: [{ type: "GENERATE", playerId: "player-1", planetId }] },
      });
      await makeRequest(port, `/api/games/${gameId}/ready`, {
        method: "POST",
        headers: { "x-player-id": playerId },
      });
    };

    const homePlanetId = async (gameId: string, playerId: string) => {
      const res = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-id": playerId },
      });
      return Object.keys(res.body.view.planets).find((id) => res.body.view.planets[id].ownerId === "player-1")!;
    };

    it("starts empty and no longer sends lastEvents", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const state = await makeRequest(port, `/api/games/${body.gameId}/state`, {
        headers: { "x-player-id": body.playerId },
      });
      expect(state.body.eventLog).toEqual([]);
      expect(state.body).not.toHaveProperty("lastEvents");
    });

    it("shows a player only their own actions across rounds", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;
      const home = await homePlanetId(gameId, playerId);

      await playRound(gameId, playerId, home);

      const state = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-id": playerId },
      });
      const log = state.body.eventLog as Array<{ type: string; round: number; playerId?: string }>;

      expect(log.some((e) => e.type === "GENERATE_APPLIED" && e.playerId === "player-1")).toBe(true);
      expect(log.every((e) => e.round === 1)).toBe(true);
      // Only own actions (and public events): never the bot's
      expect(log.filter((e) => e.playerId !== undefined && e.playerId !== "player-1")).toEqual([]);
    });

    it("returns all players' actions with revealAll=true (dev mode)", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;
      const home = await homePlanetId(gameId, playerId);

      await playRound(gameId, playerId, home);

      const dev = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-id": playerId },
      });
      const actors = new Set((dev.body.eventLog as Array<{ playerId?: string }>).map((e) => e.playerId));
      expect(actors.has("player-1")).toBe(true);
      expect(actors.has("player-2")).toBe(true);

      const normal = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-id": playerId },
      });
      expect(dev.body.eventLog.length).toBeGreaterThan(normal.body.eventLog.length);
    });

    it("clears the log when the game is restarted", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;
      const home = await homePlanetId(gameId, playerId);
      await playRound(gameId, playerId, home);

      const restart = await makeRequest(port, `/api/games/${gameId}/restart`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { config: { seed: 7 } },
      });
      expect(restart.status).toBe(200);

      const state = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-id": playerId },
      });
      expect(state.body.eventLog).toEqual([]);
    });
  });

  describe("devMode and anti-cheat gating", () => {
    let prodServer: http.Server;
    let prodPort: number;

    beforeAll(async () => {
      prodServer = createHttpServer({ devMode: false });
      await new Promise<void>((resolve) => {
        prodServer.listen(0, "127.0.0.1", () => {
          const addr = prodServer.address() as any;
          prodPort = addr.port;
          resolve();
        });
      });
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => prodServer.close(() => resolve()));
    });

    it("rejects revealAll in production mode (devMode: false)", async () => {
      const { body } = await makeRequest(prodPort, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;

      const state = await makeRequest(prodPort, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-id": playerId },
      });

      expect(state.status).toBe(200);
      expect(state.body.devMode).toBe(false);

      // Check that hidden planets remain hidden despite ?revealAll=true
      const otherPlanets = Object.values(state.body.view.planets).filter(
        (p: any) => p.ownerId !== "player-1"
      );
      expect(otherPlanets.length).toBeGreaterThan(0);
      // All other planets should have null forces
      expect(otherPlanets.every((p: any) => p.forces === null)).toBe(true);
    });

    it("never marks anyone as DEV viewer without DEV_MODE", async () => {
      const { body } = await makeRequest(prodPort, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId, playerId } = body;
      const headers = { "x-player-id": playerId };
      await makeRequest(prodPort, `/api/games/${gameId}/state?revealAll=true`, { headers });
      await makeRequest(prodPort, `/api/games/${gameId}/history`, { headers });
      const lobby = await makeRequest(prodPort, `/api/games/${gameId}/lobby`);
      expect(lobby.body.seats["player-1"].devViewing).toBe(false);
    });

    it("never sends the history without DEV_MODE, even to a seated player", async () => {
      const { body } = await makeRequest(prodPort, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;
      const headers = { "x-player-id": playerId };
      const history = await makeRequest(prodPort, `/api/games/${gameId}/history`, { headers });
      expect(history.status).toBe(403);
      expect(history.body.rounds).toBeUndefined();
      const download = await makeRequest(prodPort, `/api/games/${gameId}/history?download=1`, { headers });
      expect(download.status).toBe(403);
      expect(download.headers["content-disposition"]).toBeUndefined();
    });

    it("opens the god view and the history to every seat once the game is over, without DEV_MODE", async () => {
      const { body } = await makeRequest(prodPort, "/api/games", { method: "POST", body: { startInLobby: false } });
      const { gameId, playerId } = body;
      const headers = { "x-player-id": playerId };
      // Still running: no reveal, no history
      const before = await makeRequest(prodPort, `/api/games/${gameId}/state?revealAll=true`, { headers });
      expect(before.body.postGameReveal).toBe(false);
      expect((await makeRequest(prodPort, `/api/games/${gameId}/history`, { headers })).status).toBe(403);

      // The only human surrenders against the bot: the game ends
      const surrender = await makeRequest(prodPort, `/api/games/${gameId}/surrender`, { method: "POST", headers, body: {} });
      expect(surrender.status).toBe(200);

      const fogged = await makeRequest(prodPort, `/api/games/${gameId}/state`, { headers });
      expect(fogged.body.roundInfo.isGameOver).toBe(true);
      expect(fogged.body.postGameReveal).toBe(true);

      const revealed = await makeRequest(prodPort, `/api/games/${gameId}/state?revealAll=true`, { headers });
      const others = Object.values(revealed.body.view.planets).filter((p: any) => p.ownerId !== "player-1");
      expect(others.length).toBeGreaterThan(0);
      expect(others.every((p: any) => typeof p.forces === "number")).toBe(true);

      const history = await makeRequest(prodPort, `/api/games/${gameId}/history`, { headers });
      expect(history.status).toBe(200);
      expect(history.body.rounds.length).toBeGreaterThan(0);
      expect(history.body.currentState.isGameOver).toBe(true);

      // Nothing is secret any more, so nobody is marked as DEV viewer
      const lobby = await makeRequest(prodPort, `/api/games/${gameId}/lobby`);
      expect(lobby.body.seats["player-1"].devViewing).toBe(false);
    });

    it("keeps the default state response free of other players' hidden data", async () => {
      const { body } = await makeRequest(prodPort, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;
      const headers = { "x-player-id": playerId };
      // Play two rounds so the bot (player-2) has sent orders, fleets and generated forces
      for (let i = 0; i < 2; i++) {
        await makeRequest(prodPort, `/api/games/${gameId}/ready`, { method: "POST", headers, body: {} });
      }
      for (const query of ["", "?revealAll=true"]) {
        const state = await makeRequest(prodPort, `/api/games/${gameId}/state${query}`, { headers });
        expect(state.status).toBe(200);
        expect(state.body.view.round).toBe(3);
        const view = state.body.view;
        // Forces only on own planets (no scans or attacks by player-1 happened)
        for (const planet of Object.values(view.planets) as any[]) {
          if (planet.ownerId !== "player-1") expect(planet.forces, planet.id).toBeNull();
        }
        expect(view.fleets.every((f: any) => f.ownerId === "player-1")).toBe(true);
        // No orders and no history in the response
        const json = JSON.stringify(state.body);
        for (const key of ["\"orders\"", "\"rounds\"", "\"stateBefore\"", "\"scanIntel\"", "\"token\""]) {
          expect(json).not.toContain(key);
        }
        // The log shows none of the bot's own actions
        const botActions = state.body.eventLog.filter(
          (e: any) =>
            e.playerId === "player-2" &&
            ["FLEET_DEPARTED", "GENERATE_APPLIED", "SCAN_PERFORMED", "ORDER_REJECTED", "PRODUCTION_AWARDED"].includes(e.type)
        );
        expect(botActions).toEqual([]);
      }
    });

    it("allows revealAll when devMode is true", async () => {
      const { body } = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: false },
      });
      const { gameId, playerId } = body;

      const state = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-id": playerId },
      });

      expect(state.status).toBe(200);
      expect(state.body.devMode).toBe(true);

      const allPlanets = Object.values(state.body.view.planets);
      // All planets should have forces revealed
      expect(allPlanets.every((p: any) => typeof p.forces === "number")).toBe(true);
    });
  });

  describe("lobby HTTP endpoints and lifecycle", () => {
    describe("POST /join once the game has started", () => {
      const joinAs = (gameId: string, headers?: Record<string, string>) =>
        makeRequest(port, `/api/games/${gameId}/join`, {
          method: "POST",
          headers,
          body: { name: "Latecomer" },
        });

      const createLobby = async () => {
        const createRes = await makeRequest(port, "/api/games", {
          method: "POST",
          body: { humanPlayerCount: 1, config: { playerCount: 3, planetCount: 9, maxRounds: 1 } },
        });
        return { gameId: createRes.body.gameId as string, hostId: createRes.body.playerId as string };
      };

      it("claims a bot seat in the lobby", async () => {
        const { gameId } = await createLobby();
        const res = await joinAs(gameId);
        expect(res.status).toBe(200);
        expect(res.body.seatId).toBe("player-2");
        expect(res.body.seats["player-2"].isBot).toBe(false);
      });

      it("rejects a seatless join with 409 on an in-progress game and keeps the bot seats", async () => {
        const { gameId, hostId } = await createLobby();
        await makeRequest(port, `/api/games/${gameId}/start`, {
          method: "POST",
          headers: { "x-player-id": hostId },
        });

        const res = await joinAs(gameId);
        expect(res.status).toBe(409);
        expect(res.body.error).toBe("Game already started");

        const lobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
        expect(lobby.body.status).toBe("in_progress");
        expect(lobby.body.seats["player-2"].isBot).toBe(true);
        expect(lobby.body.seats["player-3"].isBot).toBe(true);
      });

      it("rejects a seatless join with 409 on a finished game", async () => {
        const { gameId, hostId } = await createLobby();
        await makeRequest(port, `/api/games/${gameId}/start`, {
          method: "POST",
          headers: { "x-player-id": hostId },
        });
        await makeRequest(port, `/api/games/${gameId}/ready`, {
          method: "POST",
          headers: { "x-player-id": hostId },
        });
        const lobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
        expect(lobby.body.status).toBe("game_over");

        const res = await joinAs(gameId);
        expect(res.status).toBe(409);
        const after = await makeRequest(port, `/api/games/${gameId}/lobby`);
        expect(after.body.seats["player-2"].isBot).toBe(true);
      });

      it("still returns the seat for a join with a valid playerId (rejoin path)", async () => {
        const { gameId, hostId } = await createLobby();
        await makeRequest(port, `/api/games/${gameId}/start`, {
          method: "POST",
          headers: { "x-player-id": hostId },
        });

        const res = await joinAs(gameId, { "x-player-id": hostId });
        expect(res.status).toBe(200);
        expect(res.body.seatId).toBe("player-1");
        expect(res.body.status).toBe("in_progress");
      });

      it("rejects an unknown player id (401)", async () => {
        const { gameId, hostId } = await createLobby();
        await makeRequest(port, `/api/games/${gameId}/start`, {
          method: "POST",
          headers: { "x-player-id": hostId },
        });
        const res = await joinAs(gameId, { "x-player-id": "token-from-another-game" });
        expect(res.status).toBe(401);
      });
    });

    it("never sends the owners' player ids in seat lists", async () => {
      const createRes = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { startInLobby: true, config: { playerCount: 3, planetCount: 9 } },
      });
      const { gameId, playerId: hostId } = createRes.body;
      const seatTokens = (seats: Record<string, any>) =>
        Object.values(seats).filter((s) => "token" in s || "ownerId" in s);
      expect(seatTokens(createRes.body.seats)).toHaveLength(0);

      // A second player joins: they get their own playerId and nobody else's
      const joinRes = await makeRequest(port, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Mallory" },
      });
      expect(joinRes.status).toBe(200);
      const guestId = joinRes.body.playerId;
      expect(guestId).toBeTruthy();
      expect(guestId).not.toBe(hostId);
      expect(seatTokens(joinRes.body.seats)).toHaveLength(0);
      expect(JSON.stringify(joinRes.body)).not.toContain(hostId);

      // The public lobby (no playerId) and the lobby actions of a guest leak no player ids either
      const lobbyRes = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(seatTokens(lobbyRes.body.seats)).toHaveLength(0);
      expect(JSON.stringify(lobbyRes.body)).not.toContain(hostId);
      expect(JSON.stringify(lobbyRes.body)).not.toContain(guestId);

      const readyRes = await makeRequest(port, `/api/games/${gameId}/lobby/ready`, {
        method: "POST",
        headers: { "x-player-id": guestId },
        body: { ready: true },
      });
      expect(readyRes.status).toBe(200);
      expect(JSON.stringify(readyRes.body)).not.toContain(hostId);
    });

    it("provides GET /lobby without playerId, and supports POST /join and /slot", async () => {
      // 1. Create game starting in lobby with 3 players
      const createRes = await makeRequest(port, "/api/games", {
        method: "POST",
        body: {
          startInLobby: true,
          config: { playerCount: 3, planetCount: 9 },
        },
      });
      const { gameId } = createRes.body;

      // 2. Fetch lobby publicly without playerId
      const lobbyRes = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(lobbyRes.status).toBe(200);
      expect(lobbyRes.body.status).toBe("lobby");
      expect(Object.keys(lobbyRes.body.seats)).toHaveLength(3);
      expect(lobbyRes.body.mapPreview).toBeDefined();
      expect(lobbyRes.body.mapPreview.planets).toHaveLength(9);
      expect(lobbyRes.body.mapPreview.routes.length).toBeGreaterThan(0);

      // 2b. Test dedicated public map-preview endpoint
      const previewRes = await makeRequest(port, `/api/games/${gameId}/map-preview`);
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.planets).toHaveLength(9);
      expect(previewRes.body.routes.length).toBeGreaterThan(0);

      // 3. Join as Player 2 with custom name
      const joinRes = await makeRequest(port, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Star Captain" },
      });
      expect(joinRes.status).toBe(200);
      expect(joinRes.body.seatId).toBe("player-2");
      expect(joinRes.body.name).toBe("Star Captain");
      const player2Id = joinRes.body.playerId;

      // 4. Update slot or toggle bot
      const slotRes = await makeRequest(port, `/api/games/${gameId}/slot`, {
        method: "POST",
        headers: { "x-player-id": player2Id },
        body: { seatId: "player-3", isBot: false, name: "Lieutenant Eva" },
      });
      expect(slotRes.status).toBe(200);
      expect(slotRes.body.seats["player-3"].isBot).toBe(false);
      expect(slotRes.body.seats["player-3"].name).toBe("Lieutenant Eva");

      // 5. Update config in lobby via POST /config
      const configRes = await makeRequest(port, `/api/games/${gameId}/config`, {
        method: "POST",
        headers: { "x-player-id": player2Id },
        body: { config: { roundDurationSeconds: 45 } },
      });
      expect(configRes.status).toBe(200);
      expect(configRes.body.config.roundDurationSeconds).toBe(45);

      // 6. Start game via POST /start
      const startRes = await makeRequest(port, `/api/games/${gameId}/start`, {
        method: "POST",
        headers: { "x-player-id": player2Id },
      });
      expect(startRes.status).toBe(200);
      expect(startRes.body.status).toBe("in_progress");

      // 7. Verify slot changes are now blocked
      const blockedSlot = await makeRequest(port, `/api/games/${gameId}/slot`, {
        method: "POST",
        headers: { "x-player-id": player2Id },
        body: { seatId: "player-3", isBot: true },
      });
      expect(blockedSlot.status).toBe(400);

      // 8. Quit game via POST /quit
      const quitRes = await makeRequest(port, `/api/games/${gameId}/quit`, {
        method: "POST",
        headers: { "x-player-id": player2Id },
      });
      expect(quitRes.status).toBe(200);
      expect(quitRes.body.success).toBe(true);

      // Player-2's seat is now a bot, and player-2 watches on (casual room, SPEC §3.5 "Watching")
      expect(quitRes.body.watching).toBe(true);
      const state = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-id": player2Id },
      });
      expect(state.status).toBe(200);
      expect(state.body.watching).toBe(true);
      const lobbyAfterQuit = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(lobbyAfterQuit.body.seats["player-2"].name).toContain("Resigned");

      // 9. Reset match back to lobby via POST /reset by creator (player-1)
      const player1Id = createRes.body.playerId;
      const resetRes = await makeRequest(port, `/api/games/${gameId}/reset`, {
        method: "POST",
        headers: { "x-player-id": player1Id },
      });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.status).toBe("lobby");

      // Verify lobby status is now lobby again
      const checkLobby = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(checkLobby.body.status).toBe("lobby");
    });

    it("handles bot management, kick, lobby ready, rejoin, and auto-cleanup", async () => {
      // 1. Create game
      const createRes = await makeRequest(port, "/api/games", {
        method: "POST",
        body: { name: "Host Commander" },
      });
      const { gameId, playerId: hostId } = createRes.body;
      expect(createRes.body.name).toBe("Host Commander");

      // 2. Add bot via /bots
      const addBotRes = await makeRequest(port, `/api/games/${gameId}/bots`, {
        method: "POST",
        headers: { "x-player-id": hostId },
        body: { action: "add" },
      });
      expect(addBotRes.status).toBe(200);
      expect(addBotRes.body.config.playerCount).toBe(3);

      // 3. Join human player 2
      const joinRes = await makeRequest(port, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Guest" },
      });
      const guestId = joinRes.body.playerId;

      // 4. Host kicks guest player
      const kickRes = await makeRequest(port, `/api/games/${gameId}/kick`, {
        method: "POST",
        headers: { "x-player-id": hostId },
        body: { seatId: "player-2" },
      });
      expect(kickRes.status).toBe(200);
      expect(kickRes.body.seats["player-2"].isBot).toBe(true);

      // 5. Host toggles lobby ready
      const readyRes = await makeRequest(port, `/api/games/${gameId}/lobby/ready`, {
        method: "POST",
        headers: { "x-player-id": hostId },
        body: { ready: true },
      });
      expect(readyRes.status).toBe(200);
      expect(readyRes.body.ready).toBe(true);

      // 6. Host starts game
      const startRes = await makeRequest(port, `/api/games/${gameId}/start`, {
        method: "POST",
        headers: { "x-player-id": hostId },
      });
      expect(startRes.status).toBe(200);

      // 7. Host temporarily steps away (quit with permanent: false)
      const quitTemp = await makeRequest(port, `/api/games/${gameId}/quit`, {
        method: "POST",
        headers: { "x-player-id": hostId },
        body: { permanent: false },
      });
      expect(quitTemp.status).toBe(200);
      expect(quitTemp.body.gameDeleted).toBe(false);

      // 8. Host rejoins
      const rejoinRes = await makeRequest(port, `/api/games/${gameId}/rejoin`, {
        method: "POST",
        headers: { "x-player-id": hostId },
      });
      expect(rejoinRes.status).toBe(200);
      expect(rejoinRes.body.seat.id).toBe("player-1");

      // 9. Host permanently leaves -> last human leaves -> game is deleted
      const quitPerm = await makeRequest(port, `/api/games/${gameId}/quit`, {
        method: "POST",
        headers: { "x-player-id": hostId },
        body: { permanent: true },
      });
      expect(quitPerm.status).toBe(200);
      expect(quitPerm.body.gameDeleted).toBe(true);

      // Check lobby returns 404 because game is deleted
      const checkDeleted = await makeRequest(port, `/api/games/${gameId}/lobby`);
      expect(checkDeleted.status).toBe(404);
    });

    it("supports claiming a specific bot slot on join and switching slots via /claim-slot", async () => {
      // Create a 3-player lobby
      const createRes = await makeRequest(port, "/api/games", {
        method: "POST",
        body: {
          startInLobby: true,
          config: { playerCount: 3, planetCount: 9 },
        },
      });
      const { gameId, playerId: hostId } = createRes.body;
      expect(createRes.body.playerId).toBeDefined();

      // Join claiming specific seat: player-3
      const joinRes = await makeRequest(port, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Commander V", seatId: "player-3" },
      });
      expect(joinRes.status).toBe(200);
      expect(joinRes.body.seatId).toBe("player-3");
      expect(joinRes.body.seats["player-3"].isBot).toBe(false);
      expect(joinRes.body.seats["player-2"].isBot).toBe(true);
      const guestId = joinRes.body.playerId;

      // Another player trying to claim player-3 is rejected with 409
      const conflictRes = await makeRequest(port, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Imposter", seatId: "player-3" },
      });
      expect(conflictRes.status).toBe(409);

      // Guest switches from player-3 to player-2 using POST /claim-slot
      const switchRes = await makeRequest(port, `/api/games/${gameId}/claim-slot`, {
        method: "POST",
        headers: { "x-player-id": guestId },
        body: { seatId: "player-2" },
      });
      expect(switchRes.status).toBe(200);
      expect(switchRes.body.seatId).toBe("player-2");
      expect(switchRes.body.seats["player-2"].isBot).toBe(false);
      // Previous seat player-3 is vacated to bot
      expect(switchRes.body.seats["player-3"].isBot).toBe(true);
    });
  });

  describe("inactivity timeout and auto-cleanup", () => {
    // Default config: 60 s rounds x 5 rounds = 5 minutes (cap: 15 minutes).
    const TIMEOUT_MS = 5 * 60 * 1000;
    const MIN = 60 * 1000;

    class TestClock {
      public currentTime = 1000000;
      public now(): number {
        return this.currentTime;
      }
      public setTimeout(_cb: () => void, _ms: number): any {
        return 1;
      }
      public clearTimeout(_id: any): void {}
    }

    let timeoutServer: http.Server;
    let timeoutPort: number;
    let clock: TestClock;

    beforeAll(async () => {
      clock = new TestClock();
      timeoutServer = createHttpServer({
        devMode: true,
        sessionTimeoutClock: clock,
      });
      await new Promise<void>((resolve) => {
        timeoutServer.listen(0, "127.0.0.1", () => {
          const addr = timeoutServer.address() as any;
          timeoutPort = addr.port;
          resolve();
        });
      });
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => timeoutServer.close(() => resolve()));
    });

    const createGame = async () => {
      const res = await makeRequest(timeoutPort, "/api/games", {
        method: "POST",
        body: { humanPlayerCount: 1 },
      });
      return { gameId: res.body.gameId as string, playerId: res.body.playerId as string };
    };

    const startGame = async (gameId: string, playerId: string) => {
      const res = await makeRequest(timeoutPort, `/api/games/${gameId}/start`, {
        method: "POST",
        headers: { "x-player-id": playerId },
      });
      expect(res.status).toBe(200);
    };

    const gameExists = async (gameId: string) => {
      const res = await makeRequest(timeoutPort, "/api/games");
      return res.body.games.some((g: any) => g.id === gameId);
    };

    it("hands the host role to an online player when the host's tab is gone (SPEC §6)", async () => {
      const { gameId, playerId } = await createGame();
      const join = await makeRequest(timeoutPort, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Friend" },
      });
      expect(join.status).toBe(200);
      const friendToken = join.body.playerId as string;
      const friendSeat = join.body.seatId as string;

      const lobby = async () => (await makeRequest(timeoutPort, `/api/games/${gameId}/lobby`)).body;
      const poll = (t: string) => makeRequest(timeoutPort, `/api/games/${gameId}/state`, { headers: { "x-player-id": t } });

      await poll(playerId);
      await poll(friendToken);
      let body = await lobby();
      expect(body.creatorSeatId).toBe("player-1");
      expect([...body.onlineSeatIds].sort()).toEqual(["player-1", friendSeat].sort());

      // The host closes the tab; the friend keeps polling
      for (let i = 0; i < 8; i++) {
        clock.currentTime += 5_000;
        await poll(friendToken);
      }
      body = await lobby();
      expect(body.onlineSeatIds).toEqual([friendSeat]);
      expect(body.creatorSeatId).toBe(friendSeat);

    });

    it("cleans up a lobby when no human is seen for 5 minutes", async () => {
      const { gameId } = await createGame();

      // 3 minutes pass: game still exists
      clock.currentTime += 3 * MIN;
      const midCheck = await makeRequest(timeoutPort, `/api/games/${gameId}/lobby`);
      expect(midCheck.status).toBe(200);

      // Polling GET /lobby does NOT reset the timer (3 more minutes, 6 in total)
      clock.currentTime += 3 * MIN;
      const expiredCheck = await makeRequest(timeoutPort, `/api/games/${gameId}/lobby`);
      expect(expiredCheck.status).toBe(404);
      expect(await gameExists(gameId)).toBe(false);
    });

    it("resets the timer on lobby adjustments by a human", async () => {
      const { gameId, playerId } = await createGame();

      clock.currentTime += 3 * MIN;
      const updateRes = await makeRequest(timeoutPort, `/api/games/${gameId}/config`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { config: { roundDurationSeconds: 40 } },
      });
      expect(updateRes.status).toBe(200);

      // 6 minutes after creation, but only 3 after the adjustment
      clock.currentTime += 3 * MIN;
      expect(await gameExists(gameId)).toBe(true);

      clock.currentTime += 3 * MIN;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("cleans up an in-progress game nobody has touched for 5 minutes", async () => {
      const { gameId, playerId } = await createGame();
      await startGame(gameId, playerId);

      clock.currentTime += TIMEOUT_MS - 1000;
      expect(await gameExists(gameId)).toBe(true);

      clock.currentTime += 1000;
      expect(await gameExists(gameId)).toBe(false);
      const stateRes = await makeRequest(timeoutPort, `/api/games/${gameId}/state`, {
        headers: { "x-player-id": playerId },
      });
      expect(stateRes.status).toBe(404);
    });

    it("keeps an in-progress game alive while its human polls /state", async () => {
      const { gameId, playerId } = await createGame();
      await startGame(gameId, playerId);

      for (let i = 0; i < 8; i++) {
        clock.currentTime += 2 * MIN;
        const stateRes = await makeRequest(timeoutPort, `/api/games/${gameId}/state`, {
          headers: { "x-player-id": playerId },
        });
        expect(stateRes.status).toBe(200);
      }
      // 16 minutes in total, still alive
      expect(await gameExists(gameId)).toBe(true);

      // The human leaves: gone 5 minutes later
      clock.currentTime += TIMEOUT_MS;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("does not keep an in-progress game alive via public /lobby polling or the games list", async () => {
      const { gameId, playerId } = await createGame();
      await startGame(gameId, playerId);

      for (let i = 0; i < 2; i++) {
        clock.currentTime += 2 * MIN;
        const lobbyRes = await makeRequest(timeoutPort, `/api/games/${gameId}/lobby`);
        expect(lobbyRes.status).toBe(200);
      }
      clock.currentTime += 2 * MIN;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("cleans up a finished game once nobody is around", async () => {
      const res = await makeRequest(timeoutPort, "/api/games", {
        method: "POST",
        body: { humanPlayerCount: 1, config: { maxRounds: 1 } },
      });
      const { gameId, playerId } = res.body;
      await startGame(gameId, playerId);

      const readyRes = await makeRequest(timeoutPort, `/api/games/${gameId}/ready`, {
        method: "POST",
        headers: { "x-player-id": playerId },
      });
      expect(readyRes.status).toBe(200);
      const lobby = await makeRequest(timeoutPort, `/api/games/${gameId}/lobby`);
      expect(lobby.body.status).toBe("game_over");

      clock.currentTime += TIMEOUT_MS;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("scales the timeout with the round duration: 5 rounds", async () => {
      const res = await makeRequest(timeoutPort, "/api/games", {
        method: "POST",
        body: { humanPlayerCount: 1, config: { roundDurationSeconds: 30 } },
      });
      const { gameId, playerId } = res.body;
      await startGame(gameId, playerId);

      clock.currentTime += 5 * 30 * 1000 - 1000;
      expect(await gameExists(gameId)).toBe(true);
      clock.currentTime += 1000;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("caps the timeout at 15 minutes for long rounds", async () => {
      const res = await makeRequest(timeoutPort, "/api/games", {
        method: "POST",
        body: { humanPlayerCount: 1, config: { roundDurationSeconds: 600 } },
      });
      const { gameId, playerId } = res.body;
      await startGame(gameId, playerId);

      // 5 rounds would be 50 minutes
      clock.currentTime += 15 * MIN - 1000;
      expect(await gameExists(gameId)).toBe(true);
      clock.currentTime += 1000;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("follows a round duration changed in the lobby", async () => {
      const { gameId, playerId } = await createGame();
      const cfgRes = await makeRequest(timeoutPort, `/api/games/${gameId}/config`, {
        method: "POST",
        headers: { "x-player-id": playerId },
        body: { config: { roundDurationSeconds: 120 } },
      });
      expect(cfgRes.status).toBe(200);

      // 5 min would have expired a 60 s game, 10 min is the new limit
      clock.currentTime += 9 * MIN;
      expect(await gameExists(gameId)).toBe(true);
      clock.currentTime += 1 * MIN;
      expect(await gameExists(gameId)).toBe(false);
    });

    it("does not count requests from a resigned player who watches on as human presence", async () => {
      const { gameId, playerId: hostId } = await createGame();
      const joinRes = await makeRequest(timeoutPort, `/api/games/${gameId}/join`, {
        method: "POST",
        body: { name: "Guest" },
      });
      const guestId = joinRes.body.playerId;
      await startGame(gameId, hostId);

      const quitRes = await makeRequest(timeoutPort, `/api/games/${gameId}/quit`, {
        method: "POST",
        headers: { "x-player-id": guestId },
        body: { permanent: true },
      });
      expect(quitRes.body.gameDeleted).toBe(false);

      // The host is gone, the resigned guest's tab keeps polling
      for (let i = 0; i < 2; i++) {
        clock.currentTime += 2 * MIN;
        const stateRes = await makeRequest(timeoutPort, `/api/games/${gameId}/state`, {
          headers: { "x-player-id": guestId },
        });
        expect(stateRes.body.watching).toBe(true);
      }
      clock.currentTime += 2 * MIN;
      expect(await gameExists(gameId)).toBe(false);
    });
  });
});
