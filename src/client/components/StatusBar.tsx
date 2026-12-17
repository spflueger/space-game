import { CardsButton } from "./CardGallery.js";
import { RESOURCE_NAME } from "../../engine/cards.js";
import { useState, useEffect } from "preact/hooks";
import { HelpButton } from "./HowToPlay.js";
import { OptionsButton } from "./PlayerOptionsDialog.js";
import { HeaderReady } from "./HeaderReady.js";

interface StatusBarProps {
  seatName: string;
  seatId: string;
  round: number;
  isGameOver: boolean;
  winnerId: string | null;
  timeRemainingMs: number;
  remainingBudget: number;
  /** "Unused actions auto-generate…" while autoGenerate is on and actions are left (DDR-003 §9) */
  autoGenerateHint?: string | null;
  totalBudget: number;
  isCreator?: boolean;
  /** Phone layouts: logo only, short pills, Quit and End & Return in a `⋮` menu. */
  compact?: boolean;
  onQuit?: () => void;
  onResetMatch?: () => void;
  /** Opens the how-to-play dialog (the `?` button). */
  onShowHelp?: () => void;
  /** Opens the personal options (the ⚙ button, T93); hidden without it */
  onShowOptions?: () => void;
  /** Opens the card gallery (Command Deck games only) */
  onShowCards?: () => void;
  /** Replays the combat, movements, and outcomes of the last round */
  onReplayLastRound?: () => void;
  canReplay?: boolean;
  isReplaying?: boolean;
  lastReplayRound?: number | null;
  /** Counter or trigger flag to play an alert pulse/shake animation on the budget indicator */
  budgetAlertTrigger?: number;
  /** Whether this commander has been defeated / eliminated */
  isEliminated?: boolean;
  /** The eliminated commander watches the whole board (SPEC §3.7.1) */
  spectating?: boolean;
  /** Whether the round timer is paused (the timer pill then shows the frozen time) */
  paused?: boolean;
  /** Who paused ("you" or a name), shown with the paused indicator */
  pausedBy?: string | null;
  /** Pauses or resumes the round timer; the button is hidden without it */
  onTogglePause?: () => void;
  /** DEV view (god mode and game history) is on */
  devView?: boolean;
  /** Switches USER / DEV view; only passed on a DEV_MODE server, the toggle is hidden without it */
  onToggleDevView?: () => void;
  /** Players who currently use the DEV view and see hidden data, shown to everyone (T99) */
  devViewers?: string[];
  /** Command Deck: credits left this round (bank + plays − buys); hidden when undefined (DDR-004) */
  credits?: number;
  /** King of the Hill: "own points / points to win" (DDR-005); hidden when undefined */
  hillScore?: string;
  /** The Ready button next to the round (SPEC §3.9); hidden without it */
  ready?: Parameters<typeof HeaderReady>[0];
}

