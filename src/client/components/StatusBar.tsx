import { RESOURCE_NAME } from "../../engine/cards.js";
import { useState, useEffect } from "preact/hooks";
import { readyButtonState, readyRosterSummary, type ReadyRosterEntry } from "../readyState.js";
import { topBarMenuItems, type TopBarMenuItemId } from "../topBarMenu.js";

interface StatusBarProps {
  seatName: string;
  seatId: string;
  round: number;
  /** Command Deck phase of the round (DDR-013 §1): shown next to the round, names the Ready button */
  phase?: "command" | "market";
  isGameOver: boolean;
  winnerId: string | null;
  timeRemainingMs: number;
  remainingBudget: number;
  /** "Unused actions auto-generate…" while autoGenerate is on and actions are left (DDR-003 §9) */
  autoGenerateHint?: string | null;
  totalBudget: number;
  isCreator?: boolean;
  /** Phones and tablets: logo only, short pills and a short Ready label */
  compact?: boolean;
  /** The Ready toggle (SPEC §6); hidden while spectating or after the game */
  isReady?: boolean;
  /** Ready is on its way to the server with the orders (ADR-002 §5) */
  readyPending?: boolean;
  /** Order changes are on their way to the server */
  syncing?: boolean;
  spectator?: boolean;
  /** Who the round waits for, as a count next to the Ready button and a line in the menu */
  roster?: ReadyRosterEntry[];
  onToggleReady?: () => void;
  /** Opens the surrender confirmation; absent once the player is out or the game is over */
  onSurrender?: () => void;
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
  /** The toggle is offered because the game is over (not DEV_MODE): the menu reads "Review the game" */
  postGame?: boolean;
  /** Watching without a seat (SPEC §3.5 "Watching"): the menu's way out reads "Stop watching" */
  watching?: boolean;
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
  phase,
  isCreator = false,
  compact = false,
  isReady = false,
  readyPending = false,
  syncing = false,
  spectator = false,
  roster = [],
  onToggleReady,
  onSurrender,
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
  watching = false,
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
  // Escape closes the menu
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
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
      ? `R${round}${phase === "market" ? " ◈" : ""}`
      : `ROUND ${round}${phase ? ` · ${phase === "market" ? "MARKET" : "COMMAND"}` : ""}`;

  const pausedTitle = paused ? `Game paused${pausedBy ? ` by ${pausedBy}` : ""}: the round timer is stopped` : undefined;

  const ready = readyButtonState({ isReady, isGameOver, spectator, readyPending, syncing, phase });
  const rosterSummary = isGameOver ? null : readyRosterSummary(roster);
  // Out of the game or game over: no Ready button, the round pill and the menu say why
  const showReady = !!onToggleReady && ready.tone !== "inactive";

  const menuItems = topBarMenuItems({
    replayRound: canReplay && onReplayLastRound ? lastReplayRound : null,
    viewToggle: !!onToggleDevView,
    devView,
    postGame,
    spectating: spectator,
    watching,
    cards: !!onShowCards,
    options: !!onShowOptions,
    help: !!onShowHelp,
    surrender: !!onSurrender,
    endMatch: isCreator && !!onResetMatch,
    quit: !!onQuit,
  });
  const menuActions: Record<TopBarMenuItemId, (() => void) | undefined> = {
    replay: onReplayLastRound,
    view: onToggleDevView,
    cards: onShowCards,
    options: onShowOptions,
    help: onShowHelp,
    surrender: onSurrender,
    "end-match": onResetMatch,
    quit: onQuit,
  };
  const closeMenu = () => setMenuOpen(false);
  // The menu hides the replay and view toggles: their button lights up while they are on
  const menuLit = isReplaying || devView;

