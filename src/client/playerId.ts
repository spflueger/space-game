/**
 * The player id (SPEC §7.1, "Identity and rooms"): the server issues it once, the browser keeps it
 * in localStorage and sends it with every API request in the `x-player-id` header. The seat a
 * player holds always comes from the server; the client stores nothing else about its identity.
 */

export const PLAYER_ID_KEY = "space_game_player_id";
export const PLAYER_ID_HEADER = "x-player-id";

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * The storage key for this page. `?as=<label>` gives a tab its own player, for testing several
 * players in one browser; the label keeps letters, digits, `-` and `_` (at most 24).
 */
export function playerIdKey(search: string): string {
  const label = (new URLSearchParams(search).get("as") ?? "").replace(/[^\w-]/g, "").slice(0, 24);
  return label ? `${PLAYER_ID_KEY}:${label}` : PLAYER_ID_KEY;
}

export interface PlayerClient {
  /** `fetch` with the player id: registers first if there is none, and once more on a 401 for an unknown id. */
  fetch(input: string, init?: RequestInit): Promise<Response>;
  /** The current player id, registering one if needed. */
  playerId(): Promise<string>;
}

export function createPlayerClient(options: {
  store: KeyValueStore | null;
  key: string;
  fetch: Fetch;
  /** The commander name to register with */
  name: () => string;
}): PlayerClient {
  const { store, key, fetch: baseFetch } = options;
  // Without storage the id lives only as long as the page
  let memoryId = "";
  let registering: Promise<string> | null = null;

  const read = (): string => {
    try {
      return store?.getItem(key) || memoryId;
    } catch {
      return memoryId;
    }
  };
  const write = (id: string): void => {
    memoryId = id;
    try {
      store?.setItem(key, id);
    } catch {
      // storage full or not available
    }
  };

  const register = (): Promise<string> => {
    registering ??= (async () => {
      try {
        const res = await baseFetch("/api/players", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: options.name() }),
        });
        const data = await res.json();
        if (!res.ok || typeof data.playerId !== "string") throw new Error(data.error || "Could not register");
        write(data.playerId);
        return data.playerId as string;
      } finally {
        registering = null;
      }
    })();
    return registering;
  };

  const playerId = async (): Promise<string> => read() || register();

  const send = (input: string, init: RequestInit | undefined, id: string): Promise<Response> => {
    const headers = new Headers(init?.headers);
    headers.set(PLAYER_ID_HEADER, id);
    return baseFetch(input, { ...init, headers });
  };

  const isUnknownPlayer = async (res: Response): Promise<boolean> => {
    if (res.status !== 401) return false;
    try {
      return (await res.clone().json()).code === "unknown_player";
    } catch {
      return false;
    }
  };

  return {
    playerId,
    async fetch(input, init) {
      const id = await playerId();
      const res = await send(input, init, id);
      if (!(await isUnknownPlayer(res))) return res;
      // Another tab may have registered already (all tabs share the stored id); else register now
      const stored = read();
      const next = stored && stored !== id ? stored : await register();
      return send(input, init, next);
    },
  };
}

let pageClient: PlayerClient | null = null;

/** The page's player client: localStorage, the `?as` label of the URL and the stored commander name. */
function playerClient(): PlayerClient {
  if (pageClient) return pageClient;
  let store: KeyValueStore | null = null;
  try {
    store = typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    store = null;
  }
  pageClient = createPlayerClient({
    store,
    key: playerIdKey(typeof location === "undefined" ? "" : location.search),
    fetch: (input, init) => fetch(input, init),
    name: () => {
      try {
        return store?.getItem("space_game_commander_name") ?? "";
      } catch {
        return "";
      }
    },
  });
  return pageClient;
}

/** `fetch` for the game API: every request carries this browser's player id. */
export function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  return playerClient().fetch(input, init);
}
