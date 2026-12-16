import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { type GameConfig, DEFAULT_CONFIG, validateConfig } from "../config.js";
import { GameSession, type PlayerSeat } from "./session.js";
import { validateOrders } from "../engine/orders.js";
import { filterEventsForPlayer } from "../engine/log.js";
import { allCardsView, equipmentViews } from "../engine/view.js";
import type { Order } from "../types.js";

/**
 * A seat as other players may see it: never includes the login token. `devViewing` tells every
 * player that this seat currently uses the DEV view and sees hidden data (T99).
 */
export type PublicSeat = Omit<PlayerSeat, "token"> & { devViewing: boolean };

/**
 * Strips login tokens from the seat list before it goes into a response. Every player receives
 * only their own token, in the top-level `token` field of the join/claim/create response.
 */
export function publicSeats(
  seats: Readonly<Record<string, PlayerSeat>>,
  devViewers: ReadonlySet<string> = new Set()
): Record<string, PublicSeat> {
  const result: Record<string, PublicSeat> = {};
  for (const [id, seat] of Object.entries(seats)) {
    const { token: _token, ...rest } = seat;
    result[id] = { ...rest, devViewing: devViewers.has(id) };
  }
  return result;
}

/**
 * Whether a seat may receive the spectator view (SPEC §3.7.1): only an eliminated player, and only
 * when the room allows it. Living players never get hidden data this way.
 */
export function spectatorAllowed(
  config: Readonly<Pick<GameConfig, "spectatorView">>,
  state: Readonly<{ players: Readonly<Record<string, { isAlive: boolean }>> }>,
  seatId: string
): boolean {
  return config.spectatorView !== "off" && state.players[seatId]?.isAlive === false;
}

export interface HttpServerOptions {
  staticDir?: string;
  defaultGameConfig?: GameConfig;
  sessionTimeoutClock?: any;
  devMode?: boolean;
  /**
   * A game is deleted, whatever its status, once no seated human has made a request for this many
   * of its own rounds (`roundDurationSeconds`). Default: 5. See `GameSession.touchActivity`.
   */
  inactivityRounds?: number;
  /** Upper bound for the inactivity timeout, so long rounds do not keep dead games around. Default: 15 minutes. */
  maxInactivityTimeoutMs?: number;
}

