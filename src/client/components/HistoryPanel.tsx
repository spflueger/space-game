import type { MoveListRow, HistoryStep } from "../devHistory.js";

interface HistoryPanelProps {
  rows: MoveListRow[];
  /** Index into `rows` of the round shown on the map, or null for the live game */
  selected: number | null;
  liveRound: number;
  loading: boolean;
  error: string | null;
  onSelect: (index: number | null) => void;
  onStep: (step: HistoryStep) => void;
  /** Plays the replay animation of the selected round */
  onPlayRound: () => void;
  onDownload: () => void;
}

/**
 * DEV view only (SPEC §3.7): the game's rounds as a move list. Selecting a round shows the board
 * at that round's start with every player's orders and plays its replay; ⏭ goes back to the live game.
 */
export function HistoryPanel({
  rows,
  selected,
  liveRound,
  loading,
  error,
  onSelect,
  onStep,
  onPlayRound,
  onDownload,
}: HistoryPanelProps) {
  const hasRounds = rows.length > 0;
  return (
    <div class="panel history-panel" id="history-panel">
      <h3 class="history-title">
        🛠 Game History <span class="history-mode">DEV</span>
      </h3>
      <div class="history-controls">
        <button type="button" class="btn btn-secondary btn-sm" title="First round" disabled={!hasRounds} onClick={() => onStep("first")}>
          ⏮
        </button>
        <button type="button" class="btn btn-secondary btn-sm" title="Previous round" disabled={!hasRounds || selected === 0} onClick={() => onStep("prev")}>
          ◀
        </button>
        <button type="button" class="btn btn-secondary btn-sm" title="Next round" disabled={selected === null} onClick={() => onStep("next")}>
          ▶
        </button>
        <button type="button" class="btn btn-secondary btn-sm" title="Back to the live game" disabled={selected === null} onClick={() => onStep("live")}>
          ⏭
        </button>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          title="Play the selected round's replay on the map again"
          disabled={selected === null}
          onClick={onPlayRound}
        >
          ↻ Play round
        </button>
        <button type="button" class="btn btn-secondary btn-sm" title="Download the game record (JSON)" onClick={onDownload}>
          ⬇
        </button>
      </div>
      {error && <div class="history-error">{error}</div>}
      <ol class="history-list">
        {rows.map((row, i) => (
          <li key={row.round}>
            <button
              type="button"
              class={`history-row ${selected === i ? "history-row-selected" : ""}`}
              onClick={() => onSelect(i)}
            >
              <span class="history-round">R{row.round}</span>
              <span class="history-items">
                {row.items.length === 0
                  ? "—"
                  : row.items.map((item, j) => (
                      <span key={j} class="history-item">
                        {item.icon} {item.text}
                      </span>
                    ))}
              </span>
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            class={`history-row ${selected === null ? "history-row-selected" : ""}`}
            onClick={() => onSelect(null)}
          >
            <span class="history-round">R{liveRound}</span>
            <span class="history-items">● live{loading ? " (loading…)" : ""}</span>
          </button>
        </li>
      </ol>
    </div>
  );
}
