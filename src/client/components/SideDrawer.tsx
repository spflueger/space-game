import type { ComponentChildren } from "preact";
import { DRAWER_TABS, type DrawerTabId } from "../sideDrawer.js";

interface SideDrawerProps {
  openTab: DrawerTabId | null;
  onToggleTab: (tab: DrawerTabId) => void;
  /** New entries per tab while it was closed, shown as a badge on its bookmark */
  badges?: Partial<Record<DrawerTabId, number>>;
  /** The open tab's panel */
  children: ComponentChildren;
}

/**
 * Drawer on the left edge of the map (SPEC §3.9). Bookmark tabs stick out of its right edge and
 * move with it: closed they sit at the map's left edge, open they sit next to the panel.
 */
export function SideDrawer({ openTab, onToggleTab, badges = {}, children }: SideDrawerProps) {
  const open = openTab !== null;
  return (
    <aside class={`side-drawer ${open ? "is-open" : ""}`} id="side-drawer" aria-label="Side panels">
      <div class="side-drawer-body" id="side-drawer-body" aria-hidden={!open}>
        {children}
      </div>
      <div class="side-drawer-tabs" role="tablist" aria-orientation="vertical">
        {DRAWER_TABS.map((tab) => {
          const active = openTab === tab.id;
          const badge = badges[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              class={`side-drawer-tab ${active ? "is-active" : ""}`}
              id={`side-drawer-tab-${tab.id}`}
              aria-selected={active}
              aria-controls="side-drawer-body"
              title={`${active ? "Hide" : "Show"} the ${tab.label.toLowerCase()} (L)`}
              onClick={() => onToggleTab(tab.id)}
            >
              <span class="side-drawer-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span class="side-drawer-tab-chevron" aria-hidden="true">
                {active ? "‹" : "›"}
              </span>
              {!active && badge > 0 && (
                <span class="side-drawer-badge" title={`New ${tab.label.toLowerCase()} entries`}>
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
