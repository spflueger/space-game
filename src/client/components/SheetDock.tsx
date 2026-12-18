import { readyButtonState } from "../readyState.js";

interface SheetDockProps {
  orderCount: number;
  remainingBudget: number;
  totalBudget: number;
  /** Log events that arrived while the sheet was closed. */
  newEvents: number;
  open: boolean;
  isReady: boolean;
  isGameOver: boolean;
  /** Out of the game: the Ready toggle is off (SPEC §3.5) */
  spectator?: boolean;
  onToggleOpen: () => void;
  onToggleReady: () => void;
}

/**
 * Slim always-visible dock of the portrait (bottom sheet) layout: a handle that opens the sheet,
 * a summary (orders, budget, new-log badge) and the Ready / Undo button. Hidden by CSS on the
 * other layouts, where the sidebar shows everything itself.
 */
export function SheetDock({
  orderCount,
  remainingBudget,
  totalBudget,
  newEvents,
  open,
  isReady,
  isGameOver,
  spectator = false,
  onToggleOpen,
  onToggleReady,
}: SheetDockProps) {
  // Same words and colours as the sidebar's Ready toggle: the label is the action of a press
  const ready = readyButtonState({ isReady, isGameOver, spectator });

  return (
    <div class="sheet-dock">
      <button
        type="button"
        class="dock-summary"
        id="btn-sheet-toggle"
        aria-expanded={open}
        aria-controls="sheet-body"
        title={open ? "Collapse the command panel" : "Open orders, planet and battle log"}
        onClick={onToggleOpen}
      >
        <span class="dock-handle" aria-hidden="true" />
        <span class="dock-stats">
          <span class="dock-chevron" aria-hidden="true">{open ? "▾" : "▴"}</span>
          <span class="dock-stat" title="Queued orders">
            Orders <strong id="dock-order-count">{orderCount}</strong>
          </span>
          <span class="dock-stat" title="Action budget left">
            ⚡ <strong>{remainingBudget}/{totalBudget}</strong>
          </span>
          {newEvents > 0 && (
            <span class="dock-badge" id="dock-log-badge" title="New battle log entries">
              {newEvents > 99 ? "99+" : newEvents}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        class={`btn dock-ready ready-toggle ready-${ready.tone}`}
        id="btn-dock-ready"
        disabled={ready.disabled}
        title={`${ready.status}. ${ready.hint}`}
        onClick={onToggleReady}
      >
        <span class="dock-ready-status">{ready.status}</span>
        <span class="dock-ready-label">{ready.label}</span>
      </button>
    </div>
  );
}
