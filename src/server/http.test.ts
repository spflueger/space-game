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

    server = createHttpServer({ staticDir: tempDir });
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
    // Enemy forces hidden
    const pEnemy = Object.values(stateRes.body.view.planets).find((p: any) => p.ownerId === "player-2") as any;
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
  });
});
