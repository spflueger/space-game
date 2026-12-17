import { describe, expect, it } from "vitest";
import {
  DRAWER_TABS,
  SIDE_DRAWER_STORAGE_KEY,
  drawerTabsFor,
  loadDrawerTab,
  saveDrawerTab,
  toggleDrawerTab,
  visibleDrawerTab,
  type DrawerStorage,
} from "./sideDrawer.js";

function memoryStorage(initial: Record<string, string> = {}): DrawerStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("side drawer", () => {
  it("has the battle log as its first tab", () => {
    expect(DRAWER_TABS[0]?.id).toBe("log");
  });

  it("is closed by default, without storage and for unknown stored values", () => {
    expect(loadDrawerTab(null)).toBeNull();
    expect(loadDrawerTab(memoryStorage())).toBeNull();
    expect(loadDrawerTab(memoryStorage({ [SIDE_DRAWER_STORAGE_KEY]: "nonsense" }))).toBeNull();
  });

  it("remembers the open tab and the closed state", () => {
    const storage = memoryStorage();
    saveDrawerTab(storage, "log");
    expect(loadDrawerTab(storage)).toBe("log");
    saveDrawerTab(storage, null);
    expect(loadDrawerTab(storage)).toBeNull();
  });

  it("survives a storage that throws", () => {
    const broken: DrawerStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadDrawerTab(broken)).toBeNull();
    expect(() => saveDrawerTab(broken, "log")).not.toThrow();
  });

  it("toggles a tab open and closed", () => {
    expect(toggleDrawerTab(null, "log")).toBe("log");
    expect(toggleDrawerTab("log", "log")).toBeNull();
  });

  it("has the orders as the second tab, and opening one tab closes the other", () => {
    expect(DRAWER_TABS.map((t) => t.id)).toEqual(["log", "orders"]);
    expect(toggleDrawerTab("log", "orders")).toBe("orders");
    expect(toggleDrawerTab("orders", "log")).toBe("log");
    expect(toggleDrawerTab("orders", "orders")).toBeNull();
  });

  it("remembers the orders tab", () => {
    const storage = memoryStorage();
    saveDrawerTab(storage, "orders");
    expect(loadDrawerTab(storage)).toBe("orders");
  });

  it("offers the orders tab only on wide screens; phones keep the orders in their sheet", () => {
    expect(drawerTabsFor(true).map((t) => t.id)).toEqual(["log", "orders"]);
    expect(drawerTabsFor(false).map((t) => t.id)).toEqual(["log"]);
    expect(visibleDrawerTab("orders", true)).toBe("orders");
    expect(visibleDrawerTab("orders", false)).toBeNull();
    expect(visibleDrawerTab("log", false)).toBe("log");
    expect(visibleDrawerTab(null, true)).toBeNull();
  });
});
