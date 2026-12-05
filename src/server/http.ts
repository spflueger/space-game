import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { type GameConfig, DEFAULT_CONFIG, validateConfig } from "../config.js";
import { GameSession } from "./session.js";
import { validateOrders } from "../engine/orders.js";
import { filterEventsForPlayer } from "../engine/log.js";
import type { Order } from "../types.js";

export interface HttpServerOptions {
  staticDir?: string;
  defaultGameConfig?: GameConfig;
  sessionTimeoutClock?: any;
  devMode?: boolean;
}

export function createHttpServer(options?: HttpServerOptions): http.Server {
  const sessions = new Map<string, GameSession>();
  const staticDir = options?.staticDir ? path.resolve(options.staticDir) : null;
  const devMode = options?.devMode ?? false;
  let nextGameId = 1;

  // Pre-seed a default game session "game-1" for instant play / testing
  const defaultSession = new GameSession(options?.defaultGameConfig ?? DEFAULT_CONFIG, {
    clock: options?.sessionTimeoutClock,
    humanPlayerCount: 1,
  });
  sessions.set("game-1", defaultSession);

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = parsedUrl.pathname;
    const method = req.method?.toUpperCase() ?? "GET";

    const sendJson = (statusCode: number, data: unknown) => {
      res.writeHead(statusCode, {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
      });
      res.end(JSON.stringify(data));
    };

    const sendError = (statusCode: number, message: string) => {
      sendJson(statusCode, { error: message });
    };

    // 1. Health check
    if (method === "GET" && pathname === "/healthz") {
      return sendJson(200, { status: "ok" });
    }

    // Read JSON body helper
    const readBody = (callback: (body: any) => void) => {
      let bodyStr = "";
      req.on("data", (chunk) => {
        bodyStr += chunk;
        if (bodyStr.length > 1e6) {
          req.destroy(); // protect against huge payloads
        }
      });
      req.on("end", () => {
        if (!bodyStr) {
          callback({});
          return;
        }
        try {
          const parsed = JSON.parse(bodyStr);
          callback(parsed);
        } catch {
          sendError(400, "Malformed JSON request body");
        }
      });
    };

    // Helper: get bearer or header token
    const getToken = (): string | null => {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        return authHeader.substring(7).trim();
      }
      const tokenHeader = req.headers["x-player-token"];
      if (typeof tokenHeader === "string") {
        return tokenHeader.trim();
      }
      return parsedUrl.searchParams.get("token");
    };

    // 2. API Routes
    if (pathname.startsWith("/api/")) {
      // Create new game: POST /api/games
      if (method === "POST" && pathname === "/api/games") {
        readBody((body) => {
          let gameConfig: GameConfig = options?.defaultGameConfig ?? DEFAULT_CONFIG;
          if (body.config) {
            const merged = { ...gameConfig, ...body.config };
            const validationErrors = validateConfig(merged);
            if (validationErrors.length > 0) {
              const errorMsg = `Invalid game config: ${validationErrors.map((e) => e.message).join("; ")}`;
              return sendJson(400, { error: errorMsg, details: validationErrors });
            }
            gameConfig = merged;
          }

          let session: GameSession;
          try {
            session = new GameSession(gameConfig, {
              clock: options?.sessionTimeoutClock,
              humanPlayerCount: body.humanPlayerCount ?? 1,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            return sendJson(400, { error: `Failed to initialize game: ${msg}` });
          }

          const gameId = `game-${nextGameId++}`;
          sessions.set(gameId, session);

          const seats = session.getSeats();
          const firstHuman = Object.values(seats).find((s) => !s.isBot);

          return sendJson(201, {
            gameId,
            seatId: firstHuman?.id ?? "player-1",
            token: firstHuman?.token ?? "",
            seats,
          });
        });
        return;
      }

      // Match /api/games/:id/...
      const gameMatch = pathname.match(/^\/api\/games\/([^/]+)(\/(.*))?$/);
      if (!gameMatch) {
        return sendError(404, "API endpoint not found");
      }

      const gameId = gameMatch[1]!;
      const subpath = gameMatch[3] ?? "";
      const session = sessions.get(gameId);

      if (!session) {
        return sendError(404, `Game '${gameId}' not found`);
      }

      const token = getToken();
      if (!token) {
        return sendError(401, "Missing authentication token");
      }

      const seat = session.getSeatByToken(token);
      if (!seat) {
        return sendError(403, "Invalid player token for this game");
      }

      // GET /api/games/:id/state
      if (method === "GET" && (subpath === "state" || subpath === "")) {
        const view = session.getPlayerView(seat.id);
        const revealAllRequested = parsedUrl.searchParams.get("revealAll") === "true";
        const revealAll = devMode && revealAllRequested;
        if (revealAll) {
          const rawState = session.getState();
          for (const [pId, p] of Object.entries(rawState.planets)) {
            if (view.planets[pId]) {
              view.planets[pId]!.forces = p.forces;
              view.planets[pId]!.ownerId = p.ownerId;
            }
          }
        }
        const roundInfo = session.getRoundInfo();
        // Battle log (SPEC §3.6): dev mode (revealAll) sees every action, players only their own.
        const history = session.getEventHistory();
        const eventLog = revealAll ? [...history] : filterEventsForPlayer(history, seat.id);
        return sendJson(200, {
          seat: { id: seat.id, name: seat.name, ready: seat.ready },
          roundInfo,
          view,
          eventLog,
          devMode,
        });
      }

      // GET /api/games/:id/config
      if (method === "GET" && subpath === "config") {
        return sendJson(200, {
          config: session.getConfig(),
        });
      }

      // POST /api/games/:id/restart
      if (method === "POST" && subpath === "restart") {
        readBody((body) => {
          let newConfig: GameConfig = session.getConfig();
          if (body.config) {
            const merged = { ...newConfig, ...body.config };
            const validationErrors = validateConfig(merged);
            if (validationErrors.length > 0) {
              const errorMsg = `Invalid game config: ${validationErrors.map((e) => e.message).join("; ")}`;
              return sendJson(400, { error: errorMsg, details: validationErrors });
            }
            newConfig = merged;
          }

          let newSession: GameSession;
          try {
            newSession = new GameSession(newConfig, {
              clock: options?.sessionTimeoutClock,
              humanPlayerCount: body.humanPlayerCount ?? 1,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            return sendJson(400, { error: `Failed to initialize game: ${msg}` });
          }

          session.destroy();
          sessions.set(gameId, newSession);

          const seats = newSession.getSeats();
          const firstHuman = Object.values(seats).find((s) => !s.isBot);

          return sendJson(200, {
            success: true,
            gameId,
            seatId: firstHuman?.id ?? "player-1",
            token: firstHuman?.token ?? "",
            seats,
            config: newConfig,
          });
        });
        return;
      }

      // POST /api/games/:id/orders
      if (method === "POST" && subpath === "orders") {
        readBody((body) => {
          const orders = body.orders as Order[];
          if (!Array.isArray(orders)) {
            return sendError(400, "Request body must contain 'orders' array");
          }

          // Validate orders with engine
          const validation = validateOrders(session.getState(), seat.id, orders, session.getConfig());
          if (!validation.valid) {
            return sendJson(400, {
              error: "Invalid orders submitted",
              rejections: validation.rejectedOrders,
            });
          }

          const success = session.submitOrders(seat.id, validation.acceptedOrders);
          if (!success) {
            return sendError(400, "Game is over or orders cannot be accepted");
          }

          return sendJson(200, {
            success: true,
            acceptedOrdersCount: validation.acceptedOrders.length,
            ready: seat.ready,
          });
        });
        return;
      }

      // POST /api/games/:id/ready
      if (method === "POST" && subpath === "ready") {
        readBody((body) => {
          const shouldReady = body?.ready !== false;
          const success = session.setReady(seat.id, shouldReady);
          return sendJson(200, { success, ready: seat.ready, roundInfo: session.getRoundInfo() });
        });
        return;
      }

      // POST /api/games/:id/unready
      if (method === "POST" && subpath === "unready") {
        const success = session.unmarkReady(seat.id);
        return sendJson(200, { success, ready: seat.ready, roundInfo: session.getRoundInfo() });
      }

      return sendError(404, `Unsupported endpoint: ${method} ${pathname}`);
    }

    // 3. Static File Serving
    if (staticDir && (method === "GET" || method === "HEAD")) {
      const rawPath = req.url?.split("?")[0] ?? "/";
      if (rawPath.includes("..")) {
        return sendError(403, "Access denied");
      }

      let relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      // Resolve path
      const filePath = path.resolve(staticDir, relativePath);

      // Traversal protection: must remain within staticDir
      if (!filePath.startsWith(staticDir + path.sep) && filePath !== staticDir) {
        return sendError(403, "Access denied");
      }

      fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
          return sendError(404, "File not found");
        }

        const ext = path.extname(filePath).toLowerCase();
        const mimeTypes: Record<string, string> = {
          ".html": "text/html; charset=utf-8",
          ".js": "application/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".json": "application/json; charset=utf-8",
          ".png": "image/png",
          ".svg": "image/svg+xml",
        };

        const contentType = mimeTypes[ext] || "application/octet-stream";
        res.writeHead(200, {
          "Content-Type": contentType,
          "Content-Length": stats.size,
        });

        if (method === "HEAD") {
          res.end();
          return;
        }

        fs.createReadStream(filePath).pipe(res);
      });
      return;
    }

    return sendError(404, "Not found");
  });

  return server;
}
