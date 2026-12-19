interface SheetDockProps {
  orderCount: number;
  /** Log events that arrived while the sheet was closed. */
  newEvents: number;
  open: boolean;
  onToggleOpen: () => void;
}

/**
 * Slim always-visible dock of the portrait (bottom sheet) layout: a handle that opens the sheet
 * with a summary (orders, new-log badge). Ready and the action budget sit in the top bar. Hidden
 * by CSS on the other layouts.
 */
export function SheetDock({ orderCount, newEvents, open, onToggleOpen }: SheetDockProps) {
  return (
    <div class="sheet-dock">
      <button
        type="button"
        class="dock-summary"
        id="btn-sheet-toggle"
        aria-expanded={open}
        aria-controls="sheet-body"
        title={open ? "Collapse the command panel" : "Open cards, orders and battle log"}
        onClick={onToggleOpen}
      >
        <span class="dock-handle" aria-hidden="true" />
        <span class="dock-stats">
          <span class="dock-chevron" aria-hidden="true">{open ? "▾" : "▴"}</span>
          <span class="dock-stat" title="Queued orders">
            Orders <strong id="dock-order-count">{orderCount}</strong>
          </span>
          {newEvents > 0 && (
            <span class="dock-badge" id="dock-log-badge" title="New battle log entries">
              {newEvents > 99 ? "99+" : newEvents}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
