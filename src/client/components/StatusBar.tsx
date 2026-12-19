import { CardsButton } from "./CardGallery.js";
import { RESOURCE_NAME } from "../../engine/cards.js";
import { useState, useEffect } from "preact/hooks";
import { HelpButton } from "./HowToPlay.js";
import { OptionsButton } from "./PlayerOptionsDialog.js";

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
  /** Whether the round timer is paused (the timer pill then shows the frozen time) */
  paused?: boolean;
  /** Who paused ("you" or a name), shown with the paused indicator */
  pausedBy?: string | null;
  /** Pauses or resumes the round timer; the button is hidden without it */
  onTogglePause?: () => void;
  /** DEV view (god mode and game history) is on */
  devView?: boolean;
  /** The toggle is offered because the game is over (not DEV_MODE): it reads 👁 REVIEW, lit while on */
  postGame?: boolean;
  /** Switches USER / DEV view; only passed on a DEV_MODE server or after the game, hidden without it */
  onToggleDevView?: () => void;
  /** Players who currently use the DEV view and see hidden data, shown to everyone (T99) */
  devViewers?: string[];
  /** Command Deck: credits left this round (bank + plays − buys); hidden when undefined (DDR-004) */
  credits?: number;
  /** Command Deck: Credits left at the round's end are lost (DDR-010 §10); changes the pill's tooltip */
  creditsExpire?: boolean;
  /** King of the Hill: "own points / points to win" (DDR-005); hidden when undefined */
  hillScore?: string;
  /** Pending capital relocation (SPEC §3.11): rounds left and a description; hidden when undefined */
  capitalRelocation?: { roundsLeft: number; text: string };
}

