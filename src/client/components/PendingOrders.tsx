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
  let readyBtnText = "End Turn Early (Mark Ready)";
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
        <span>Mission Queue</span>
        <span
          id="pending-count"
          style={{
            fontSize: "11px",
            background: "#1e293b",
            color: "#38bdf8",
            padding: "2px 8px",
            borderRadius: "10px",
          }}
        >
          {orders.length}
        </span>
      </h3>
      <ul id="pending-orders-list" style={{ listStyle: "none", fontSize: "12px", marginBottom: "10px" }}>
        {orders.length === 0 ? (
          <li style={{ color: "#64748b", fontStyle: "italic", padding: "8px 0", textAlign: "center" }}>
            No orders queued for this round
          </li>
        ) : (
          orders.map((order, idx) => {
            const isSend = order.type === "SEND_FORCES";
            const isGen = order.type === "GENERATE";
            const badgeBorder = isSend ? "#38bdf8" : isGen ? "#22c55e" : "#c084fc";

            return (
              <li
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "#090e1a",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  marginBottom: "5px",
                  borderLeft: `3px solid ${badgeBorder}`,
                  borderTop: "1px solid #1e293b",
                  borderRight: "1px solid #1e293b",
                  borderBottom: "1px solid #1e293b",
                }}
              >
                <span style={{ color: "#f1f5f9", fontWeight: "600" }}>{formatOrderDisplay(view, order)}</span>
                <button
                  type="button"
                  class="btn btn-secondary"
                  style={{
                    padding: "1px 6px",
                    fontSize: "12px",
                    height: "22px",
                    lineHeight: "18px",
                    borderRadius: "4px",
                  }}
                  onClick={() => onRemoveOrder(idx)}
                  title="Remove order"
                >
                  ×
                </button>
              </li>
            );
          })
        )}
      </ul>
      <button
        type="button"
        class={readyBtnClass}
        id="btn-submit-ready"
        style={{ width: "100%", padding: "10px" }}
        disabled={isGameOver}
        onClick={onToggleReady}
      >
        {readyBtnText}
      </button>
      <div
        id="orders-auto-saved-hint"
        style={{ fontSize: "11px", color: "#64748b", textAlign: "center", marginTop: "6px" }}
      >
        Orders execute automatically when round timer expires
      </div>
    </div>
  );
}