  const logo = (
    <svg class="brand-logo" width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="4" fill="#38bdf8" />
      <ellipse cx="12" cy="12" rx="10" ry="3.5" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.8" transform="rotate(-28 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="3.5" stroke="#818cf8" stroke-width="1.2" stroke-opacity="0.5" transform="rotate(28 12 12)" />
    </svg>
  );

  return (
    <header class={`tactical-header ${compact ? "header-compact" : ""}`}>
      <div class="brand-section">
        {logo}
        {!compact && (
          <div class="brand-titles">
            <span class="brand-main">SPACE GAME</span>
            <span class="brand-tag">TACTICAL COMMAND</span>
          </div>
        )}
      </div>

      <div class="status-bar">
        {/* Commander Seat Identity */}
        <div
          class={`hud-pill pill-commander ${isEliminated ? "commander-eliminated" : ""}`}
          id="seat-info"
          title={`${seatName} (${seatId || "-"})${isEliminated ? " - ELIMINATED" : ""}`}
        >
          <span class={`status-dot ${isEliminated ? "dot-eliminated" : "dot-active"}`} />
          {!compact && <span class="pill-label">COMMANDER:</span>}
          <span class="pill-value pill-ellipsis">{seatName || "Unassigned"}</span>
          {isEliminated && <span class="pill-eliminated-badge">💀{compact ? "" : " DEFEATED"}</span>}
        </div>

        {/* Round Counter */}
        <div
          class={`hud-pill pill-round ${isGameOver ? "round-gameover" : ""}${phase === "market" && !isGameOver ? " pill-round-market" : ""}`}
          id="round-info"
          title={phase === "market" ? "Market phase: buy cards; the round resolves when everyone is done" : phase === "command" ? "Command phase: map orders and card plays; the market phase follows" : undefined}
        >
          {!compact && <span class="pill-icon">⬡</span>}
          <span class="pill-value">{roundText}</span>
        </div>

        {/* Turn Countdown Timer */}
        <div class={`hud-pill pill-timer ${timerClass}`} id="timer-info" title={pausedTitle}>
          {(paused || !compact) && <span class="pill-icon">{paused ? "⏸" : "⏱"}</span>}
          <span class="pill-value">00:{formatSecs}</span>
          {paused && pausedBy && !compact && <span class="pill-sub">by {pausedBy}</span>}
        </div>

        {/* Action budget left: x/n */}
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
          <div class="hud-pill pill-credits" id="credits-info" title={creditsTitle(creditsExpire)}>
            <span class="pill-icon">◈</span>
            {!compact && <span class="pill-label">{RESOURCE_NAME.toUpperCase()}:</span>}
            <span class="pill-value">{credits}</span>
          </div>
        )}
        {capitalRelocation && (
          <div class="hud-pill pill-capital" id="capital-relocation-info" title={capitalRelocation.text}>
            <span class="pill-icon">🏛</span>
            <span class="pill-value">
              {compact
                ? capitalRelocation.roundsLeft
                : `${capitalRelocation.roundsLeft} ${capitalRelocation.roundsLeft === 1 ? "round" : "rounds"}`}
            </span>
          </div>
        )}
        {hillScore !== undefined && (
          <div class="hud-pill pill-hill" id="hill-info" title="Your King of the Hill points / points to win">
            <span class="pill-icon">♛</span>
            <span class="pill-value">{hillScore}</span>
          </div>
        )}

        {/* Anti-cheat transparency (T99): everyone sees who has the DEV view on */}
        {devViewers.length > 0 && (
          <div
            class="hud-pill pill-dev-viewers"
            id="dev-viewers-info"
            role="status"
            title={`DEV view on (sees all hidden information): ${devViewers.join(", ")}`}
          >
            <span class="pill-icon">👁</span>
            <span class="pill-value pill-ellipsis">{compact ? devViewers.length : `DEV: ${devViewers.join(", ")}`}</span>
          </div>
        )}
      </div>

      <div class="header-actions">
        {rosterSummary && (
          <div class="hud-pill pill-ready-count" id="ready-roster" aria-live="polite" title={`Ready: ${rosterSummary.names}`}>
            <span class="pill-icon">✓</span>
            <span class="pill-value">{rosterSummary.count}</span>
          </div>
        )}

        {showReady && (
          <button
            type="button"
            id="btn-submit-ready"
            class={`btn ready-toggle ready-${ready.tone}`}
            disabled={ready.disabled}
            title={`${ready.status}. ${ready.hint}`}
            onClick={onToggleReady}
          >
            {compact ? ready.shortLabel : ready.label}
          </button>
        )}

        {/* Pause / Resume the round timer for everyone */}
        {onTogglePause && (
          <button
            type="button"
            class={`hud-pill pill-btn pill-pause ${paused ? "pause-active" : ""}`}
            id="btn-header-pause"
            title={paused ? "Resume the round timer for everyone" : "Pause the round timer for everyone"}
            aria-label={paused ? "Resume" : "Pause"}
            onClick={onTogglePause}
          >
            <span class="pill-icon">{paused ? "▶" : "⏸"}</span>
            {!compact && <span class="pill-value">{paused ? "RESUME" : "PAUSE"}</span>}
          </button>
        )}

        <div class="header-menu-wrapper">
          <button
            type="button"
            class={`btn btn-secondary header-menu-btn ${menuLit ? "header-menu-lit" : ""}`}
            id="btn-header-menu"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-label="Menu"
            title="Menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            ☰
          </button>
          {menuOpen && (
            <>
              <div class="header-menu-backdrop" onClick={closeMenu} />
              <div class="header-menu" role="menu">
                {/* Portrait phones hide the commander pill: the name is here instead */}
                <div class="header-menu-commander">
                  <span class={`status-dot ${isEliminated ? "dot-eliminated" : "dot-active"}`} /> {seatName || "Unassigned"}
                  {isEliminated && " 💀"}
                </div>
                {rosterSummary && (
                  <div class="header-menu-roster" id="ready-roster-names">
                    <strong>Ready {rosterSummary.count}</strong> {rosterSummary.names}
                  </div>
                )}
                {menuItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    class={`btn header-menu-item header-menu-${item.tone} ${item.active ? "is-active" : ""}`}
                    id={`btn-menu-${item.id}`}
                    role="menuitem"
                    title={item.title}
                    onClick={() => {
                      closeMenu();
                      menuActions[item.id]?.();
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
