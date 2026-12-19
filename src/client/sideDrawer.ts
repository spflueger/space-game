/**
 * Left side drawer of the game screen (SPEC §3.9): panels that slide in over the left edge of the
 * map from bookmark tabs, one open at a time. Desktop and tablet only; phones keep these panels in
 * their sheet. Which tab is open lives in this browser only (localStorage), like the options.
 */

/** The drawer's panels; a new panel adds its id here and a tab in `DRAWER_TABS`. */
export type DrawerTabId = "log" | "orders";

export interface DrawerTab {
  id: DrawerTabId;
  icon: string;
  label: string;
  /** Keyboard shortcut that toggles the tab */
  key: string;
}

export const DRAWER_TABS: readonly DrawerTab[] = [
  { id: "log", icon: "📜", label: "Battle log", key: "L" },
  // The planet orders, the mission queue and the DEV game history (owner feedback 2026-12-17)
  { id: "orders", icon: "📋", label: "Orders", key: "O" },
];

export const SIDE_DRAWER_STORAGE_KEY = "space_game_side_drawer";
/** The old fold-out log panel's key: "1" meant folded, so the drawer starts closed for that player */
export const LEGACY_LOG_COLLAPSED_KEY = "space_game_log_collapsed";

/** Minimal storage interface (localStorage in the browser, a stub in tests). */
export interface DrawerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isTabId(value: unknown): value is DrawerTabId {
  return DRAWER_TABS.some((t) => t.id === value);
}

/**
 * The open tab stored in this browser. Nothing stored: the log is open, as the old log panel was,
 * unless the player had folded that panel or the screen is narrow. An empty value means closed.
 */
export function loadDrawerTab(storage: DrawerStorage | null, narrow = false): DrawerTabId | null {
  try {
    const raw = storage?.getItem(SIDE_DRAWER_STORAGE_KEY) ?? null;
    // A narrow screen (tablet) starts with the map free: the drawer would cover half of it
    if (raw === null) return narrow || storage?.getItem(LEGACY_LOG_COLLAPSED_KEY) === "1" ? null : "log";
    return isTabId(raw) ? raw : null;
  } catch {
    return "log";
  }
}

export function saveDrawerTab(storage: DrawerStorage | null, tab: DrawerTabId | null): void {
  try {
    storage?.setItem(SIDE_DRAWER_STORAGE_KEY, tab ?? "");
  } catch {
    // Storage full or blocked (private mode): the drawer still works for this session
  }
}

/** Clicking a tab opens it, or closes the drawer when that tab is already open. */
export function toggleDrawerTab(open: DrawerTabId | null, clicked: DrawerTabId): DrawerTabId | null {
  return open === clicked ? null : clicked;
}

/** The tab whose shortcut key this is (case-insensitive), or null. */
export function drawerTabForKey(key: string): DrawerTabId | null {
  return DRAWER_TABS.find((t) => t.key.toLowerCase() === key.toLowerCase())?.id ?? null;
}
