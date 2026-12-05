import { useState } from "preact/hooks";
import { AdminPanel } from "./AdminPanel.js";

export interface LobbySeat {
  id: string;
  name: string;
  isBot: boolean;
  ready: boolean;
}

export interface LobbyProps {
  gameId: string;
  currentSeatId: string | null;
  currentName: string;
  seats: Record<string, LobbySeat>;
  config: Record<string, any> | null;
  devMode: boolean;
  onJoin: (name: string) => Promise<void>;
  onToggleSlot: (seatId: string, isBot: boolean) => Promise<void>;
  onUpdateConfig: (newConfig: Record<string, any>) => Promise<{ ok: boolean; details?: any[]; error?: string }>;
  onStartGame: () => Promise<void>;
}

export function Lobby({
  gameId,
  currentSeatId,
  currentName,
  seats,
  config,
  devMode,
  onJoin,
  onToggleSlot,
  onUpdateConfig,
  onStartGame,
}: LobbyProps) {
  const [nameInput, setNameInput] = useState(currentName || "");
  const [isJoining, setIsJoining] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const seatList = Object.values(seats);
  const isJoined = Boolean(currentSeatId && seats[currentSeatId]);
  const humanSeats = seatList.filter((s) => !s.isBot);

  const handleNameSubmit = async (e: Event) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setIsJoining(true);
    setErrorMsg(null);
    try {
      await onJoin(nameInput.trim());
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to join lobby");
    } finally {
      setIsJoining(false);
    }
  };

  const handleStart = async () => {
    setIsStarting(true);
    setErrorMsg(null);
    try {
      await onStartGame();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to start match");
      setIsStarting(false);
    }
  };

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
            <div class="lobby-subtitle">Room: <span class="lobby-room-code">{gameId}</span></div>
          </div>
        </div>
      </div>

      {errorMsg && <div class="lobby-alert-error">{errorMsg}</div>}

      <div class="lobby-body">
        {/* Left Column: Player Call-sign & Seat Manifest */}
        <div class="lobby-col lobby-col-left">
          {/* 1. Player Identity Form */}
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
                disabled={isJoining || !nameInput.trim()}
              >
                {isJoined ? "Update Name" : "Join Fleet"}
              </button>
            </form>
          </div>

          {/* 2. Seat Manifest */}
          <div class="lobby-card">
            <div class="lobby-card-header">
              <h3 class="lobby-card-title">🛰️ Player Manifest ({humanSeats.length} Humans, {seatList.length - humanSeats.length} Bots)</h3>
            </div>
            <div class="lobby-seats-list">
              {seatList.map((seat, index) => {
                const isCurrent = seat.id === currentSeatId;
                return (
                  <div
                    key={seat.id}
                    class={`lobby-seat-item ${isCurrent ? "lobby-seat-self" : ""} ${seat.isBot ? "lobby-seat-bot" : "lobby-seat-human"}`}
                  >
                    <div class="lobby-seat-num">#{index + 1}</div>
                    <div class="lobby-seat-details">
                      <div class="lobby-seat-name">
                        {seat.name}
                        {isCurrent && <span class="lobby-badge-you">YOU</span>}
                      </div>
                      <div class="lobby-seat-type">
                        {seat.isBot ? "🤖 CPU Bot" : "👤 Human Commander"}
                      </div>
                    </div>
                    <div class="lobby-seat-actions">
                      {isJoined && !isCurrent && (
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

          {/* Start Game Action Bar */}
          <div class="lobby-card lobby-start-card">
            <div class="lobby-start-desc">
              All unassigned slots will automatically be controlled by CPU bots.
            </div>
            <button
              type="button"
              class="btn btn-primary btn-large lobby-start-btn"
              disabled={isStarting}
              onClick={handleStart}
            >
              🚀 Launch Operation (Start Game)
            </button>
          </div>
        </div>

        {/* Right Column: Mission Parameters (Admin Panel) */}
        <div class="lobby-col lobby-col-right">
          <div class="lobby-card">
            <h3 class="lobby-card-title">⚙️ Mission & Planetary Parameters</h3>
            <AdminPanel
              config={config}
              revealAll={false}
              devMode={devMode}
              onToggleFog={() => {}}
              onRestart={onUpdateConfig}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
