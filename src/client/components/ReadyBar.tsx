import { readyButtonState } from "../readiness.js";

interface ReadyBarProps {
  isReady: boolean;
  isGameOver: boolean;
  /** The own player is out of the game */
  isEliminated: boolean;
  /** Whether the room allows the spectator view (SPEC §3.7.1) */
  canSpectate: boolean;
  spectating: boolean;
  onToggleReady: () => void;
  onToggleSpectate: () => void;
}

/**
 * The Ready button at the top of the sidebar (SPEC §3.9), so it never scrolls away behind the
 * cards and orders. An eliminated player gets the spectator switch in its place.
 */
export function ReadyBar({
  isReady,
  isGameOver,
  isEliminated,
  canSpectate,
  spectating,
  onToggleReady,
  onToggleSpectate,
}: ReadyBarProps) {
  if (isEliminated && !isGameOver) {
    return (
      <div class="ready-bar">
        {canSpectate ? (
          <button
            type="button"
            class={`btn ${spectating ? "btn-spectate-on" : "btn-spectate-off"}`}
            id="btn-spectate"
            aria-pressed={spectating}
            onClick={onToggleSpectate}
            title="You are out. Watch the rest of the game with the whole board visible."
          >
            {spectating ? "👁 Spectating · click to stop" : "👁 Watch the game (spectator view)"}
          </button>
        ) : (
          <div class="ready-bar-note">💀 You are out. This room has the spectator view off.</div>
        )}
      </div>
    );
  }
  const state = readyButtonState(isReady, isGameOver);
  return (
    <div class="ready-bar">
      <button
        type="button"
        class={state.className}
        id="btn-submit-ready"
        disabled={state.disabled}
        aria-pressed={isReady}
        onClick={onToggleReady}
      >
        {state.text}
      </button>
    </div>
  );
}
