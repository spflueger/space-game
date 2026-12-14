import type { MoveListRow, HistoryStep, HistoryPhase } from "../devHistory.js";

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
  /** What the selected round shows: start board with orders, replay, or end board (T96) */
  phase?: HistoryPhase;
  /** The end board of the selected round is known */
  hasEnd?: boolean;
  /** The start / end switch */
  onShowPhase?: (phase: "start" | "end") => void;
}

/**
 * DEV view only (SPEC §3.7): the game's rounds as a move list. Selecting a round shows the board
 * at that round's start with every player's orders, plays its replay and ends on the board after
 * the round; Start / End switch between the two boards; ⏭ goes back to the live game.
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
  phase = "start",
  hasEnd = false,
  onShowPhase,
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
          title="Show the round's start with all orders, then play its replay and end on the round's result"
          disabled={selected === null}
          onClick={onPlayRound}
        >
          ↻ Play round
        </button>
        {onShowPhase && (
          <span class="history-phase-switch" role="group" aria-label="Board of the selected round">
            <button
              type="button"
              class={`btn btn-sm ${selected !== null && phase === "start" ? "btn-primary" : "btn-secondary"}`}
              title="The board at the round's start, with every player's orders"
              disabled={selected === null}
              aria-pressed={selected !== null && phase === "start"}
              onClick={() => onShowPhase("start")}
            >
              Start
            </button>
            <button
              type="button"
              class={`btn btn-sm ${selected !== null && phase === "end" ? "btn-primary" : "btn-secondary"}`}
              title="The board after the round, with the new unit numbers"
              disabled={selected === null || !hasEnd}
              aria-pressed={selected !== null && phase === "end"}
              onClick={() => onShowPhase("end")}
            >
              End
            </button>
          </span>
        )}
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
