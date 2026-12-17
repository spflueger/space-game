export interface TacticalToast {
  id: number;
  message: string;
  type: "warning" | "error" | "elimination";
}

/**
 * Extracts newly eliminated player events from the current turn event log that have
 * not been announced yet in the given seen set.
 */
export function getNewEliminationAnnouncements(
  events: readonly { type: string; playerId?: string; description?: string }[],
  alreadyAnnouncedPlayerIds: ReadonlySet<string>,
  players: Record<string, { id: string; name: string }>
): { playerId: string; message: string }[] {
  const announcements: { playerId: string; message: string }[] = [];
  for (const ev of events) {
    if ((ev.type === "PLAYER_ELIMINATED" || ev.type === "PLAYER_SURRENDERED") && ev.playerId) {
      if (!alreadyAnnouncedPlayerIds.has(ev.playerId)) {
        const name = players[ev.playerId]?.name || ev.playerId;
        announcements.push({
          playerId: ev.playerId,
          message:
            ev.type === "PLAYER_SURRENDERED"
              ? `🏳 Commander ${name} has surrendered!`
              : `💀 Commander ${name} has been eliminated!`,
        });
      }
    }
  }
  return announcements;
}

/**
 * Normalizes user-facing error messages for the tactical HUD banner.
 */
export function formatTacticalFeedback(error: string): { message: string; isBudgetExhausted: boolean } {
  const isBudgetExhausted = error.toLowerCase().includes("action budget");
  if (isBudgetExhausted) {
    return {
      message: "Action budget reached for this round.",
      isBudgetExhausted: true,
    };
  }
  return {
    message: error,
    isBudgetExhausted: false,
  };
}
