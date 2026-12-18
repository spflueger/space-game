import { CardsButton } from "./CardGallery.js";
import { useState } from "preact/hooks";
import { settingsSummary } from "../settingsSummary.js";
import { lobbyReadyButtonState } from "../readyState.js";
import { AdminPanel } from "./AdminPanel.js";
import { LobbyMapPreview, type LobbyMapData } from "./LobbyMapPreview.js";
import { HelpButton } from "./HowToPlay.js";
import { OptionsButton } from "./PlayerOptionsDialog.js";
import { RoomList } from "./RoomList.js";

export interface LobbySeat {
  id: string;
  name: string;
  isBot: boolean;
  ready: boolean;
  isAway?: boolean;
  /** Uses the DEV view right now and sees hidden data (T99) */
  devViewing?: boolean;
}

export interface LobbyProps {
  gameId: string | null;
  currentSeatId: string | null;
  currentName: string;
  creatorSeatId?: string;
  matchInProgress?: boolean;
  seats: Record<string, LobbySeat>;
  config: Record<string, any> | null;
  mapPreview?: LobbyMapData;
  devMode: boolean;
  onCreateGame?: (name: string) => Promise<void>;
  onJoin: (name: string) => Promise<void>;
  onClaimSlot?: (seatId: string) => Promise<void>;
  onToggleSlot: (seatId: string, isBot: boolean) => Promise<void>;
  onKickPlayer?: (seatId: string) => Promise<void>;
  onBotAction?: (action: "add" | "remove") => Promise<void>;
  onToggleLobbyReady?: (ready: boolean) => Promise<void>;
  onUpdateConfig: (newConfig: Record<string, any>) => Promise<{ ok: boolean; details?: any[]; error?: string }>;
  onStartGame: () => Promise<void>;
  onRejoinGame?: () => Promise<void>;
  onLeavePermanently?: () => Promise<void>;
  /** Opens the how-to-play dialog (the `?` button). */
  onShowHelp?: () => void;
  /** Opens the personal options (⚙: icon size, sound, music) */
  onShowOptions?: () => void;
  /** Opens the card gallery; shown while the room uses the Command Deck */
  onShowCards?: () => void;
  /** Human seats whose client polled recently; others get an "Offline" badge (SPEC §6) */
  onlineSeatIds?: string[];
  /** Leaves this room's page for the room list (keeps the seat) */
  onShowRooms?: () => void;
  /** Opens a room this player is in, or joins a waiting room (room list) */
  onEnterRoom?: (gameId: string, action: "open" | "join") => Promise<void> | void;
  /** Watches a room from the room list (SPEC §3.5 "Watching") */
  onWatchRoom?: (gameId: string) => Promise<void> | void;
  /** Watchers of this room, in joining order */
  spectators?: Array<{ id: string; name: string; resigned?: boolean }>;
  /** This player's watcher id in this room, if they watch */
  mySpectatorId?: string | null;
  /** The host removes a watcher */
  onKickSpectator?: (spectatorId: string) => void;
  /** This player stops watching */
  onStopWatching?: () => void;
  /** Host: closes a waiting room */
  onCloseRoom?: (gameId: string) => Promise<void>;
}

