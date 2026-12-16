import { headerReadyState } from "../readiness.js";

interface HeaderReadyProps {
  isReady: boolean;
  isGameOver: boolean;
  /** The own player is out of the game: the spectator switch takes the button's place */
  isEliminated: boolean;
  /** Whether the room allows the spectator view (SPEC §3.7.1) */
  canSpectate: boolean;
  spectating: boolean;
  onToggleReady: () => void;
  onToggleSpectate: () => void;
}

/** A padlock whose shackle drops shut when `locked` (CSS transition on `.lock-shackle`). */
function Padlock({ locked }: { locked: boolean }) {
  return (
    <svg class={`ready-lock ${locked ? "is-locked" : ""}`} width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
      <path class="lock-shackle" d="M3.5 7 V4.5 a3.5 3.5 0 0 1 7 0 V7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      <rect x="1.5" y="7" width="11" height="8" rx="2" fill="currentColor" />
    </svg>
  );
}

/**
 * The Ready button in the top bar, next to the round (SPEC §3.9): the same place in every game mode.
 * Grey with an open lock while planning; a click locks it (shackle drops, turns green), a second
 * click unlocks it again. An eliminated player gets the spectator switch instead.
 */
export function HeaderReady({
  isReady,
  isGameOver,
  isEliminated,
  canSpectate,
  spectating,
  onToggleReady,
  onToggleSpectate,
}: HeaderReadyProps) {
  if (isEliminated && !isGameOver) {
    if (!canSpectate) return null;
    return (
      <button
        type="button"
        class={`hud-pill pill-btn pill-ready ${spectating ? "is-ready" : ""}`}
        id="btn-spectate"
        aria-pressed={spectating}
        onClick={onToggleSpectate}
        title="You are out. Watch the rest of the game with the whole board visible."
      >
        <span class="pill-icon">👁</span>
        <span class="pill-value">{spectating ? "Watching" : "Watch"}</span>
      </button>
    );
  }
  const state = headerReadyState(isReady, isGameOver);
  return (
    <button
      type="button"
      class={`hud-pill pill-btn pill-ready ${state.locked ? "is-ready" : ""}`}
      id="btn-submit-ready"
      disabled={state.disabled}
      aria-pressed={isReady}
      title={state.title}
      onClick={onToggleReady}
    >
      <Padlock locked={state.locked} />
      <span class="pill-value">{state.label}</span>
    </button>
  );
}
