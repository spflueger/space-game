import type { Order } from "../../types.js";
import type { PlayerView } from "../../engine/view.js";
import { formatOrderDisplay } from "../render.js";

interface PendingOrdersProps {
  orders: Order[];
  view: PlayerView | null;
  isReady: boolean;
  isGameOver: boolean;
  onRemoveOrder: (index: number) => void;
  onToggleReady: () => void;
}

export function PendingOrders({
  orders,
  view,
  isReady,
  isGameOver,
  onRemoveOrder,
  onToggleReady,
}: PendingOrdersProps) {
  let readyBtnText = "Ready (End Turn Early)";
  let readyBtnClass = "btn";

  if (isGameOver) {
    readyBtnText = "Game Over";
  } else if (isReady) {
    readyBtnText = "Ready ✓ (Click to Undo)";
    readyBtnClass = "btn btn-ready-active";
  }

  return (
    <div class="panel">
      <h3>
        Pending Orders (<span id="pending-count">{orders.length}</span>)
      </h3>
      <ul id="pending-orders-list" style={{ listStyle: "none", fontSize: "13px", marginBottom: "8px" }}>
        {orders.map((order, idx) => (
          <li
            key={idx}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "4px",
            }}
          >
            <span>{formatOrderDisplay(view, order)}</span>
            <button
              type="button"
              class="btn btn-secondary"
              style={{ padding: "2px 6px", fontSize: "11px" }}
              onClick={() => onRemoveOrder(idx)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        class={readyBtnClass}
        id="btn-submit-ready"
        style={{ width: "100%" }}
        disabled={isGameOver}
        onClick={onToggleReady}
      >
        {readyBtnText}
      </button>
      <div
        id="orders-auto-saved-hint"
        style={{ fontSize: "11px", color: "#8b949e", textAlign: "center", marginTop: "6px" }}
      >
        Orders auto-execute on round timer
      </div>
    </div>
  );
}
