import type { LogRound, LogGroup, LogEntry } from "../log.js";

interface BattleLogProps {
  rounds: LogRound[];
  revealAll: boolean;
  /** All players' actions because of the spectator view (SPEC §3.7.1), not the DEV view */
  spectator?: boolean;
  openState: Map<string, boolean>;
  onToggleSection: (key: string, open: boolean) => void;
}

export function BattleLog({ rounds, revealAll, spectator = false, openState, onToggleSection }: BattleLogProps) {
  return (
    <div class="panel" id="event-log-panel">
      <h3>
        Battle Log <span id="event-log-mode">{revealAll ? (spectator ? "all players (spectator)" : "all players (dev)") : "your actions"}</span>
      </h3>
      <div id="event-log">
        {rounds.length === 0 ? (
          <div class="log-empty">No actions yet. Resolved rounds appear here.</div>
        ) : (
          rounds.map((round, index) => {
            const isRoundOpen = openState.get(round.key) ?? index === 0;
            return (
              <details
                key={round.key}
                class="log-round"
                data-log-key={round.key}
                open={isRoundOpen}
                onToggle={(e) => {
                  const target = e.currentTarget as HTMLDetailsElement;
                  onToggleSection(round.key, target.open);
                }}
              >
                <summary class="log-round-title">
                  Round {round.round} <span class="log-count">{round.entryCount}</span>
                </summary>
                {round.grouped ? (
                  round.groups.map((group) => {
                    const isGroupOpen = openState.get(group.key) ?? true;
                    return (
                      <details
                        key={group.key}
                        class="log-group"
                        data-log-key={group.key}
                        open={isGroupOpen}
                        onToggle={(e) => {
                          const target = e.currentTarget as HTMLDetailsElement;
                          onToggleSection(group.key, target.open);
                        }}
                      >
                        <summary
                          class="log-group-title"
                          style={{
                            color: group.color,
                            borderLeftColor: group.color,
                          }}
                        >
                          {group.label} <span class="log-count">{group.entries.length}</span>
                        </summary>
                        <div class="log-entries">
                          {group.entries.map((entry, idx) => (
                            <LogEntryItem key={idx} entry={entry} />
                          ))}
                        </div>
                      </details>
                    );
                  })
                ) : (
                  <div class="log-entries">
                    {round.groups.flatMap((g) => g.entries).map((entry, idx) => (
                      <LogEntryItem key={idx} entry={entry} />
                    ))}
                  </div>
                )}
              </details>
            );
          })
        )}
      </div>
    </div>
  );
}

function LogEntryItem({ entry }: { entry: LogEntry }) {
  return (
    <div
      class="log-entry"
      data-event-type={entry.type}
      style={{ borderLeftColor: entry.color }}
    >
      <span class="log-icon">{entry.icon}</span>
      <span class="log-text">{entry.text}</span>
    </div>
  );
}
