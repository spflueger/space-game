import { useState } from "preact/hooks";
import type { PlayerView } from "../../engine/view.js";

interface PlanetActionPanelProps {
  selectedPlanetId: string | null;
  view: PlayerView | null;
  playerId: string;
  availableForces: number;
  onGenerate: () => void;
  onScan: () => void;
  onSendForces: (targetPlanetId: string, amount: number) => void;
}

export function PlanetActionPanel({
  selectedPlanetId,
  view,
  playerId,
  availableForces,
  onGenerate,
  onScan,
  onSendForces,
}: PlanetActionPanelProps) {
  const [targetId, setTargetId] = useState<string>("");
  const [sendAmount, setSendAmount] = useState<number>(1);

  if (!selectedPlanetId || !view) {
    return (
      <div class="panel" id="action-panel">
        <h3>Orders & Actions</h3>
        <p id="action-help">Click an owned planet to issue orders.</p>
      </div>
    );
  }

  const planet = view.planets[selectedPlanetId];
  const isOwned = planet && planet.ownerId === playerId;

  if (!planet || !isOwned) {
    return (
      <div class="panel" id="action-panel">
        <h3>Orders & Actions</h3>
        <p id="action-help">Click an owned planet to issue orders.</p>
      </div>
    );
  }

  const connected = view.routes
    .filter((r) => r.from === selectedPlanetId)
    .map((r) => view.planets[r.to])
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const currentTargetId = targetId || (connected[0]?.id ?? "");

  const handleSend = () => {
    if (currentTargetId && sendAmount > 0) {
      onSendForces(currentTargetId, sendAmount);
    }
  };

  return (
    <div class="panel" id="action-panel">
      <h3>Orders & Actions</h3>
      <div id="planet-actions" style={{ marginTop: "10px" }}>
        <h4 id="selected-planet-name" style={{ marginBottom: "8px" }}>
          {planet.name} ({availableForces}/{planet.forces ?? 0} forces available)
        </h4>
        <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
          <button type="button" class="btn btn-secondary" id="btn-generate" onClick={onGenerate}>
            Generate (+2 Forces)
          </button>
          <button type="button" class="btn btn-secondary" id="btn-scan" onClick={onScan}>
            Scan Adjacent
          </button>
        </div>
        <div id="send-forces-form" style={{ marginTop: "8px" }}>
          <label style={{ fontSize: "12px" }}>Send Forces to:</label>
          <select
            id="target-planet-select"
            value={currentTargetId}
            onChange={(e) => setTargetId((e.target as HTMLSelectElement).value)}
            style={{
              width: "100%",
              padding: "4px",
              margin: "4px 0",
              background: "#0d1117",
              color: "white",
              border: "1px solid #30363d",
              borderRadius: "4px",
            }}
          >
            {connected.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.ownerId ?? "neutral"})
              </option>
            ))}
          </select>
          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <input
              type="number"
              id="send-amount-input"
              min={1}
              max={availableForces}
              value={sendAmount}
              onInput={(e) => setSendAmount(Number((e.target as HTMLInputElement).value))}
              style={{
                width: "80px",
                padding: "4px",
                background: "#0d1117",
                color: "white",
                border: "1px solid #30363d",
                borderRadius: "4px",
              }}
            />
            <button
              type="button"
              class="btn btn-secondary"
              id="btn-send-forces"
              onClick={handleSend}
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
