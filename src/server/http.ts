import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { type GameConfig, DEFAULT_CONFIG, validateConfig } from "../config.js";
import { GameSession, type PlayerSeat, type SessionStatus } from "./session.js";
import { cleanName, parseCookies, PROFILE_COOKIE, profileCookie, ProfileStore, type Profile } from "./identity.js";
import { validateOrders } from "../engine/orders.js";
import { filterEventsForPlayer } from "../engine/log.js";
import { allCardsView, equipmentViews } from "../engine/view.js";
import type { Order } from "../types.js";

/**
 * A seat as other players may see it: never includes the login token. `devViewing` tells every
 * player that this seat currently uses the DEV view and sees hidden data (T99).
 */
export type PublicSeat = Omit<PlayerSeat, "token" | "profileId"> & { devViewing: boolean };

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
    const { token: _token, profileId: _profileId, ...rest } = seat;
    result[id] = { ...rest, devViewing: devViewers.has(id) };
  }
  return result;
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
  /** Most rooms at once, all statuses together; creating one more is refused (409). Default: 50. */
  maxRooms?: number;
}

/** How the room list names a room's status (SPEC §7.1 "Identity and rooms"). */
export type RoomPhase = "waiting" | "active" | "completed";

export /**
 * Public map structure for the lobby preview (no token required). Planet owners are the starting
 * capitals only before the game starts; while it runs they are withheld, since the live owners and
 * other players' home planets are fog-of-war information (SPEC §3.4).
 */
function mapPreviewData(session: GameSession) {
  const rawState = session.getState();
  const showOwners = session.getStatus() !== "in_progress";
  return {
    seed: session.getConfig().seed,
    planets: Object.values(rawState.planets).map((p) => ({
      id: p.id,
      name: p.name,
      ownerId: showOwners ? p.ownerId : null,
      position: p.position,
      ...(p.warp ? { warp: true } : {}),
    })),
    routes: rawState.routes.map((r) => ({
      from: r.from,
      to: r.to,
      ...(r.warp ? { warp: true } : {}),
      ...(r.extra ? { extra: true } : {}),
    })),
  };
}

function roomPhase(status: SessionStatus): RoomPhase {
  return status === "lobby" ? "waiting" : status === "in_progress" ? "active" : "completed";
}

