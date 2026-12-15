import type { ReadyRoster, ReadyStatus } from "../readiness.js";
import { PLAYER_COLORS } from "../render.js";

const STATUS_ICON: Record<ReadyStatus, string> = {
  ready: "✓",
  planning: "…",
  bot: "🤖",
  away: "💤",
  out: "💀",
};

const STATUS_TEXT: Record<ReadyStatus, string> = {
  ready: "ready",
  planning: "still planning",
  bot: "bot, plans by itself",
  away: "away, orders run automatically",
  out: "out of the game",
};

/** Who has pressed Ready this round, in the top right corner of the map (SPEC §3.9). */
export function ReadyRosterPanel({ roster }: { roster: ReadyRoster }) {
  if (roster.entries.length === 0) return null;
  return (
    <div class="ready-roster" id="ready-roster" role="status" aria-label="Ready this round">
      <div class="ready-roster-head">
        Ready {roster.readyCount}/{roster.humanCount}
      </div>
      <ul>
        {roster.entries.map((e) => (
          <li key={e.id} class={`ready-roster-${e.status}`} title={`${e.name}: ${STATUS_TEXT[e.status]}`}>
            <span class="ready-roster-dot" style={{ background: PLAYER_COLORS[e.id] ?? PLAYER_COLORS.neutral }} />
            <span class="ready-roster-name">
              {e.name}
              {e.isYou ? " (you)" : ""}
            </span>
            <span class="ready-roster-icon" aria-hidden="true">
              {STATUS_ICON[e.status]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
