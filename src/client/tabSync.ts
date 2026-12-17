/**
 * Keeps the tabs of one browser profile in step (SPEC §7.1). Identity and game state come from
 * the server (the profile cookie), so tabs converge on every poll anyway; this channel only makes
 * them converge at once: a tab that changed something tells the others to fetch now.
 */

export type TabMessage =
  /** Something changed in this room (orders, ready, seat, settings): fetch the state now */
  | { type: "refresh"; gameId: string | null }
  /** This browser profile's name changed */
  | { type: "name"; name: string };

export const TAB_CHANNEL = "space-game-tabs";

interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export interface TabSync {
  post(message: TabMessage): void;
  close(): void;
}

function isTabMessage(data: unknown): data is TabMessage {
  if (!data || typeof data !== "object") return false;
  const m = data as Record<string, unknown>;
  if (m.type === "refresh") return m.gameId === null || typeof m.gameId === "string";
  if (m.type === "name") return typeof m.name === "string";
  return false;
}

/**
 * Opens the channel. Without BroadcastChannel (old browsers, tests) it is a no-op: the tabs then
 * still converge through polling.
 */
export function createTabSync(
  onMessage: (message: TabMessage) => void,
  open: (name: string) => ChannelLike | null = (name) =>
    typeof BroadcastChannel === "function" ? (new BroadcastChannel(name) as unknown as ChannelLike) : null
): TabSync {
  const channel = open(TAB_CHANNEL);
  if (channel) {
    channel.onmessage = (event) => {
      if (isTabMessage(event.data)) onMessage(event.data);
    };
  }
  return {
    post: (message) => {
      try {
        channel?.postMessage(message);
      } catch {
        // channel closed
      }
    },
    close: () => channel?.close(),
  };
}