export function Lobby({
  gameId,
  currentSeatId,
  currentName,
  creatorSeatId = "player-1",
  matchInProgress = false,
  seats,
  config,
  mapPreview,
  devMode,
  onCreateGame,
  onJoin,
  onClaimSlot,
  onToggleSlot,
  onKickPlayer,
  onBotAction,
  onToggleLobbyReady,
  onUpdateConfig,
  onStartGame,
  onRejoinGame,
  onLeavePermanently,
  onShowHelp,
  onShowOptions,
  onShowCards,
  onlineSeatIds,
  onShowRooms,
  onEnterRoom,
  onWatchRoom,
  spectators = [],
  mySpectatorId = null,
  onKickSpectator,
  onStopWatching,
  onCloseRoom,
}: LobbyProps) {
  const [nameInput, setNameInput] = useState(currentName || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const seatList = Object.values(seats);
  const isJoined = Boolean(currentSeatId && seats[currentSeatId]);
  const isCreator = Boolean(currentSeatId && currentSeatId === creatorSeatId) || devMode;
  const humanSeats = seatList.filter((s) => !s.isBot);
  const mySeat = currentSeatId ? seats[currentSeatId] : undefined;
  const allHumansReady = humanSeats.length > 0 && humanSeats.every((s) => s.ready);
  const lobbyReady = lobbyReadyButtonState(Boolean(mySeat?.ready));
  const playerCount = config?.playerCount ?? seatList.length;

  const handleNameSubmit = async (e: Event) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      if (!gameId && onCreateGame) {
        await onCreateGame(nameInput.trim());
      } else {
        await onJoin(nameInput.trim());
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to submit");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStart = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onStartGame();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to start match");
      setIsSubmitting(false);
    }
  };

  // 1. Initial State: No Game Exists -> Create Game Screen
  if (!gameId) {
    return (
      <div class="lobby-container lobby-create-screen">
        <div class="lobby-card lobby-create-card">
          <div class="brand-section" style={{ justifyContent: "center", marginBottom: "16px" }}>
            <svg class="brand-logo" width="40" height="40" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="5" fill="#38bdf8" />
              <ellipse cx="12" cy="12" rx="11" ry="4" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.8" transform="rotate(-28 12 12)" />
              <ellipse cx="12" cy="12" rx="11" ry="4" stroke="#818cf8" stroke-width="1.2" stroke-opacity="0.5" transform="rotate(28 12 12)" />
            </svg>
            <h1 class="lobby-title" style={{ fontSize: "24px" }}>SPACE GAME</h1>
          </div>
          {onEnterRoom && onCloseRoom && <RoomList onEnter={onEnterRoom} onWatch={onWatchRoom} onClose={onCloseRoom} />}
          <h2 class="room-create-title">Create a new room</h2>
          <p style={{ color: "#94a3b8", fontSize: "14px", marginBottom: "12px" }}>
            You become its host. Other rooms keep running; you can be in several at once.
          </p>

          {errorMsg && <div class="lobby-alert-error">{errorMsg}</div>}

          <form onSubmit={handleNameSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <input
              type="text"
              class="lobby-input"
              placeholder="Enter your commander name..."
              value={nameInput}
              onInput={(e) => setNameInput((e.target as HTMLInputElement).value)}
              maxLength={24}
              required
              autoFocus
            />
            <button
              type="submit"
              class="btn btn-primary btn-large"
              disabled={isSubmitting || !nameInput.trim()}
            >
              🌟 Create Room
            </button>
          </form>
          {onShowHelp && (
            <button type="button" class="btn btn-secondary btn-sm lobby-help-link" onClick={onShowHelp}>
              ? How to play
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div class="lobby-container">
      {/* Lobby Header */}
      <div class="lobby-header">
        <div class="brand-section">
          <svg class="brand-logo" width="32" height="32" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="5" fill="#38bdf8" />
            <ellipse cx="12" cy="12" rx="11" ry="4" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.8" transform="rotate(-28 12 12)" />
            <ellipse cx="12" cy="12" rx="11" ry="4" stroke="#818cf8" stroke-width="1.2" stroke-opacity="0.5" transform="rotate(28 12 12)" />
          </svg>
          <div>
            <h1 class="lobby-title">SPACE GAME LOBBY</h1>
            <div class="lobby-subtitle">
              Room: <span class="lobby-room-code">{gameId}</span>
              {matchInProgress && <span class="lobby-badge-inprogress">MATCH IN PROGRESS</span>}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          {onShowRooms && (
            <button type="button" class="btn btn-secondary btn-sm" id="btn-show-rooms" onClick={onShowRooms} title="All game rooms (you keep your seat here)">
              🛰 Rooms
            </button>
          )}
          {isCreator && !matchInProgress && gameId && onCloseRoom && (
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              id="btn-close-room"
              onClick={() => {
                if (confirm(`Close room ${gameId}? Everyone in it goes back to the room list.`)) onCloseRoom(gameId);
              }}
            >
              ✕ Close room
            </button>
          )}
          {onShowCards && config?.cardMode === "commandDeck" && <CardsButton onClick={onShowCards} />}
          {onShowOptions && <OptionsButton onClick={onShowOptions} />}
          {onShowHelp && <HelpButton onClick={onShowHelp} />}
        </div>
      </div>

      {errorMsg && <div class="lobby-alert-error">{errorMsg}</div>}

      {/* Rejoin Banner if Match is in Progress and Player holds a seat */}
      {matchInProgress && isJoined && onRejoinGame && (
        <div class="lobby-rejoin-banner">
          <div>
            <div style={{ fontWeight: 800, fontSize: "16px", color: "#38bdf8" }}>
              ⚔️ Active Match in Progress!
            </div>
            <div style={{ fontSize: "13px", color: "#cbd5e1" }}>
              Your fleet is currently holding position in sector {mySeat?.id}. An AI bot has taken temporary control.
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              class="btn btn-primary"
              style={{ padding: "8px 16px", fontWeight: 700 }}
              onClick={onRejoinGame}
            >
              🎮 Rejoin Active Match
            </button>
            {onLeavePermanently && (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                onClick={onLeavePermanently}
              >
                Leave Permanently
              </button>
            )}
          </div>
        </div>
      )}

      <div class="lobby-body">
        {/* Left Column: Player Call-sign & Seat Manifest */}
        <div class="lobby-col lobby-col-left">
          {/* 1. Player Identity Form */}
          {!matchInProgress && (
            <div class="lobby-card">
              <h3 class="lobby-card-title">👨‍🚀 Commander Call-Sign</h3>
              <form onSubmit={handleNameSubmit} class="lobby-name-form">
                <input
                  type="text"
                  class="lobby-input"
                  placeholder="Enter your commander name..."
                  value={nameInput}
                  onInput={(e) => setNameInput((e.target as HTMLInputElement).value)}
                  maxLength={24}
                  required
                />
                <button
                  type="submit"
                  class="btn btn-primary"
                  disabled={isSubmitting || !nameInput.trim()}
                >
                  {isJoined ? "Update Name" : "Join Fleet"}
                </button>
              </form>
            </div>
          )}

          {/* 2. Seat Manifest & Slot Controls */}
          <div class="lobby-card">
            <div class="lobby-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 class="lobby-card-title" style={{ margin: 0 }}>
                🛰️ Player Manifest ({humanSeats.length} Humans, {seatList.length - humanSeats.length} Bots)
              </h3>

              {/* Owner Bot Controls */}
              {isCreator && !matchInProgress && onBotAction && (
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    disabled={playerCount >= 4}
                    onClick={() => onBotAction("add")}
                    title="Add a CPU Bot slot (increases players up to 4)"
                  >
                    + Add Bot
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    disabled={playerCount <= 2}
                    onClick={() => onBotAction("remove")}
                    title="Remove a CPU Bot slot (down to 2 players)"
                  >
                    − Remove Bot
                  </button>
                </div>
              )}
            </div>

            <div class="lobby-seats-list">
              {seatList.map((seat, index) => {
                const isCurrent = seat.id === currentSeatId;
                const isHost = seat.id === creatorSeatId;

                return (
                  <div
                    key={seat.id}
                    class={`lobby-seat-item ${isCurrent ? "lobby-seat-self" : ""} ${seat.isBot ? "lobby-seat-bot" : "lobby-seat-human"} ${seat.isBot && !matchInProgress && onClaimSlot ? "lobby-seat-claimable" : ""}`}
                    onClick={(e) => {
                      if (
                        seat.isBot &&
                        !matchInProgress &&
                        onClaimSlot &&
                        (e.target as HTMLElement).tagName !== "BUTTON"
                      ) {
                        onClaimSlot(seat.id);
                      }
                    }}
                  >
                    <div class="lobby-seat-num">#{index + 1}</div>
                    <div class="lobby-seat-details">
                      <div class="lobby-seat-name">
                        {seat.name}
                        {isHost && <span class="lobby-badge-host" title="Room Host / Game Owner">👑 HOST</span>}
                        {isCurrent && <span class="lobby-badge-you">YOU</span>}
                        {!seat.isBot && (
                          <span class={`lobby-badge-ready ${seat.ready ? "ready-yes" : "ready-no"}`}>
                            {seat.ready ? "✓ Ready" : "⏳ Not Ready"}
                          </span>
                        )}
                        {seat.isAway && <span class="lobby-badge-away">Away</span>}
                        {seat.devViewing && (
                          <span class="lobby-badge-dev" title="Has the DEV view on: sees all hidden information">
                            👁 DEV
                          </span>
                        )}
                        {!seat.isBot && !seat.isAway && onlineSeatIds && !onlineSeatIds.includes(seat.id) && (
                          <span class="lobby-badge-away" title="This player's game tab has not been in contact for a while (closed or offline). After 30 s without contact the host role moves to an online player.">
                            Offline
                          </span>
                        )}
                      </div>
                      <div class="lobby-seat-type">
                        {seat.isBot ? "🤖 CPU Bot" : "👤 Human Commander"}
                      </div>
                    </div>

                    <div class="lobby-seat-actions">
                      {/* Take or switch to this bot slot */}
                      {seat.isBot && !matchInProgress && onClaimSlot && (
                        <button
                          type="button"
                          class={`btn btn-sm ${isJoined ? "btn-secondary" : "btn-primary"}`}
                          onClick={() => onClaimSlot(seat.id)}
                          title={isJoined ? "Switch to this slot" : "Take this player slot"}
                        >
                          {isJoined ? "Switch Here" : "Take Seat"}
                        </button>
                      )}

                      {/* Host can kick other human players */}
                      {isCreator && !isCurrent && !seat.isBot && !matchInProgress && onKickPlayer && (
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm"
                          style={{ color: "#ef4444" }}
                          onClick={() => onKickPlayer(seat.id)}
                          title="Kick this player from the lobby"
                        >
                          Kick
                        </button>
                      )}

                      {/* Host can toggle slots between bot and human */}
                      {isCreator && !isCurrent && !matchInProgress && (
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm"
                          onClick={() => onToggleSlot(seat.id, !seat.isBot)}
                          title={seat.isBot ? "Convert to Human Player Slot" : "Convert to CPU Bot"}
                        >
                          {seat.isBot ? "Make Human" : "Make Bot"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Watchers (SPEC §3.5 "Watching") */}
          {(spectators.length > 0 || mySpectatorId) && (
            <div class="lobby-card" id="lobby-spectators">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <h3 class="lobby-card-title" style={{ margin: 0 }}>👁 Watching ({spectators.length})</h3>
                {mySpectatorId && onStopWatching && (
                  <button type="button" class="btn btn-secondary btn-sm" onClick={onStopWatching}>
                    Stop watching
                  </button>
                )}
              </div>
              {mySpectatorId && !matchInProgress && (
                <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "8px" }}>
                  You are watching. Take a free bot slot to play instead.
                </div>
              )}
              <ul class="lobby-spectator-list" style={{ listStyle: "none", padding: 0, margin: "8px 0 0" }}>
                {spectators.map((s) => (
                  <li key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 0" }}>
                    <span>
                      {s.name}
                      {s.id === mySpectatorId ? " (you)" : ""}
                      {s.resigned ? " · resigned" : ""}
                    </span>
                    {isCreator && s.id !== mySpectatorId && onKickSpectator && (
                      <button type="button" class="btn btn-secondary btn-sm" title={`Remove ${s.name}`} onClick={() => onKickSpectator(s.id)}>
                        ✕
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 3. Ready Toggle & Launch Operation Card */}
          {!matchInProgress && (
            <div class="lobby-card lobby-start-card">
              {/* Ready Toggle for Joined Human Players */}
              {isJoined && onToggleLobbyReady && (
                <div style={{ marginBottom: "16px" }}>
                  <button
                    type="button"
                    class={`btn btn-large ready-toggle ready-${lobbyReady.tone}`}
                    style={{ width: "100%", fontWeight: 800 }}
                    onClick={() => onToggleLobbyReady(!mySeat?.ready)}
                  >
                    {lobbyReady.label}
                  </button>
                  <div class={`ready-hint ready-hint-${lobbyReady.tone}`}>
                    <strong class="ready-status">{lobbyReady.status}</strong>
                  </div>
                </div>
              )}

              {/* Host Start Game Controls */}
              {isCreator ? (
                <>
                  <div class="lobby-start-desc">
                    {allHumansReady
                      ? "All commanders are ready! You can now launch the operation."
                      : "Waiting for all human commanders to mark Ready before launching."}
                  </div>
                  <button
                    type="button"
                    class="btn btn-primary btn-large lobby-start-btn"
                    disabled={isSubmitting || !allHumansReady}
                    onClick={handleStart}
                  >
                    🚀 Launch Operation (Start Game)
                  </button>
                </>
              ) : (
                <div class="lobby-start-desc" style={{ fontSize: "13px", color: "#94a3b8" }}>
                  {allHumansReady
                    ? "All commanders are ready. Waiting for the Host to launch operation..."
                    : mySeat?.ready
                      ? "Waiting for the other commanders to mark ready..."
                      : "Press Mark ready to play above when you are set."}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Galaxy Map Preview & Mission Parameters */}
        {!matchInProgress && (
          <div class="lobby-col lobby-col-right">
            <div class="lobby-card">
              <h3 class="lobby-card-title">🌌 Galaxy Map Preview</h3>
              <LobbyMapPreview
                mapData={mapPreview}
                distribution={config?.distribution}
                seed={config?.seed}
              />
            </div>

            <div class="lobby-card">
              <h3 class="lobby-card-title">📋 At a glance</h3>
              <ul class="settings-summary" id="settings-summary">
                {settingsSummary(config).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Settings area: the game settings spread over the dashboard, sections as cards */}
        {!matchInProgress && (
          <div class="lobby-col lobby-col-settings">
            <div class="lobby-card lobby-settings-card">
              <h3 class="lobby-card-title">⚙️ Game settings{isCreator ? "" : " (read only)"}</h3>
              <AdminPanel
                config={config}
                revealAll={false}
                devMode={devMode}
                readOnly={!isCreator}
                onToggleFog={() => {}}
                onRestart={onUpdateConfig}
                layout="dashboard"
                onShowCards={onShowCards}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
