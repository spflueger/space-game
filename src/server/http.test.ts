import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHttpServer } from "./http.js";

function makeRequest(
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

  it("creates a game and retrieves fog-filtered player view", async () => {
    // 1. Create game
    const createRes = await makeRequest(port, "/api/games", {
      method: "POST",
      body: { humanPlayerCount: 1 },
    });
    expect(createRes.status).toBe(201);
    const { gameId, token, seatId } = createRes.body;
    expect(gameId).toBeDefined();
    expect(token).toBeDefined();
    expect(seatId).toBe("player-1");

    // 2. Query state without token -> 401
    const unauthRes = await makeRequest(port, `/api/games/${gameId}/state`);
    expect(unauthRes.status).toBe(401);

    // 3. Query state with wrong token -> 403
    const badTokenRes = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-token": "wrong-token" },
    });
    expect(badTokenRes.status).toBe(403);

    // 4. Query state with correct token -> 200 and fog-filtered view
    const stateRes = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-token": token },
    });
    expect(stateRes.status).toBe(200);
    expect(stateRes.body.view.playerId).toBe("player-1");
    // Enemy planet (p-1-0) has ownership and forces hidden under fog
    const pEnemy = stateRes.body.view.planets["p-1-0"];
    expect(pEnemy).toBeDefined();
    expect(pEnemy.ownerId).toBeNull();
    expect(pEnemy.forces).toBeNull();
  });

  it("validates and accepts orders, then marks ready", async () => {
    const createRes = await makeRequest(port, "/api/games", { method: "POST" });
    const { gameId, token } = createRes.body;

    // Submit invalid orders (exceeding budget)
    const invalidOrders = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-token": token },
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
      headers: { "x-player-token": token },
      body: {
        orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }],
      },
    });
    expect(validOrderRes.status).toBe(200);

    // Mark ready
    const readyRes = await makeRequest(port, `/api/games/${gameId}/ready`, {
      method: "POST",
      headers: { "x-player-token": token },
    });
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.success).toBe(true);

    // Unready via POST /unready
    const unreadyRes = await makeRequest(port, `/api/games/${gameId}/unready`, {
      method: "POST",
      headers: { "x-player-token": token },
    });
    expect(unreadyRes.status).toBe(200);
    expect(unreadyRes.body.ready).toBe(false);

    // Submitting modified orders resets ready status
    await makeRequest(port, `/api/games/${gameId}/ready`, {
      method: "POST",
      headers: { "x-player-token": token },
    });
    const orderRes = await makeRequest(port, `/api/games/${gameId}/orders`, {
      method: "POST",
      headers: { "x-player-token": token },
      body: {
        orders: [{ type: "GENERATE", playerId: "player-1", planetId: "p-0-0" }],
      },
    });
    expect(orderRes.status).toBe(200);
    expect(orderRes.body.ready).toBe(false);
  });

  it("supports dev mode revealAll and game restart with config update", async () => {
    const createRes = await makeRequest(port, "/api/games", { method: "POST" });
    const { gameId, token } = createRes.body;

    // 1. Get state normally -> enemy ownership and forces masked under fog
    const normalState = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-token": token },
    });
    // Find the enemy home planet (p-1-0 in 2-player game)
    const enemyPlanetId = "p-1-0";
    expect(normalState.body.view.planets[enemyPlanetId].ownerId).toBeNull();
    expect(normalState.body.view.planets[enemyPlanetId].forces).toBeNull();

    // 2. Get state with revealAll=true -> enemy forces and ownership revealed
    const devState = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
      headers: { "x-player-token": token },
    });
    expect(devState.body.view.planets[enemyPlanetId].ownerId).toBe("player-2");
    expect(devState.body.view.planets[enemyPlanetId].forces).toBeGreaterThan(0);

    // 3. GET /api/games/:id/config
    const configRes = await makeRequest(port, `/api/games/${gameId}/config`, {
      headers: { "x-player-token": token },
    });
    expect(configRes.status).toBe(200);
    expect(configRes.body.config.startingForces).toBeDefined();

    // 4. POST /api/games/:id/restart with new config
    const restartRes = await makeRequest(port, `/api/games/${gameId}/restart`, {
      method: "POST",
      headers: { "x-player-token": token },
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
      headers: { "x-player-token": restartRes.body.token },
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

    // 2. Restart existing game with invalid config (e.g. extraRoutes > 1 and negative forces)
    const validGame = await makeRequest(port, "/api/games", { method: "POST" });
    const { gameId, token } = validGame.body;

    const invalidRestart = await makeRequest(port, `/api/games/${gameId}/restart`, {
      method: "POST",
      headers: { "x-player-token": token },
      body: {
        config: {
          extraRoutes: 2.5,
          startingForces: -5,
        },
      },
    });
    expect(invalidRestart.status).toBe(400);
    expect(invalidRestart.body.error).toContain("Invalid game config:");
    expect(invalidRestart.body.error).toContain("extraRoutes must be a number between 0 and 1");
    expect(invalidRestart.body.error).toContain("startingForces must be an integer > 0");
    expect(invalidRestart.body.details.length).toBe(2);

    // Ensure session is not destroyed if restart failed
    const checkState = await makeRequest(port, `/api/games/${gameId}/state`, {
      headers: { "x-player-token": token },
    });
    expect(checkState.status).toBe(200);
  });

  describe("battle log (eventLog)", () => {
    const playRound = async (gameId: string, token: string, planetId: string) => {
      await makeRequest(port, `/api/games/${gameId}/orders`, {
        method: "POST",
        headers: { "x-player-token": token },
        body: { orders: [{ type: "GENERATE", playerId: "player-1", planetId }] },
      });
      await makeRequest(port, `/api/games/${gameId}/ready`, {
        method: "POST",
        headers: { "x-player-token": token },
      });
    };

    const homePlanetId = async (gameId: string, token: string) => {
      const res = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-token": token },
      });
      return Object.keys(res.body.view.planets).find((id) => res.body.view.planets[id].ownerId === "player-1")!;
    };

    it("starts empty and no longer sends lastEvents", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST" });
      const state = await makeRequest(port, `/api/games/${body.gameId}/state`, {
        headers: { "x-player-token": body.token },
      });
      expect(state.body.eventLog).toEqual([]);
      expect(state.body).not.toHaveProperty("lastEvents");
    });

    it("shows a player only their own actions across rounds", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST" });
      const { gameId, token } = body;
      const home = await homePlanetId(gameId, token);

      await playRound(gameId, token, home);

      const state = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-token": token },
      });
      const log = state.body.eventLog as Array<{ type: string; round: number; playerId?: string }>;

      expect(log.some((e) => e.type === "GENERATE_APPLIED" && e.playerId === "player-1")).toBe(true);
      expect(log.every((e) => e.round === 1)).toBe(true);
      // Only own actions (and public events): never the bot's
      expect(log.filter((e) => e.playerId !== undefined && e.playerId !== "player-1")).toEqual([]);
    });

    it("returns all players' actions with revealAll=true (dev mode)", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST" });
      const { gameId, token } = body;
      const home = await homePlanetId(gameId, token);

      await playRound(gameId, token, home);

      const dev = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-token": token },
      });
      const actors = new Set((dev.body.eventLog as Array<{ playerId?: string }>).map((e) => e.playerId));
      expect(actors.has("player-1")).toBe(true);
      expect(actors.has("player-2")).toBe(true);

      const normal = await makeRequest(port, `/api/games/${gameId}/state`, {
        headers: { "x-player-token": token },
      });
      expect(dev.body.eventLog.length).toBeGreaterThan(normal.body.eventLog.length);
    });

    it("clears the log when the game is restarted", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST" });
      const { gameId, token } = body;
      const home = await homePlanetId(gameId, token);
      await playRound(gameId, token, home);

      const restart = await makeRequest(port, `/api/games/${gameId}/restart`, {
        method: "POST",
        headers: { "x-player-token": token },
        body: { config: { seed: 7 } },
      });
      expect(restart.status).toBe(200);

      const state = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-token": restart.body.token },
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
      const { body } = await makeRequest(prodPort, "/api/games", { method: "POST" });
      const { gameId, token } = body;

      const state = await makeRequest(prodPort, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-token": token },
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

    it("allows revealAll when devMode is true", async () => {
      const { body } = await makeRequest(port, "/api/games", { method: "POST" });
      const { gameId, token } = body;

      const state = await makeRequest(port, `/api/games/${gameId}/state?revealAll=true`, {
        headers: { "x-player-token": token },
      });

      expect(state.status).toBe(200);
      expect(state.body.devMode).toBe(true);

      const allPlanets = Object.values(state.body.view.planets);
      // All planets should have forces revealed
      expect(allPlanets.every((p: any) => typeof p.forces === "number")).toBe(true);
    });
  });
});