export function createHttpServer(options?: HttpServerOptions): http.Server {
  const sessions = new Map<string, GameSession>();
  const staticDir = options?.staticDir ? path.resolve(options.staticDir) : null;
  const devMode = options?.devMode ?? false;
  const inactivityRounds = options?.inactivityRounds ?? 5;
  const maxInactivityTimeoutMs = options?.maxInactivityTimeoutMs ?? 15 * 60 * 1000;
  const maxRooms = options?.maxRooms ?? 50;
  const clockNow = (): number => (options?.sessionTimeoutClock ? options.sessionTimeoutClock.now() : Date.now());
  const profiles = new ProfileStore({ now: clockNow });
  let nextGameId = 1;

  /** Read per sweep, because the round duration can still change while a game is in the lobby. */
  const inactivityTimeoutMs = (session: GameSession): number =>
    Math.min(inactivityRounds * session.getConfig().roundDurationSeconds * 1000, maxInactivityTimeoutMs);

  const cleanupInactiveGames = () => {
    const now = clockNow();
    for (const [id, session] of sessions.entries()) {
      const idleTime = now - session.getLastActivityAt();
      if (idleTime >= inactivityTimeoutMs(session)) {
        session.destroy();
        sessions.delete(id);
      }
    }
  };

  const cleanupInterval = setInterval(() => {
    cleanupInactiveGames();
    profiles.prune();
  }, 10_000);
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

    // Browser profile identity (identity.ts): resolved from the HttpOnly cookie only. `ensureProfile`
    // creates one (and sets the cookie) for requests that seat a player.
    const forwardedProto = req.headers["x-forwarded-proto"];
    const secureRequest =
      (typeof forwardedProto === "string" && forwardedProto.split(",")[0]!.trim() === "https") ||
      Boolean((req.socket as { encrypted?: boolean }).encrypted);
    const cookieSecret = parseCookies(req.headers.cookie)[PROFILE_COOKIE];
    let profile: Profile | undefined = profiles.resolve(cookieSecret);
    if (profile && cookieSecret) {
      // Sliding expiry: every request renews the cookie's lifetime
      res.setHeader("Set-Cookie", profileCookie(cookieSecret, secureRequest));
    }
    const ensureProfile = (): Profile => {
      if (profile) return profile;
      const created = profiles.create();
      res.setHeader("Set-Cookie", profileCookie(created.secret, secureRequest));
      profile = created.profile;
      return profile;
    };

    // 2. API Routes
    if (pathname.startsWith("/api/")) {
      cleanupInactiveGames();
      // List active games: GET /api/games
      if (method === "GET" && pathname === "/api/games") {
        const gamesList = Array.from(sessions.entries()).map(([id, s]) => {
          const seats = Object.values(s.getSeats());
          const host = s.getSeats()[s.getCreatorSeatId()];
          const mine = profile ? s.getSeatByProfile(profile.id) : undefined;
          return {
            id,
            status: s.getStatus(),
            phase: roomPhase(s.getStatus()),
            playerCount: s.getConfig().playerCount,
            planetCount: s.getConfig().planetCount,
            humanCount: s.getHumanCount(),
            openSeats: s.getStatus() === "lobby" ? seats.filter((seat) => seat.isBot).length : 0,
            onlineCount: s.getOnlineSeatIds().length,
            round: s.getState().round,
            creatorSeatId: s.getCreatorSeatId(),
            hostName: host && !host.isBot ? host.name : null,
            hostOnline: s.isOnline(s.getCreatorSeatId()),
            mySeatId: mine?.id ?? null,
          };
        });
        return sendJson(200, { games: gamesList, maxRooms });
      }

      // This browser profile: its name and its seats in every room (SPEC §7.1). Seat tokens are
      // handed out here only to the profile the seat is bound to, so every tab of the same browser
      // profile acts as the same player, and another browser profile never sees them.
      if (pathname === "/api/session" && (method === "GET" || method === "POST")) {
        const respond = () => {
          const me = ensureProfile();
          const rooms = Array.from(sessions.entries()).flatMap(([id, s]) => {
            const seat = s.getSeatByProfile(me.id);
            return seat
              ? [{ gameId: id, seatId: seat.id, name: seat.name, token: seat.token, status: s.getStatus(), phase: roomPhase(s.getStatus()) }]
              : [];
          });
          return sendJson(200, { name: me.name, rooms });
        };
        if (method === "GET") return respond();
        readBody((body) => {
          const me = ensureProfile();
          const name = cleanName(body?.name);
          if (name) me.name = name;
          respond();
        });
        return;
      }

      // Create new game: POST /api/games
      if (method === "POST" && pathname === "/api/games") {
        readBody((body) => {
          if (sessions.size >= maxRooms) {
            return sendError(409, `The server already has ${maxRooms} rooms; close or finish one first`);
          }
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

          const me = ensureProfile();
          const requestedName = cleanName(body.name) || me.name;
          if (requestedName) {
            session.setPlayerName("player-1", requestedName);
            me.name = requestedName;
          }
          session.bindProfile("player-1", me.id);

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

      // The seat of this browser profile in this room, from the validated cookie only
      const profileSeat = profile ? session.getSeatByProfile(profile.id) : undefined;

      // Presence and host handover (SPEC §6): every request from a seated human marks it online;
      // a host who has been gone for a while hands the host role to an online human.
      {
        const presenceToken = getToken();
        const presenceSeat = (presenceToken ? session.getSeatByToken(presenceToken) : undefined) ?? profileSeat;
        if (presenceSeat && !presenceSeat.isBot) session.markSeen(presenceSeat.id);
        session.refreshHost();
      }

      // 2a. Public Lobby / Session endpoints (no token required)
      if (method === "GET" && subpath === "lobby") {
        return sendJson(200, {
          gameId,
          status: session.getStatus(),
          config: session.getConfig(),
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
          roundInfo: session.getRoundInfo(),
          creatorSeatId: session.getCreatorSeatId(),
          onlineSeatIds: session.getOnlineSeatIds(),
          devMode,
          // This browser profile's seat here, so a new tab continues as the same player
          you: profileSeat ? { seatId: profileSeat.id, name: profileSeat.name, token: profileSeat.token } : null,
          mapPreview: mapPreviewData(session),
        });
      }

      // Public map preview: GET /api/games/:id/map-preview
      if (method === "GET" && subpath === "map-preview") {
        return sendJson(200, { gameId, ...mapPreviewData(session) });
      }

      // Join game: POST /api/games/:id/join
      if (method === "POST" && subpath === "join") {
        readBody((body) => {
          const me = ensureProfile();
          const requestedName = cleanName(body.name);
          if (requestedName) me.name = requestedName;
          const requestedSeatId = typeof body.seatId === "string" ? body.seatId.trim() : undefined;
          const fresh = Boolean(body.fresh);
          const seats = session.getSeats();

          // 1. A seat this player already holds: by its token (unless forcing a fresh join), or by
          //    the browser profile. One browser profile is one player, so `fresh` never gives a
          //    second seat to a profile that holds one already.
          const existingToken = getToken();
          const tokenSeat = existingToken && !fresh ? session.getSeatByToken(existingToken) : undefined;
          const heldSeat = (tokenSeat && !tokenSeat.isBot ? tokenSeat : undefined) ?? session.getSeatByProfile(me.id);
          {
            const existingSeat = heldSeat;
            if (existingSeat) {
              // A seat held by token alone joins this browser profile; another profile's seat stays theirs
              if (!existingSeat.profileId) session.bindProfile(existingSeat.id, me.id);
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

          const claimRes = session.claimSeat(targetSeatId, requestedName || me.name || undefined);
          if (!claimRes.success || !claimRes.seat) {
            return sendError(409, claimRes.error ?? "Failed to claim seat");
          }
          session.bindProfile(claimRes.seat.id, me.id);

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

      // 2b. Authenticated endpoints: a seat token, or the seat of this browser profile
      const requestToken = getToken();
      const seat = (requestToken ? session.getSeatByToken(requestToken) : undefined) ?? profileSeat;
      if (!seat) {
        if (!requestToken) return sendError(401, "Missing authentication token");
        return sendError(403, "Invalid player token for this game");
      }
      const token = seat.token;
      // A token used from a browser profile binds the seat to it (e.g. a seat from before cookies)
      if (profile && !seat.isBot && !seat.profileId) session.bindProfile(seat.id, profile.id);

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

      // POST /api/games/:id/close (the host closes a waiting room; running games are never closed)
      if (method === "POST" && subpath === "close") {
        const isCreator = seat.id === session.getCreatorSeatId();
        if (!isCreator && !devMode) {
          return sendError(403, "Only the host can close this room");
        }
        if (session.getStatus() !== "lobby") {
          return sendError(409, "Only waiting rooms can be closed");
        }
        session.destroy();
        sessions.delete(gameId);
        return sendJson(200, { success: true, gameId, closed: true });
      }

      // POST /api/games/:id/reroll (DDR-009 §10): new market offers at once
      if (method === "POST" && subpath === "reroll") {
        const result = session.reroll(seat.id);
        if (!result.success) return sendError(409, result.error ?? "Cannot reroll");
        return sendJson(200, { success: true, cost: result.cost });
      }

      // POST /api/games/:id/surrender (SPEC §3.5)
      if (method === "POST" && subpath === "surrender") {
        const result = session.surrender(seat.id);
        if (!result.success) return sendError(409, result.error ?? "Cannot surrender");
        return sendJson(200, { success: true, roundInfo: session.getRoundInfo(), status: session.getStatus() });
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
        const view = session.getPlayerView(seat.id);
        const revealAllRequested = parsedUrl.searchParams.get("revealAll") === "true";
        const devReveal = devMode && revealAllRequested;
        // Spectators (SPEC §3.5): a player who is out watches with the whole map in a casual game
        const spectator = session.isSpectator(seat.id);
        const spectatorReveal = spectator && (session.getConfig().matchType ?? "casual") === "casual";
        const revealAll = devReveal || spectatorReveal;
        if (revealAll) {
          // Everyone sees who looks at hidden data through the DEV view (T99); spectators are out
          if (devReveal) session.markDevView(seat.id);
          const rawState = session.getState();
          for (const [pId, p] of Object.entries(rawState.planets)) {
            if (view.planets[pId]) {
              view.planets[pId]!.forces = p.forces;
              view.planets[pId]!.ownerId = p.ownerId;
            }
          }
          // Sieges of all players (DDR-003 §4), only in this gated DEV view
          for (const [pId, siege] of Object.entries(rawState.sieges ?? {})) {
            if (view.planets[pId]) {
              view.planets[pId]!.contested = true;
              view.planets[pId]!.landed = { ...siege.landed };
            }
          }
          // Equipment on every planet (DDR-007 §5), only in this gated DEV view
          for (const eq of equipmentViews(rawState)) {
            if (view.planets[eq.planetId]) view.planets[eq.planetId]!.equipment = eq;
          }
          // Every player's cards (DDR-004 §7), only in this gated DEV view
          if (devReveal) {
            const allCards = allCardsView(rawState, session.getConfig());
            if (allCards) view.allCards = allCards;
          }
        }
        const roundInfo = session.getRoundInfo();
        // Battle log (SPEC §3.6): dev mode (revealAll) sees every action, players only their own.
        const history = session.getEventHistory();
        const eventLog = revealAll ? [...history] : filterEventsForPlayer(history, seat.id);
        return sendJson(200, {
          seat: { id: seat.id, name: seat.name, ready: seat.ready, surrendered: seat.surrendered === true },
          spectator,
          spectatorReveal,
          roundInfo,
          view,
          eventLog,
          // Queued orders of this seat, so every tab of the player shows the same draft
          pendingOrders: spectator ? [] : session.getPendingOrders(seat.id),
          // Everyone's ready ticks (public), so all clients show who is still planning
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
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
          if (firstHuman && profile) newSession.bindProfile(firstHuman.id, profile.id);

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