export function StatusBar({
  seatName,
  seatId,
  round,
  isGameOver,
  winnerId,
  timeRemainingMs,
  remainingBudget,
  totalBudget,
  autoGenerateHint = null,
  credits,
  hillScore,
  isCreator = false,
  compact = false,
  onQuit,
  onResetMatch,
  onShowHelp,
  onShowOptions,
  onShowCards,
  devViewers = [],
  onReplayLastRound,
  canReplay = false,
  isReplaying = false,
  lastReplayRound = null,
  budgetAlertTrigger = 0,
  isEliminated = false,
  spectating = false,
  paused = false,
  pausedBy = null,
  onTogglePause,
  devView = false,
  onToggleDevView,
  ready,
}: StatusBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [budgetShaking, setBudgetShaking] = useState(false);

  useEffect(() => {
    if (budgetAlertTrigger > 0) {
      setBudgetShaking(true);
      const timer = setTimeout(() => setBudgetShaking(false), 600);
      return () => clearTimeout(timer);
    }
  }, [budgetAlertTrigger]);
  // The menu only exists in compact mode, so do not leave it open for the next time.
  useEffect(() => {
    if (!compact) setMenuOpen(false);
  }, [compact]);
  const seconds = Math.max(0, Math.ceil(timeRemainingMs / 1000));
  const formatSecs = seconds < 10 ? `0${seconds}` : `${seconds}`;

  let timerClass = "timer-normal";
  if (paused) {
    timerClass = "timer-paused";
  } else if (!isGameOver) {
    if (seconds <= 5) {
      timerClass = "timer-urgent";
    } else if (seconds <= 15) {
      timerClass = "timer-warning";
    }
  }

  const roundText = isGameOver
    ? compact
      ? winnerId
        ? `🏆 ${winnerId}`
        : "DRAW"
      : `VICTORY: ${winnerId ? `Player ${winnerId}` : "DRAW"}`
    : compact
      ? `R${round}`
      : `ROUND ${round}`;

  const readyButton = ready && <HeaderReady {...ready} />;

  const pausedTitle = paused ? `Game paused${pausedBy ? ` by ${pausedBy}` : ""}: the round timer is stopped` : undefined;
  const pauseButton = onTogglePause && (
    <button
      type="button"
      class={`hud-pill pill-btn pill-pause ${paused ? "pause-active" : ""}`}
      id="btn-header-pause"
      title={paused ? "Resume the round timer for everyone" : "Pause the round timer for everyone"}
      onClick={onTogglePause}
    >
      <span class="pill-icon">{paused ? "▶" : "⏸"}</span>
      {!compact && <span class="pill-value pill-text">{paused ? "RESUME" : "PAUSE"}</span>}
    </button>
  );

  const devButton = onToggleDevView && (
    <button
      type="button"
      class={`hud-pill pill-btn pill-dev ${devView ? "dev-active" : ""}`}
      id="btn-header-dev"
      title={
        devView
          ? "DEV view: everything visible plus the game history. Click: back to the USER view"
          : "USER view: the game as designed, with fog. Click: DEV view (god mode and history)"
      }
      onClick={onToggleDevView}
    >
      <span class="pill-value">{devView ? "DEV" : "USER"}</span>
    </button>
  );

  // Anti-cheat transparency (T99): everyone sees who has the DEV view on
  const devViewersPill = devViewers.length > 0 && (
    <div
      class="hud-pill pill-dev-viewers"
      id="dev-viewers-info"
      role="status"
      title={`DEV view on (sees all hidden information): ${devViewers.join(", ")}`}
    >
      <span class="pill-icon">👁</span>
      <span class="pill-value pill-ellipsis">DEV: {devViewers.join(", ")}</span>
    </div>
  );

  const showResetMatch = isCreator && !!onResetMatch;
  const closeMenu = () => setMenuOpen(false);

  const logo = (
    <svg class="brand-logo" width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="4" fill="#38bdf8" />
      <ellipse cx="12" cy="12" rx="10" ry="3.5" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.8" transform="rotate(-28 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="3.5" stroke="#818cf8" stroke-width="1.2" stroke-opacity="0.5" transform="rotate(28 12 12)" />
    </svg>
  );

  if (compact) {
    return (
      <header class="tactical-header header-compact">
        <div class="brand-section">{logo}</div>

        <div class="status-bar">
          <div
            class={`hud-pill pill-commander ${isEliminated ? "commander-eliminated" : ""}`}
            id="seat-info"
            title={`${seatName} (${seatId || "-"}) ${isEliminated ? "- ELIMINATED" : ""}`}
          >
            <span class={`status-dot ${isEliminated ? "dot-eliminated" : "dot-active"}`} />
            <span class="pill-value pill-ellipsis">{seatName || "Unassigned"}</span>
            {isEliminated && <span class="pill-eliminated-badge">💀 DEFEATED</span>}
            {spectating && <span class="pill-spectating-badge" title="Spectator view: you see the whole board">👁 SPECTATING</span>}
          </div>

          <div class={`hud-pill pill-round ${isGameOver ? "round-gameover" : ""}`} id="round-info">
            <span class="pill-value">{roundText}</span>
          </div>
          {readyButton}

          <div class={`hud-pill pill-timer ${timerClass}`} id="timer-info" title={pausedTitle}>
            {paused && <span class="pill-icon">⏸</span>}
            <span class="pill-value">00:{formatSecs}</span>
          </div>

          <div
            class={`hud-pill pill-budget ${budgetShaking ? "budget-exhausted-shake" : ""}`}
            id="budget-info"
            title={autoGenerateHint ? `Action budget left. ${autoGenerateHint}` : "Action budget left"}
          >
            <span class="pill-icon">⚡</span>
            <span class="pill-value">
              {remainingBudget}/{totalBudget}
            </span>
            {autoGenerateHint && <span class="pill-sub budget-auto-hint">➕auto</span>}
          </div>
          {credits !== undefined && (
            <div class="hud-pill pill-credits" id="credits-info" title={`${RESOURCE_NAME} left this round`}>
              <span class="pill-icon">◈</span>
              <span class="pill-value">{credits}</span>
            </div>
          )}
          {hillScore !== undefined && (
            <div class="hud-pill pill-hill" id="hill-info" title="Your King of the Hill points / points to win">
              <span class="pill-icon">♛</span>
              <span class="pill-value">{hillScore}</span>
            </div>
          )}

          {canReplay && onReplayLastRound && (
            <button
              type="button"
              class={`hud-pill pill-btn pill-replay ${isReplaying ? "replay-active" : ""}`}
              id="btn-header-replay"
              title={`Replay round ${lastReplayRound ?? ""} outcomes on the map`}
              onClick={onReplayLastRound}
            >
              <span class="pill-icon">↺</span>
              <span class="pill-value">R{lastReplayRound}</span>
            </button>
          )}

          {pauseButton}
          {devButton}
          {devViewersPill}
        </div>

        {onShowCards && <CardsButton class="help-btn-header" onClick={onShowCards} />}
        {onShowOptions && <OptionsButton class="help-btn-header" onClick={onShowOptions} />}
        {onShowHelp && <HelpButton class="help-btn-header" onClick={onShowHelp} />}

        {(showResetMatch || onQuit) && (
          <div class="header-menu-wrapper">
            <button
              type="button"
              class="btn btn-secondary header-menu-btn"
              id="btn-header-menu"
              aria-haspopup="true"
              aria-expanded={menuOpen}
              title="Menu"
              onClick={() => setMenuOpen((o) => !o)}
            >
              ⋮
            </button>
            {menuOpen && (
              <>
                <div class="header-menu-backdrop" onClick={closeMenu} />
                <div class="header-menu" role="menu">
                  {showResetMatch && (
                    <button
                      type="button"
                      class="btn btn-warning header-menu-item"
                      role="menuitem"
                      onClick={() => {
                        closeMenu();
                        onResetMatch?.();
                      }}
                    >
                      🔄 End & Return to Lobby
                    </button>
                  )}
                  {onQuit && (
                    <button
                      type="button"
                      class="btn btn-secondary header-menu-item"
                      role="menuitem"
                      onClick={() => {
                        closeMenu();
                        onQuit();
                      }}
                    >
                      🚪 Quit Game
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </header>
    );
  }

  // Wide header (owner feedback 2026-12-16): one row of equally sized pills, icon + value with the
  // meaning in the tooltip; the Ready button sits next to the round in every game mode.
  return (
    <header class="tactical-header">
      <div class="brand-section">
        {logo}
        <div class="brand-titles">
          <span class="brand-main">SPACE GAME</span>
          <span class="brand-tag">TACTICAL COMMAND</span>
        </div>
      </div>

      <div class="status-bar">
        <div
          class={`hud-pill pill-commander ${isEliminated ? "commander-eliminated" : ""}`}
          id="seat-info"
          title={`Commander ${seatName || "unassigned"} (${seatId || "-"})`}
        >
          <span class={`status-dot ${isEliminated ? "dot-eliminated" : "dot-active"}`} />
          <span class="pill-value pill-ellipsis">{seatName || "Unassigned"}</span>
          {isEliminated && <span class="pill-eliminated-badge">💀 DEFEATED</span>}
          {spectating && <span class="pill-spectating-badge" title="Spectator view: you see the whole board">👁 SPECTATING</span>}
        </div>

        <div class={`hud-pill pill-round ${isGameOver ? "round-gameover" : ""}`} id="round-info" title={isGameOver ? roundText : `Round ${round}`}>
          <span class="pill-icon">⬡</span>
          {isGameOver ? (
            <span class="pill-value pill-ellipsis">{roundText}</span>
          ) : (
            // Narrow screens (from about 900 px) show "R3" (owner feedback 2026-12-17)
            <span class="pill-value">
              <span class="pill-text">ROUND </span>
              <span class="pill-short">R</span>
              {round}
            </span>
          )}
        </div>

        {readyButton}

        <div class={`hud-pill pill-timer ${timerClass}`} id="timer-info" title={pausedTitle ?? "Time left in this round"}>
          <span class="pill-icon">{paused ? "⏸" : "⏱"}</span>
          <span class="pill-value">00:{formatSecs}</span>
          {paused && pausedBy && <span class="pill-sub">by {pausedBy}</span>}
        </div>

        <div
          class={`hud-pill pill-budget ${budgetShaking ? "budget-exhausted-shake" : ""}`}
          id="budget-info"
          title={autoGenerateHint ? `Actions left this round. ${autoGenerateHint}` : "Actions left this round"}
        >
          <span class="pill-icon">⚡</span>
          <span class="pill-value">
            {remainingBudget}/{totalBudget}
          </span>
          {autoGenerateHint && (
            <span class="pill-sub budget-auto-hint" id="budget-auto-hint">
              ➕auto
            </span>
          )}
        </div>
        {credits !== undefined && (
          <div class="hud-pill pill-credits" id="credits-info" title={`${RESOURCE_NAME} left this round`}>
            <span class="pill-icon">◈</span>
            <span class="pill-value">{credits}</span>
          </div>
        )}
        {hillScore !== undefined && (
          <div class="hud-pill pill-hill" id="hill-info" title="Your King of the Hill points / points to win">
            <span class="pill-icon">♛</span>
            <span class="pill-value">{hillScore}</span>
          </div>
        )}

        {canReplay && onReplayLastRound && (
          <button
            type="button"
            class={`hud-pill pill-btn pill-replay ${isReplaying ? "replay-active" : ""}`}
            id="btn-header-replay"
            title={`Replay round ${lastReplayRound ?? ""}: movements, battles and outcomes on the map`}
            onClick={onReplayLastRound}
          >
            <span class="pill-icon">↺</span>
            <span class="pill-value">{lastReplayRound ? `R${lastReplayRound}` : "Replay"}</span>
          </button>
        )}

        {pauseButton}
        {devButton}
        {devViewersPill}

        <div class="status-actions">
          {onShowCards && <CardsButton class="hud-icon-btn" onClick={onShowCards} />}
          {onShowOptions && <OptionsButton class="hud-icon-btn" onClick={onShowOptions} />}
          {onShowHelp && <HelpButton class="hud-icon-btn" onClick={onShowHelp} />}

          {isCreator && onResetMatch && (
            <button
              type="button"
              class="hud-pill pill-btn pill-warn"
              title="Cancel the current match and return all players to the lobby"
              aria-label="End match"
              onClick={onResetMatch}
            >
              <span class="pill-icon">⏹</span>
              <span class="pill-value pill-text">End match</span>
            </button>
          )}

          {onQuit && (
            <button
              type="button"
              class="hud-pill pill-btn"
              title="Resign from this match and return to the game lobby"
              aria-label="Quit"
              onClick={onQuit}
            >
              <span class="pill-icon">🚪</span>
              <span class="pill-value pill-text">Quit</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
