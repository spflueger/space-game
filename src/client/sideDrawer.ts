/**
 * Left side drawer of the game screen (SPEC §3.9): panels that slide in over the left edge of the
 * map from bookmark tabs, one open at a time: the battle log and, on wide screens, the orders
 * (planet orders, mission queue, DEV game history; owner feedback 2026-12-17). Which tab is open
 * lives in this browser only (localStorage), like the personal options.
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
  { id: "orders", icon: "📋", label: "Orders", key: "O" },
];

/**
 * The tabs of a layout: phones keep the orders in their bottom sheet (or side panel), so their
 * drawer has only the log.
 */
export function drawerTabsFor(wide: boolean): readonly DrawerTab[] {
  return wide ? DRAWER_TABS : DRAWER_TABS.filter((t) => t.id !== "orders");
}

/** The open tab as shown: a stored tab the layout does not offer counts as closed. */
export function visibleDrawerTab(open: DrawerTabId | null, wide: boolean): DrawerTabId | null {
  return open !== null && drawerTabsFor(wide).some((t) => t.id === open) ? open : null;
}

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
