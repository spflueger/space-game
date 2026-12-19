import { describe, expect, it } from "vitest";
import {
  DRAWER_TABS,
  LEGACY_LOG_COLLAPSED_KEY,
  SIDE_DRAWER_STORAGE_KEY,
  drawerTabForKey,
  loadDrawerTab,
  saveDrawerTab,
  toggleDrawerTab,
  type DrawerStorage,
} from "./sideDrawer.js";

const memory = (init: Record<string, string> = {}): DrawerStorage & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k]! : null), setItem: (k, v) => void (data[k] = v) };
};

describe("side drawer (SPEC §3.9)", () => {
  it("has the battle log tab with its shortcut", () => {
    expect(DRAWER_TABS.map((t) => t.id)).toEqual(["log", "orders"]);
    expect(drawerTabForKey("l")).toBe("log");
    expect(drawerTabForKey("L")).toBe("log");
    expect(drawerTabForKey("x")).toBeNull();
  });

  it("opens the log by default, closed if the old log panel was folded", () => {
    expect(loadDrawerTab(memory())).toBe("log");
    expect(loadDrawerTab(memory({ [LEGACY_LOG_COLLAPSED_KEY]: "1" }))).toBeNull();
    // Tablets start closed; a stored choice still wins
    expect(loadDrawerTab(memory(), true)).toBeNull();
    expect(loadDrawerTab(memory({ [SIDE_DRAWER_STORAGE_KEY]: "log" }), true)).toBe("log");
    expect(loadDrawerTab(null)).toBe("log");
  });

  it("keeps the open tab in this browser, an empty value is closed", () => {
    const s = memory();
    saveDrawerTab(s, null);
    expect(s.data[SIDE_DRAWER_STORAGE_KEY]).toBe("");
    expect(loadDrawerTab(s)).toBeNull();
    saveDrawerTab(s, "log");
    expect(loadDrawerTab(s)).toBe("log");
    expect(loadDrawerTab(memory({ [SIDE_DRAWER_STORAGE_KEY]: "nonsense" }))).toBeNull();
  });

  it("survives blocked storage", () => {
    const blocked: DrawerStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadDrawerTab(blocked)).toBe("log");
    expect(() => saveDrawerTab(blocked, "log")).not.toThrow();
  });

  it("a click on the open tab closes the drawer, on another one switches", () => {
    expect(toggleDrawerTab(null, "log")).toBe("log");
    expect(toggleDrawerTab("log", "log")).toBeNull();
  });

  it("has the orders as the second tab, and opening one tab closes the other", () => {
    expect(DRAWER_TABS.map((t) => t.id)).toEqual(["log", "orders"]);
    expect(toggleDrawerTab("log", "orders")).toBe("orders");
    expect(toggleDrawerTab("orders", "log")).toBe("log");
    expect(toggleDrawerTab("orders", "orders")).toBeNull();
    expect(drawerTabForKey("o")).toBe("orders");
  });

  it("remembers the orders tab", () => {
    const data: Record<string, string> = {};
    const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
    saveDrawerTab(storage, "orders");
    expect(loadDrawerTab(storage)).toBe("orders");
  });
});
