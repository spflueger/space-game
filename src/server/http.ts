import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type GameConfig, DEFAULT_CONFIG, validateConfig } from "../config.js";
import { GameSession, type PlayerSeat, type SessionStatus } from "./session.js";
import { cleanName, PLAYER_ID_HEADER, PlayerStore, type Player } from "./identity.js";
import { orderPlanning, validateOrders } from "../engine/orders.js";
import { withLockedPlays } from "../engine/instant.js";
import { filterEventsForPlayer } from "../engine/log.js";
import { allCardsView, revealView, type PlayerView } from "../engine/view.js";
import type { GameState, Order, PlayCardOrder } from "../types.js";

/**
 * A seat as other players may see it: never includes the owner's player id, which is that
 * player's credential. `devViewing` tells every player that this seat currently uses the DEV view
 * and sees hidden data (T99).
 */
export type PublicSeat = Omit<PlayerSeat, "ownerId"> & { devViewing: boolean };

/** Strips the owners' player ids from the seat list before it goes into a response. */
export function publicSeats(
  seats: Readonly<Record<string, PlayerSeat>>,
  devViewers: ReadonlySet<string> = new Set()
): Record<string, PublicSeat> {
  const result: Record<string, PublicSeat> = {};
  for (const [id, seat] of Object.entries(seats)) {
    const { ownerId: _ownerId, ...rest } = seat;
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
  /** Most watchers per room, resigned players not counted (SPEC §3.5 "Watching"). Default: 5. */
  maxSpectators?: number;
}

/** A new random room id, `game-` and 6 base-36 characters (SPEC §7.1). */
export function newRoomId(taken: (id: string) => boolean): string {
  for (;;) {
    const id = `game-${crypto.randomBytes(6).readUIntBE(0, 6).toString(36).slice(-6).padStart(6, "0")}`;
    if (!taken(id)) return id;
  }
}

/** How the room list names a room's status (SPEC §7.1 "Identity and rooms"). */
export type RoomPhase = "waiting" | "active" | "completed";

export /**
 * Public map structure for the lobby preview (no player id required). Planet owners are the starting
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

/**
 * Fills a view with the whole map: true owners and forces, every siege and all equipment. Used for
 * the DEV view and for spectators (SPEC §3.5), in Deep Space also every enemy fleet (DDR-012);
 * never adds anyone's cards.
 */
function revealMap(session: GameSession, view: PlayerView): void {
  revealView(view, session.getState());
}

/** A state without the players' cards (DDR-004: hidden data), for spectators' history. */
function withoutCards(state: GameState): GameState {
  const { cards: _cards, beacons: _beacons, ...rest } = state;
  return rest;
}

/**
 * The full game record (SPEC §3.7). `withCards: false` (spectators while the game runs, SPEC §3.5)
 * drops every player's cards and beacons from the states.
 */
function gameRecord(session: GameSession, gameId: string, options: { withCards: boolean }) {
  const rounds = session.getRoundHistory();
  const currentState = session.getState();
  return {
    format: "space-game-record/1",
    gameId,
    exportedAt: new Date().toISOString(),
    config: session.getConfig(),
    seats: publicSeats(session.getSeats(), session.getDevViewers()),
    roundInfo: session.getRoundInfo(),
    rounds: options.withCards
      ? rounds
      : rounds.map((r) => ({ ...r, stateBefore: withoutCards(r.stateBefore) })),
    currentState: options.withCards ? currentState : withoutCards(currentState),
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
  const players = new PlayerStore({ now: clockNow });
  /** When each room was created (room list order); kept across restarts of its match */
  const createdAt = new Map<string, number>();
  /** Room ids ever used, so a stale link never opens another room */
  const usedRoomIds = new Set<string>();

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
        createdAt.delete(id);
      }
    }
  };

  const cleanupInterval = setInterval(() => {
    cleanupInactiveGames();
    players.prune();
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

    // Player identity (identity.ts): the player id the client sends with every request
    const playerHeader = req.headers[PLAYER_ID_HEADER];
    const me: Player | undefined = players.get(typeof playerHeader === "string" ? playerHeader.trim() : undefined);
    const unknownPlayer = () =>
      sendJson(401, { error: "Unknown player: register with POST /api/players first", code: "unknown_player" });

    // 2. API Routes
    if (pathname.startsWith("/api/")) {
      cleanupInactiveGames();
      // List active games: GET /api/games
      if (method === "GET" && pathname === "/api/games") {
        const gamesList = Array.from(sessions.entries()).map(([id, s]) => {
          const seats = Object.values(s.getSeats());
          const host = s.getSeats()[s.getCreatorSeatId()];
          const mine = s.getSeatByOwner(me?.id);
          const status = s.getStatus();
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
            createdAt: createdAt.get(id) ?? 0,
            spectatorCount: s.getSpectators().length,
            canWatch: status !== "game_over" && s.canWatch(),
            watching: s.getSpectator(me?.id) !== undefined,
          };
        });
        return sendJson(200, { games: gamesList, maxRooms });
      }

      // Register a player: POST /api/players { name }
      if (method === "POST" && pathname === "/api/players") {
        readBody((body) => {
          const player = players.register(body?.name);
          sendJson(201, { playerId: player.id, name: player.name });
        });
        return;
      }

      // This player: name and seats in every room (GET), or a new name (POST)
      if (pathname === "/api/players/me" && (method === "GET" || method === "POST")) {
        if (!me) return unknownPlayer();
        const respond = () => {
          type MyRoom = { gameId: string; seatId: string | null; watching?: boolean; name: string; status: SessionStatus; phase: RoomPhase };
          const rooms = Array.from(sessions.entries()).flatMap(([id, s]): MyRoom[] => {
            const seat = s.getSeatByOwner(me.id);
            const watching = s.getSpectator(me.id);
            if (seat) return [{ gameId: id, seatId: seat.id, name: seat.name, status: s.getStatus(), phase: roomPhase(s.getStatus()) }];
            if (watching) return [{ gameId: id, seatId: null, watching: true, name: watching.name, status: s.getStatus(), phase: roomPhase(s.getStatus()) }];
            return [];
          });
          return sendJson(200, { playerId: me.id, name: me.name, rooms });
        };
        if (method === "GET") return respond();
        readBody((body) => {
          const name = cleanName(body?.name);
          if (name) me.name = name;
          respond();
        });
        return;
      }

      // Create new game: POST /api/games
      if (method === "POST" && pathname === "/api/games") {
        if (!me) return unknownPlayer();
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
              maxSpectators: options?.maxSpectators,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            return sendJson(400, { error: `Failed to initialize game: ${msg}` });
          }

          const requestedName = cleanName(body.name) || me.name;
          if (requestedName) {
            session.setPlayerName("player-1", requestedName);
            me.name = requestedName;
          }
          session.setOwner("player-1", me.id);

          const gameId = newRoomId((id) => usedRoomIds.has(id));
          usedRoomIds.add(gameId);
          sessions.set(gameId, session);
          createdAt.set(gameId, clockNow());

          const seat = session.getSeats()["player-1"]!;
          return sendJson(201, {
            gameId,
            seatId: seat.id,
            name: seat.name,
            status: session.getStatus(),
            seats: publicSeats(session.getSeats()),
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

      // The seat this player owns in this room, or their watcher entry (SPEC §3.5 "Watching")
      const mySeat = session.getSeatByOwner(me?.id);
      const myWatch = mySeat ? undefined : session.getSpectator(me?.id);

      // Presence and host handover (SPEC §6): every request from a seated human marks it online;
      // a host who has been gone for a while hands the host role to an online human.
      if (mySeat) session.markSeen(mySeat.id);
      session.refreshHost();

      // 2a. Public Lobby / Session endpoints (no player id required)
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
          // This player's seat here, or null
          mySeatId: mySeat?.id ?? null,
          spectators: session.getSpectators().map(({ id, name, resigned }) => ({ id, name, resigned })),
          mySpectatorId: myWatch?.id ?? null,
          canWatch: session.getStatus() !== "game_over" && session.canWatch(),
          mapPreview: mapPreviewData(session),
        });
      }

      // Public map preview: GET /api/games/:id/map-preview
      if (method === "GET" && subpath === "map-preview") {
        return sendJson(200, { gameId, ...mapPreviewData(session) });
      }

      // Join game: POST /api/games/:id/join
      if (method === "POST" && subpath === "join") {
        if (!me) return unknownPlayer();
        readBody((body) => {
          const requestedName = cleanName(body.name);
          if (requestedName) me.name = requestedName;
          const requestedSeatId = typeof body.seatId === "string" ? body.seatId.trim() : undefined;
          const joined = (seat: PlayerSeat) =>
            sendJson(200, {
              success: true,
              seatId: seat.id,
              name: seat.name,
              status: session.getStatus(),
              seats: publicSeats(session.getSeats(), session.getDevViewers()),
            });

          // 1. A seat this player holds already: joining again returns it (or switches, in the lobby)
          if (mySeat) {
            session.touchActivity();
            if (requestedSeatId && requestedSeatId !== mySeat.id) {
              const switchRes = session.switchSeat(mySeat.id, requestedSeatId);
              if (!switchRes.success || !switchRes.seat) {
                return sendError(409, switchRes.error ?? "Failed to switch seat");
              }
              if (requestedName) session.setPlayerName(switchRes.seat.id, requestedName);
              return joined(switchRes.seat);
            }
            if (requestedName) session.setPlayerName(mySeat.id, requestedName);
            return joined(mySeat);
          }

          // 2. New seats are only handed out in the lobby. Once the match runs, a seat cannot be
          //    switched from bot to human.
          if (session.getStatus() !== "lobby") {
            return sendError(409, "Game already started");
          }

          // 3. Take the requested bot seat, or the first one
          const targetSeatId = requestedSeatId ?? Object.values(session.getSeats()).find((s) => s.isBot)?.id;
          if (!targetSeatId) {
            return sendError(409, "Game is full, no available player slots");
          }
          const claimRes = session.claimSeat(targetSeatId, requestedName || me.name || undefined);
          if (!claimRes.success || !claimRes.seat) {
            return sendError(409, claimRes.error ?? "Failed to claim seat");
          }
          session.setOwner(claimRes.seat.id, me.id);
          return joined(claimRes.seat);
        });
        return;
      }

      // Watching without a seat (SPEC §3.5 "Watching")
      if (method === "POST" && subpath === "watch") {
        if (!me) return unknownPlayer();
        if (session.getStatus() === "game_over") return sendError(409, "This game is over");
        const res = session.addSpectator(me.id, me.name);
        if (!res.success || !res.spectator) return sendError(409, res.error ?? "Cannot watch this game");
        return sendJson(200, { success: true, spectatorId: res.spectator.id, spectators: session.getSpectators() });
      }
      if (method === "POST" && subpath === "unwatch") {
        if (!me) return unknownPlayer();
        return sendJson(200, { success: true, watching: false, wasWatching: session.removeSpectator(me.id) });
      }
      if (method === "GET" && (subpath === "state" || subpath === "") && myWatch) {
        // Deep Space (DDR-012): a watcher has found no planet, so the view needs the whole map
        const view = session.getPlayerView(myWatch.id, { revealMap: true });
        revealMap(session, view);
        return sendJson(200, {
          seat: { id: "", name: myWatch.name, ready: false, surrendered: false },
          watching: true,
          spectator: true,
          spectatorReveal: true,
          roundInfo: session.getRoundInfo(),
          view,
          eventLog: [...session.getEventHistory()],
          pendingOrders: [],
          seats: publicSeats(session.getSeats(), session.getDevViewers()),
          creatorSeatId: session.getCreatorSeatId(),
          devMode,
        });
      }
      // Watchers browse the past rounds while the game runs, without anyone's cards (SPEC §3.5)
      if (method === "GET" && subpath === "history" && myWatch) {
        return sendJson(200, gameRecord(session, gameId, { withCards: session.getState().isGameOver === true }));
      }

      // 2b. Endpoints for the seat this player owns in this room
      if (!me) return unknownPlayer();
      if (!mySeat) return sendError(403, myWatch ? "Spectators cannot do this" : "You have no seat in this game");
      const seat = mySeat;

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
          if (typeof body.spectatorId === "string") {
            if (!session.kickSpectator(body.spectatorId)) return sendError(404, "No such spectator");
            return sendJson(200, { success: true, spectators: session.getSpectators() });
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
        createdAt.delete(gameId);
        return sendJson(200, { success: true, gameId, closed: true });
      }

      // POST /api/games/:id/instant-play (DDR-010 §3): a Draw play resolves at once and locks
      if (method === "POST" && subpath === "instant-play") {
        readBody((body) => {
          const order = body.order as PlayCardOrder | undefined;
          if (!order || typeof order !== "object" || order.type !== "PLAY_CARD" || typeof order.cardId !== "string") {
            return sendError(400, "Request body must contain a PLAY_CARD 'order'");
          }
          const targets = order.targets;
          if (targets !== undefined && (typeof targets !== "object" || targets === null || Object.values(targets).some((t) => typeof t !== "string"))) {
            return sendError(400, "'targets' must map keywords to ids");
          }
          const result = session.instantPlay(seat.id, { ...order, playerId: seat.id });
          if (!result.success) return sendError(409, result.error ?? "Cannot play that card now");
          return sendJson(200, { success: true, drawn: result.drawn });
        });
        return;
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
        const rejoinedSeat = session.rejoinGame(seat.id);
        if (!rejoinedSeat) return sendError(404, "Seat not found");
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
          const name = seat.name;
          session.quitGame(seat.id, { permanent });

          // Auto-cleanup: If all human players have left permanently, delete the game session
          let gameDeleted = false;
          if (permanent && session.getHumanCount() === 0) {
            session.destroy();
            sessions.delete(gameId);
            createdAt.delete(gameId);
            gameDeleted = true;
          }
          // A resigned player watches on in a casual room (SPEC §3.5 "Watching")
          const watching = permanent && !gameDeleted && session.addSpectator(me.id, name, { resigned: true }).success;

          return sendJson(200, {
            watching,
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
        // After the game nothing is secret any more (SPEC §3.7): every seat may use the god view
        const gameOver = session.getState().isGameOver === true;
        const devReveal = (devMode || gameOver) && revealAllRequested;
        // Spectators (SPEC §3.5): a player who is out watches with the whole map in a casual game
        const spectator = session.isSpectator(seat.id);
        const spectatorReveal = spectator && (session.getConfig().matchType ?? "casual") === "casual";
        const revealAll = devReveal || spectatorReveal;
        // Deep Space (DDR-012): the DEV and spectator views see the whole map, not only the known part
        const view = session.getPlayerView(seat.id, { revealMap: revealAll });
        if (revealAll) {
          // Everyone sees who looks at hidden data through the DEV view (T99); spectators are out.
          // After the game it is no longer hidden, so nobody is marked.
          if (devReveal && !gameOver) session.markDevView(seat.id);
          revealMap(session, view);
          // Every player's cards (DDR-004 §7), only in this gated DEV view
          if (devReveal) {
            const allCards = allCardsView(session.getState(), session.getConfig());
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
          // The god view and the game history are open to every seat once the game is over
          postGameReveal: gameOver,
        });
      }

      // GET /api/games/:id/history (SPEC §3.7): full, unfiltered game record.
      // Hidden data leaves the server only here, and only when the server runs in DEV_MODE or the
      // game is over, the request comes from a player seated in this game (checked above) and the
      // client asks for it.
      if (method === "GET" && subpath === "history") {
        const gameOver = session.getState().isGameOver === true;
        // A player who is out of a casual game watches the whole map, so the past rounds too (SPEC §3.5)
        const casualSpectator = session.isSpectator(seat.id) && (session.getConfig().matchType ?? "casual") === "casual";
        if (!devMode && !gameOver && !casualSpectator) {
          return sendError(403, "The game history is only available after the game or when the server runs in DEV_MODE");
        }
        if (!gameOver && devMode) session.markDevView(seat.id);
        const roundInfo = session.getRoundInfo();
        // Spectators never see other players' cards while the game runs
        const record = gameRecord(session, gameId, { withCards: devMode || gameOver });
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
              maxSpectators: options?.maxSpectators,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            return sendJson(400, { error: `Failed to initialize game: ${msg}` });
          }

          session.destroy();
          sessions.set(gameId, newSession);

          const seats = newSession.getSeats();
          const firstHuman = Object.values(seats).find((s) => !s.isBot);
          if (firstHuman) newSession.setOwner(firstHuman.id, me.id);

          return sendJson(200, {
            success: true,
            gameId,
            seatId: firstHuman?.id ?? "player-1",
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

          // Validate orders with engine, together with the round's locked plays (DDR-010 §3)
          const state = session.getState();
          const config = session.getConfig();
          const validation = validateOrders(state, seat.id, withLockedPlays(state, seat.id, orders), config);
          if (!validation.valid) {
            // ADR-002: the orders the server still holds and their numbers, so the client shows them
            const pendingOrders = session.getPendingOrders(seat.id);
            const held = validateOrders(state, seat.id, withLockedPlays(state, seat.id, pendingOrders), config);
            return sendJson(400, {
              error: "Invalid orders submitted",
              rejections: validation.rejectedOrders,
              pendingOrders,
              planning: orderPlanning(state, seat.id, held.acceptedOrders, config),
            });
          }

          // The locked plays stay in the state; only the player's own orders are stored
          const own = validation.acceptedOrders.filter((o) => !(o.type === "PLAY_CARD" && o.locked));
          const success = session.submitOrders(seat.id, own);
          if (!success) {
            return sendError(400, "Game is over or orders cannot be accepted");
          }
          // ADR-002 §5: Ready together with the orders it locks in, in one step
          if (body.ready === true) session.markReady(seat.id);

          return sendJson(200, {
            success: true,
            acceptedOrdersCount: validation.acceptedOrders.length,
            ready: seat.ready,
            // ADR-002: the server's planning numbers replace the client's preview
            planning: orderPlanning(state, seat.id, validation.acceptedOrders, config),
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
