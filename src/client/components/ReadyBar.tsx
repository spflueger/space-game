import { readyButtonState, type ReadyRosterEntry } from "../readyState.js";

interface ReadyBarProps {
  isReady: boolean;
  isGameOver: boolean;
  spectator: boolean;
  roster: ReadyRosterEntry[];
  /** False on phones, where the dock under the map carries the Ready toggle */
  showToggle?: boolean;
  onToggleReady: () => void;
  /** Absent once the player is out or the game is over */
  onSurrender?: () => void;
}

/**
 * The fixed footer of the sidebar (SPEC §6): the Ready toggle always sits in the same place,
 * whatever the length of the order list above it, with who else is ready and the Surrender button.
 */
export function ReadyBar({ isReady, isGameOver, spectator, roster, showToggle = true, onToggleReady, onSurrender }: ReadyBarProps) {
  const state = readyButtonState({ isReady, isGameOver, spectator });
  const readyCount = roster.filter((r) => r.ready).length;
  return (
    <div class="ready-bar" id="ready-bar">
      {roster.length > 0 && !isGameOver && (
        <div class="ready-roster" aria-live="polite">
          <span class="ready-roster-count">
            Ready {readyCount}/{roster.length}
          </span>
          {roster.map((r) => (
            <span key={r.id} class={`ready-chip ${r.ready ? "ready-chip-on" : ""}`} title={r.ready ? `${r.name} is ready` : `${r.name} is still planning`}>
              {r.ready ? "✓" : "…"} {r.isMe ? "You" : r.name}
            </span>
          ))}
        </div>
      )}
      <div class="ready-bar-buttons">
        {showToggle && (
        <button
          type="button"
          id="btn-submit-ready"
          class={`btn ready-toggle ready-${state.tone}`}
          disabled={state.disabled}
          title={state.hint}
          onClick={onToggleReady}
        >
          {state.label}
        </button>
        )}
        {onSurrender && (
          <button type="button" class="btn btn-secondary surrender-btn" id="btn-surrender" onClick={onSurrender} title="Give up this game">
            🏳 Surrender
          </button>
        )}
      </div>
      {showToggle && (
        <div class={`ready-hint ready-hint-${state.tone}`} id="orders-auto-saved-hint">
          <strong class="ready-status">{state.status}.</strong> {state.hint}
        </div>
      )}
    </div>
  );
}