/** Tooltip of the Credits pill: with creditsExpire, what is not spent this round is lost. */
export function creditsTitle(creditsExpire: boolean): string {
  return creditsExpire
    ? `${RESOURCE_NAME} left this round. Spend them: unspent ${RESOURCE_NAME} are lost at the end of the round`
    : `${RESOURCE_NAME} left this round`;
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
  creditsExpire = false,
  hillScore,
  capitalRelocation,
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
  paused = false,
  pausedBy = null,
  onTogglePause,
  devView = false,
  postGame = false,
  onToggleDevView,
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

  const budgetPips = Array.from({ length: Math.max(1, totalBudget) }).map((_, i) => (
    <span
      key={i}
      class={`budget-pip ${i < remainingBudget ? "pip-active" : "pip-spent"}`}
      title={i < remainingBudget ? "Available Action Token" : "Allocated Action Token"}
    />
  ));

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
      {!compact && <span class="pill-value">{paused ? "RESUME" : "PAUSE"}</span>}
    </button>
  );

  const devButton = onToggleDevView && (
    <button
      type="button"
      class={`hud-pill pill-btn pill-dev ${devView ? "dev-active" : ""}`}
      id="btn-header-dev"
      title={
        postGame
          ? devView
            ? "Game over: everything visible plus the whole game to replay. Click: back to your own view"
            : "Game over: click to see everything without fog and replay the whole game round by round"
          : devView
            ? "DEV view: everything visible plus the game history. Click: back to the USER view"
            : "USER view: the game as designed, with fog. Click: DEV view (god mode and history)"
      }
      onClick={onToggleDevView}
    >
      <span class="pill-value">{postGame ? "👁 REVIEW" : devView ? "DEV" : "USER"}</span>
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
          </div>

          <div class={`hud-pill pill-round ${isGameOver ? "round-gameover" : ""}`} id="round-info">
            <span class="pill-value">{roundText}</span>
          </div>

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
            <div class="hud-pill pill-credits" id="credits-info" title={creditsTitle(creditsExpire)}>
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
          {capitalRelocation && (
            <div class="hud-pill pill-capital" id="capital-relocation-info" title={capitalRelocation.text}>
              <span class="pill-icon">🏛</span>
              <span class="pill-value">{capitalRelocation.roundsLeft}</span>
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
        {/* Commander Seat Identity */}
        <div
          class={`hud-pill pill-commander ${isEliminated ? "commander-eliminated" : ""}`}
          id="seat-info"
        >
          <span class={`status-dot ${isEliminated ? "dot-eliminated" : "dot-active"}`} />
          <span class="pill-label">COMMANDER:</span>
          <span class="pill-value">{seatName ? `${seatName}` : "Unassigned"}</span>
          <span class="pill-sub">({seatId || "-"})</span>
          {isEliminated && <span class="pill-eliminated-badge">💀 DEFEATED</span>}
        </div>

        {/* Round Counter */}
        <div class={`hud-pill pill-round ${isGameOver ? "round-gameover" : ""}`} id="round-info">
          <span class="pill-icon">⬡</span>
          <span class="pill-value">{roundText}</span>
        </div>

        {/* Turn Countdown Timer */}
        <div class={`hud-pill pill-timer ${timerClass}`} id="timer-info" title={pausedTitle}>
          <span class="pill-icon">{paused ? "⏸" : "⏱"}</span>
          <span class="pill-label">{paused ? "PAUSED:" : "TIME:"}</span>
          <span class="pill-value">00:{formatSecs}</span>
          {paused && pausedBy && <span class="pill-sub">by {pausedBy}</span>}
        </div>

        {/* Action Budget Gauge */}
        <div
          class={`hud-pill pill-budget ${budgetShaking ? "budget-exhausted-shake" : ""}`}
          id="budget-info"
        >
          <span class="pill-icon">⚡</span>
          <span class="pill-label">BUDGET:</span>
          <span class="pill-value">
            {remainingBudget} / {totalBudget}
          </span>
          <div class="budget-pips-container">{budgetPips}</div>
          {autoGenerateHint && (
            <span class="pill-sub budget-auto-hint" id="budget-auto-hint" title={autoGenerateHint}>
              {autoGenerateHint}
            </span>
          )}
        </div>
        {credits !== undefined && (
          <div class="hud-pill pill-credits" id="credits-info" title={creditsTitle(creditsExpire)}>
            <span class="pill-icon">◈</span>
              <span class="pill-label">{RESOURCE_NAME.toUpperCase()}:</span>
            <span class="pill-value">{credits}</span>
          </div>
        )}
        {capitalRelocation && (
          <div class="hud-pill pill-capital" id="capital-relocation-info" title={capitalRelocation.text}>
            <span class="pill-icon">🏛</span>
            <span class="pill-label">CAPITAL MOVE:</span>
            <span class="pill-value">
              {capitalRelocation.roundsLeft} {capitalRelocation.roundsLeft === 1 ? "round" : "rounds"}
            </span>
          </div>
        )}
        {hillScore !== undefined && (
          <div class="hud-pill pill-hill" id="hill-info" title="Your King of the Hill points / points to win">
            <span class="pill-icon">♛</span>
            <span class="pill-value">{hillScore}</span>
          </div>
        )}

        {/* Replay Last Round Pill */}
        {canReplay && onReplayLastRound && (
          <button
            type="button"
            class={`hud-pill pill-btn pill-replay ${isReplaying ? "replay-active" : ""}`}
            id="btn-header-replay"
            title={`Replay round ${lastReplayRound ?? ""} movements, battles and outcomes on the map`}
            onClick={onReplayLastRound}
          >
            <span class="pill-icon">↺</span>
            <span class="pill-label">REPLAY:</span>
            <span class="pill-value">{lastReplayRound ? `Round ${lastReplayRound}` : "Last Round"}</span>
          </button>
        )}

        {/* Pause / Resume the round timer for everyone */}
        {pauseButton}

        {/* USER / DEV view toggle (DEV_MODE servers, and every seat after the game) */}
        {devButton}
        {devViewersPill}

        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          {onShowCards && <CardsButton class="btn-sm help-btn-header" onClick={onShowCards} />}
          {onShowOptions && <OptionsButton class="btn-sm help-btn-header" onClick={onShowOptions} />}
          {onShowHelp && <HelpButton class="btn-sm help-btn-header" onClick={onShowHelp} />}

          {/* Creator / Host Cancel & Return All to Lobby Button */}
          {isCreator && onResetMatch && (
            <button
              type="button"
              class="btn btn-warning btn-sm"
              style={{ fontSize: "11px", padding: "4px 8px" }}
              title="Cancel current match and return all players to lobby"
              onClick={onResetMatch}
            >
              🔄 End & Return to Lobby
            </button>
          )}

          {/* Quit / Return to Lobby Button */}
          {onQuit && (
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              style={{ fontSize: "11px", padding: "4px 8px" }}
              title="Resign from this match and return to the game lobby"
              onClick={onQuit}
            >
              🚪 Quit Game
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