export function createHttpServer(options?: HttpServerOptions): http.Server {
  const sessions = new Map<string, GameSession>();
  const staticDir = options?.staticDir ? path.resolve(options.staticDir) : null;
  const devMode = options?.devMode ?? false;
  const inactivityRounds = options?.inactivityRounds ?? 5;
  const maxInactivityTimeoutMs = options?.maxInactivityTimeoutMs ?? 15 * 60 * 1000;
  let nextGameId = 1;

  /** Read per sweep, because the round duration can still change while a game is in the lobby. */
  const inactivityTimeoutMs = (session: GameSession): number =>
    Math.min(inactivityRounds * session.getConfig().roundDurationSeconds * 1000, maxInactivityTimeoutMs);

  const cleanupInactiveGames = () => {
    const now = options?.sessionTimeoutClock ? options.sessionTimeoutClock.now() : Date.now();
    for (const [id, session] of sessions.entries()) {
      const idleTime = now - session.getLastActivityAt();
      if (idleTime >= inactivityTimeoutMs(session)) {
        session.destroy();
        sessions.delete(id);
      }
    }
  };

  const cleanupInterval = setInterval(cleanupInactiveGames, 10_000);
  if (typeof (cleanupInterval as any).unref === "function") {
    (cleanupInterval as any).unref();
  }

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
      cleanupInactiveGames();
      // List active games: GET /api/games
      if (method === "GET" && pathname === "/api/games") {
        const gamesList = Array.from(sessions.entries()).map(([id, s]) => ({
          id,
          status: s.getStatus(),
          playerCount: s.getConfig().playerCount,
          humanCount: s.getHumanCount(),
          creatorSeatId: s.getCreatorSeatId(),
        }));
        return sendJson(200, { games: gamesList });
      }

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
              startInLobby: body.startInLobby ?? true,
              creatorSeatId: "player-1",
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            return sendJson(400, { error: `Failed to initialize game: ${msg}` });
          }

          const requestedName = typeof body.name === "string" ? body.name.trim() : "";
          if (requestedName) {
            session.setPlayerName("player-1", requestedName);
          }

          const gameId = `game-${nextGameId++}`;
          sessions.set(gameId, session);

          const seats = session.getSeats();
          const firstHuman = Object.values(seats).find((s) => !s.isBot);

          return sendJson(201, {
            gameId,
            seatId: firstHuman?.id ?? "player-1",
            name: firstHuman?.name ?? "Player 1",
            token: firstHuman?.token ?? "",
            status: session.getStatus(),
            seats: publicSeats(seats),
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

      // Presence and host handover (SPEC §6): every request from a seated human marks it online;
      // a host who has been gone for a while hands the host role to an online human.
      {
        const presenceToken = getToken();
        const presenceSeat = presenceToken ? session.getSeatByToken(presenceToken) : undefined;
        if (presenceSeat && !presenceSeat.isBot) session.markSeen(presenceSeat.id);
        session.refreshHost();
      }

      // 2a. Public Lobby / Session endpoints (no token required)
      if (method === "GET" && subpath === "lobby") {
        const rawState = session.getState();
        return sendJson(200, {
          gameId,
          status: session.getStatus(),
          config: session.getConfig(),
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
          roundInfo: session.getRoundInfo(),
          creatorSeatId: session.getCreatorSeatId(),
          onlineSeatIds: session.getOnlineSeatIds(),
          devMode,
          mapPreview: {
            seed: session.getConfig().seed,
            planets: Object.values(rawState.planets).map((p) => ({
              id: p.id,
              name: p.name,
              ownerId: p.ownerId,
              position: p.position,
            })),
            routes: rawState.routes.map((r) => ({
              from: r.from,
              to: r.to,
            })),
          },
        });
      }

      // Public map preview: GET /api/games/:id/map-preview
      if (method === "GET" && subpath === "map-preview") {
        const rawState = session.getState();
        return sendJson(200, {
          gameId,
          seed: session.getConfig().seed,
          planets: Object.values(rawState.planets).map((p) => ({
            id: p.id,
            name: p.name,
            ownerId: p.ownerId,
            position: p.position,
          })),
          routes: rawState.routes.map((r) => ({
            from: r.from,
            to: r.to,
          })),
        });
      }

      // Join game: POST /api/games/:id/join
      if (method === "POST" && subpath === "join") {
        readBody((body) => {
          const requestedName = typeof body.name === "string" ? body.name.trim() : "";
          const requestedSeatId = typeof body.seatId === "string" ? body.seatId.trim() : undefined;
          const fresh = Boolean(body.fresh);
          const seats = session.getSeats();

          // 1. Check if token already supplied matches existing seat (unless forcing fresh join)
          const existingToken = getToken();
          if (existingToken && !fresh) {
            const existingSeat = session.getSeatByToken(existingToken);
            if (existingSeat) {
              if (!existingSeat.isBot) session.touchActivity();

              // If a different seat was requested, attempt to switch to it
              if (requestedSeatId && requestedSeatId !== existingSeat.id) {
                if (session.getStatus() !== "lobby") {
                  return sendError(409, "Cannot switch seats while game is in progress");
                }
                const switchRes = session.switchSeat(existingSeat.id, requestedSeatId);
                if (!switchRes.success || !switchRes.seat) {
                  return sendError(409, switchRes.error ?? "Failed to switch seat");
                }
                if (requestedName) {
                  session.setPlayerName(switchRes.seat.id, requestedName);
                }
                return sendJson(200, {
                  success: true,
                  seatId: switchRes.seat.id,
                  name: switchRes.seat.name,
                  token: switchRes.seat.token,
                  status: session.getStatus(),
                  seats: publicSeats(session.getSeats(), session.getDevViewers()),
                });
              }

              if (requestedName) {
                session.setPlayerName(existingSeat.id, requestedName);
              }
              return sendJson(200, {
                success: true,
                seatId: existingSeat.id,
                name: existingSeat.name,
                token: existingSeat.token,
                status: session.getStatus(),
                seats: publicSeats(session.getSeats(), session.getDevViewers()),
              });
            }
          }

          // 2. New seats are only handed out in the lobby. Once the match runs, a seat cannot be
          //    switched from bot to human, so a token for it would not work.
          if (session.getStatus() !== "lobby") {
            return sendError(409, "Game already started");
          }

          // 3. Find bot seat to claim
          const targetSeatId = requestedSeatId ?? Object.values(seats).find((s) => s.isBot)?.id;
          if (!targetSeatId) {
            return sendError(409, "Game is full, no available player slots");
          }

          const claimRes = session.claimSeat(targetSeatId, requestedName);
          if (!claimRes.success || !claimRes.seat) {
            return sendError(409, claimRes.error ?? "Failed to claim seat");
          }

          return sendJson(200, {
            success: true,
            seatId: claimRes.seat.id,
            name: claimRes.seat.name,
            token: claimRes.seat.token,
            status: session.getStatus(),
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // 2b. Authenticated endpoints (token required)
      const token = getToken();
      if (!token) {
        return sendError(401, "Missing authentication token");
      }

      const seat = session.getSeatByToken(token);
      if (!seat) {
        return sendError(403, "Invalid player token for this game");
      }

      // A seated human is still around: keeps the game from being cleaned up.
      if (!seat.isBot) session.touchActivity();

      // POST /api/games/:id/claim-slot (switch current player's seat to an available bot slot)
      if (method === "POST" && subpath === "claim-slot") {
        readBody((body) => {
          const targetSeatId = typeof body.seatId === "string" ? body.seatId.trim() : "";
          if (!targetSeatId) return sendError(400, "Missing 'seatId' to claim");
          const switchRes = session.switchSeat(seat.id, targetSeatId);
          if (!switchRes.success || !switchRes.seat) {
            return sendError(409, switchRes.error ?? "Cannot switch to this slot");
          }
          if (typeof body.name === "string" && body.name.trim()) {
            session.setPlayerName(switchRes.seat.id, body.name.trim());
          }
          return sendJson(200, {
            success: true,
            seatId: switchRes.seat.id,
            name: switchRes.seat.name,
            token: switchRes.seat.token,
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // POST /api/games/:id/slot (modify seat type or name)
      if (method === "POST" && subpath === "slot") {
        readBody((body) => {
          const targetSeatId = typeof body.seatId === "string" ? body.seatId : seat.id;
          const isCreator = seat.id === session.getCreatorSeatId();
          if (!isCreator && targetSeatId !== seat.id && !devMode) {
            return sendError(403, "Only the game creator or admin can modify other player slots");
          }
          if (typeof body.isBot === "boolean") {
            const ok = session.setSeatType(targetSeatId, body.isBot);
            if (!ok) return sendError(400, "Cannot change seat type while game is in progress");
          }
          if (typeof body.name === "string") {
            session.setPlayerName(targetSeatId, body.name);
          }
          return sendJson(200, {
            success: true,
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // POST /api/games/:id/lobby/ready (toggle ready state in lobby)
      if (method === "POST" && subpath === "lobby/ready") {
        readBody((body) => {
          const ready = body.ready !== false;
          const ok = session.setLobbyReady(seat.id, ready);
          if (!ok) return sendError(400, "Cannot set lobby ready status");
          return sendJson(200, {
            success: true,
            seatId: seat.id,
            ready: seat.ready,
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // POST /api/games/:id/kick (creator kicks human player from lobby)
      if (method === "POST" && subpath === "kick") {
        readBody((body) => {
          const isCreator = seat.id === session.getCreatorSeatId();
          if (!isCreator && !devMode) {
            return sendError(403, "Only the game creator can kick players");
          }
          const targetSeatId = body.seatId;
          if (!targetSeatId) return sendError(400, "Missing 'seatId' to kick");
          const ok = session.kickPlayer(targetSeatId);
          if (!ok) return sendError(400, "Cannot kick this player");
          return sendJson(200, {
            success: true,
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // POST /api/games/:id/bots (creator adds or removes bots)
      if (method === "POST" && subpath === "bots") {
        readBody((body) => {
          const isCreator = seat.id === session.getCreatorSeatId();
          if (!isCreator && !devMode) {
            return sendError(403, "Only the game creator can add or remove bots");
          }
          const action = body.action;
          if (action === "add") {
            const res = session.addBot();
            if (!res.success) return sendError(400, res.reason || "Failed to add bot");
          } else if (action === "remove") {
            const res = session.removeBot();
            if (!res.success) return sendError(400, res.reason || "Failed to remove bot");
          } else {
            return sendError(400, "Invalid action: must be 'add' or 'remove'");
          }
          return sendJson(200, {
            success: true,
            config: session.getConfig(),
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
      }

      // POST /api/games/:id/start
      if (method === "POST" && subpath === "start") {
        const isCreator = seat.id === session.getCreatorSeatId();
        if (!isCreator && !devMode) {
          return sendError(403, "Only the game creator can start the game");
        }
        if (!devMode) {
          const check = session.canStartGame();
          if (!check.canStart) {
            return sendError(400, check.reason || "Cannot start game");
          }
        }
        const ok = session.startGame();
        if (!ok) {
          return sendError(400, "Cannot start game: already started or invalid state");
        }
        return sendJson(200, {
          success: true,
          status: session.getStatus(),
          roundInfo: session.getRoundInfo(),
        });
      }

      // POST /api/games/:id/rejoin
      if (method === "POST" && subpath === "rejoin") {
        const rejoinedSeat = session.rejoinGame(token);
        if (!rejoinedSeat) return sendError(404, "Seat not found for this token");
        return sendJson(200, {
          success: true,
          seat: { id: rejoinedSeat.id, name: rejoinedSeat.name, isAway: false },
          status: session.getStatus(),
        });
      }

      // POST /api/games/:id/quit
      if (method === "POST" && subpath === "quit") {
        readBody((body) => {
          const permanent = body?.permanent !== false;
          session.quitGame(seat.id, { permanent });

          // Auto-cleanup: If all human players have left permanently, delete the game session
          let gameDeleted = false;
          if (permanent && session.getHumanCount() === 0) {
            session.destroy();
            sessions.delete(gameId);
            gameDeleted = true;
          }

          return sendJson(200, {
            success: true,
            message: permanent ? "Left game permanently" : "Stepped away to lobby",
            status: session.getStatus(),
            gameDeleted,
          });
        });
        return;
      }

      // POST /api/games/:id/reset (creator or dev mode resets active game back to lobby)
      if (method === "POST" && subpath === "reset") {
        const isCreator = seat.id === session.getCreatorSeatId();
        if (!isCreator && !devMode) {
          return sendError(403, "Only the game creator or admin can reset the match to the lobby");
        }
        session.resetToLobby();
        return sendJson(200, {
          success: true,
          status: session.getStatus(),
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
        });
      }

      // GET /api/games/:id/state
      if (method === "GET" && (subpath === "state" || subpath === "")) {
        const revealAllRequested = parsedUrl.searchParams.get("revealAll") === "true";
        const revealAll = devMode && revealAllRequested;
        // Spectator view (SPEC §3.7.1): an eliminated player may watch the whole board, if the room allows it
        const spectating =
          !revealAll &&
          parsedUrl.searchParams.get("spectate") === "true" &&
          spectatorAllowed(session.getConfig(), session.getState(), seat.id);
        // Deep Space (DDR-010): the DEV and spectator views see the whole map
        const view = session.getPlayerView(seat.id, { revealMap: revealAll || spectating });
        if (revealAll || spectating) {
          const rawState = session.getState();
          if (revealAll) {
            // Everyone sees who looks at hidden data (T99)
            session.markDevView(seat.id);
          }
          for (const [pId, p] of Object.entries(rawState.planets)) {
            if (view.planets[pId]) {
              view.planets[pId]!.forces = p.forces;
              view.planets[pId]!.ownerId = p.ownerId;
            }
          }
          // Sieges of all players (DDR-003 §4)
          for (const [pId, siege] of Object.entries(rawState.sieges ?? {})) {
            if (view.planets[pId]) {
              view.planets[pId]!.contested = true;
              view.planets[pId]!.landed = { ...siege.landed };
            }
          }
          // Equipment on every planet (DDR-007 §5)
          for (const eq of equipmentViews(rawState)) {
            if (view.planets[eq.planetId]) view.planets[eq.planetId]!.equipment = eq;
          }
        }
        if (revealAll) {
          // Every player's cards (DDR-004 §7), only in the gated DEV view, never for spectators
          const allCards = allCardsView(session.getState(), session.getConfig());
          if (allCards) view.allCards = allCards;
        }
        const roundInfo = session.getRoundInfo();
        // Battle log (SPEC §3.6): dev mode (revealAll) sees every action, players only their own.
        const history = session.getEventHistory();
        const eventLog = revealAll || spectating ? [...history] : filterEventsForPlayer(history, seat.id);
        return sendJson(200, {
          seat: { id: seat.id, name: seat.name, ready: seat.ready },
          spectating,
          roundInfo,
          view,
          eventLog,
          creatorSeatId: session.getCreatorSeatId(),
          devMode,
        });
      }

      // GET /api/games/:id/history (DEV mode only, SPEC §3.7): full, unfiltered game record.
      // Hidden data leaves the server only here, and only when the server runs in DEV_MODE, the
      // request carries a valid token for this game (checked above) and the client asks for it.
      if (method === "GET" && subpath === "history") {
        if (!devMode) {
          return sendError(403, "The game history is only available when the server runs in DEV_MODE");
        }
        session.markDevView(seat.id);
        const roundInfo = session.getRoundInfo();
        const record = {
          format: "space-game-record/1",
          gameId,
          exportedAt: new Date().toISOString(),
          config: session.getConfig(),
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
          roundInfo,
          rounds: session.getRoundHistory(),
          currentState: session.getState(),
        };
        if (parsedUrl.searchParams.get("download") === "1") {
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Cache-Control": "no-cache",
            "Content-Disposition": `attachment; filename="space-game-${gameId}-round-${roundInfo.round}.json"`,
          });
          res.end(JSON.stringify(record, null, 2));
          return;
        }
        return sendJson(200, record);
      }

      // GET /api/games/:id/config
      if (method === "GET" && subpath === "config") {
        return sendJson(200, {
          config: session.getConfig(),
        });
      }

      // POST /api/games/:id/config (update config in lobby)
      if (method === "POST" && subpath === "config") {
        readBody((body) => {
          if (!body.config) return sendError(400, "Missing 'config' in body");
          const merged = { ...session.getConfig(), ...body.config };
          const validationErrors = validateConfig(merged);
          if (validationErrors.length > 0) {
            const errorMsg = `Invalid game config: ${validationErrors.map((e) => e.message).join("; ")}`;
            return sendJson(400, { error: errorMsg, details: validationErrors });
          }
          const ok = session.updateConfig(merged);
          if (!ok) return sendError(400, "Cannot update config while game is in progress");
          return sendJson(200, {
            success: true,
            config: session.getConfig(),
            seats: publicSeats(session.getSeats(), session.getDevViewers()),
          });
        });
        return;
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
              startInLobby: body.startInLobby ?? false,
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
            seats: publicSeats(seats),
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

      // POST /api/games/:id/pause and /resume (round timer, SPEC §6)
      if (method === "POST" && (subpath === "pause" || subpath === "resume")) {
        const result = subpath === "pause" ? session.pause(seat.id) : session.resume(seat.id);
        if (!result.success) {
          return sendError(409, result.error ?? `Cannot ${subpath} the game`);
        }
        return sendJson(200, { success: true, roundInfo: session.getRoundInfo() });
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

  server.on("close", () => {
    clearInterval(cleanupInterval);
    for (const session of sessions.values()) {
      session.destroy();
    }
  });

  return server;
}
