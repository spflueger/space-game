/**
 * Left side drawer of the game screen (SPEC §3.9): panels that slide in over the left edge of the
 * map from a bookmark tab, so the right sidebar keeps only what is needed to plan a round. Today
 * it holds the battle log; further panels become more tabs. Which tab is open lives in this
 * browser only (localStorage), like the personal options.
 */

/** The drawer's panels; a new panel adds its id here and a tab in `DRAWER_TABS`. */
export type DrawerTabId = "log";

export interface DrawerTab {
  id: DrawerTabId;
  icon: string;
  label: string;
}

export const DRAWER_TABS: readonly DrawerTab[] = [{ id: "log", icon: "📜", label: "Battle log" }];

export const SIDE_DRAWER_STORAGE_KEY = "space_game_side_drawer";

/** Minimal storage interface (localStorage in the browser, a stub in tests). */
export interface DrawerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isTabId(value: unknown): value is DrawerTabId {
  return DRAWER_TABS.some((t) => t.id === value);
}

/** The open tab stored in this browser; closed (null) by default and for anything unknown. */
export function loadDrawerTab(storage: DrawerStorage | null): DrawerTabId | null {
  try {
    const raw = storage?.getItem(SIDE_DRAWER_STORAGE_KEY) ?? null;
    return isTabId(raw) ? raw : null;
  } catch {
    return null;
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
