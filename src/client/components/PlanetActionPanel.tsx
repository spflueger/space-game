import { useState } from "preact/hooks";
import type { EquipmentView, PlayerView } from "../../engine/view.js";
import { cardDef } from "../../engine/cards.js";
import { equipEffect, roundsLeftText } from "../../engine/equip.js";
import { CAPITAL_RELOCATION_COST, capitalOf, relocationRoundsLeft } from "../../engine/capital.js";

interface PlanetActionPanelProps {
  selectedPlanetId: string | null;
  view: PlayerView | null;
  playerId: string;
  availableForces: number;
  onGenerate: () => void;
  /** Command Deck: queue or take back a Muster on the selected planet (DDR-009 §6) */
  onMuster?: () => void;
  /** Whether a Muster is queued on the selected planet */
  musterQueued?: boolean;
  onScan: () => void;
  onSendForces: (targetPlanetId: string, amount: number) => void;
  /** Queue a RETREAT of the landed force from the selected contested planet (DDR-003 §6) */
  onRetreat?: (targetPlanetId: string) => void;
  /** Whether a RETREAT from the selected planet is already queued */
  retreatQueued?: boolean;
  /** Command Deck: queue or take back moving the capital to the selected planet (SPEC §3.11) */
  onRelocateCapital?: () => void;
  /** Whether moving the capital to the selected planet is queued */
  relocationQueued?: boolean;
  /** Why the capital cannot move to the selected planet now, or null */
  relocationBlocked?: string | null;
}

/**
 * The capital line of an own planet (SPEC §3.11): the capital itself, the pending relocation's
 * destination with its rounds left, or null for any other planet.
 */
export function planetCapitalStatus(
  view: Pick<PlayerView, "players" | "playerId" | "round">,
  planetId: string
): string | null {
  const me = view.players[view.playerId];
  const relocation = me?.capitalRelocation;
  if (relocation?.planetId === planetId) {
    const left = relocationRoundsLeft(relocation, view.round);
    return `🏛 Capital moves here after ${left} more round${left === 1 ? "" : "s"} (this one included)`;
  }
  if (capitalOf(me) === planetId) {
    return relocation ? "🏛 Your capital (keeps its benefits until the relocation completes)" : "🏛 Your capital";
  }
  return null;
}

/**
 * The quick action buttons of an own planet: Generate and Scan; in the Command Deck mode, where
 * GENERATE does not exist (DDR-004 §1), Muster and Scan (DDR-009 §6).
 */
export function planetQuickActions(view: Pick<PlayerView, "cardMode">): Array<"generate" | "muster" | "scan"> {
  return view.cardMode === "commandDeck" ? ["muster", "scan"] : ["generate", "scan"];
}

/**
 * Whether an own planet gets passive production this round (DDR-009 §5): "capital" network,
 * "beacon" (added by the Production Beacon), "none", or null when every own planet produces.
 */
export function planetNetworkStatus(view: Pick<PlayerView, "network">, planetId: string): "capital" | "beacon" | "none" | null {
  if (!view.network) return null;
  if (view.network.base.includes(planetId)) return "capital";
  if (view.network.beacon.includes(planetId)) return "beacon";
  return "none";
}

/** The equip card on a planet (DDR-007 §5): card, lives, rounds left, effect. */
export function EquipmentLine({ eq, view }: { eq: EquipmentView; view: Pick<PlayerView, "playerId" | "players"> }) {
  const name = cardDef(eq.cardId)?.name ?? eq.cardId;
  const owner = eq.ownerId === view.playerId ? "Your" : `${view.players[eq.ownerId]?.name ?? eq.ownerId}'s`;
  return (
    <p class="equipment-line" id="planet-equipment" title={equipEffect(eq.cardId)?.how ?? ""}>
      🛡 {owner} <strong>{name}</strong>: {eq.lives} {eq.lives === 1 ? "life" : "lives"}, {roundsLeftText(eq.roundsLeft)}
      {eq.lastSeenRound !== undefined ? ` (last seen in round ${eq.lastSeenRound})` : ""}
      <span class="equipment-how">{equipEffect(eq.cardId)?.short}</span>
    </p>
  );
}

export function PlanetActionPanel({
  selectedPlanetId,
  view,
  playerId,
  availableForces,
  onGenerate,
  onMuster,
  musterQueued = false,
  onScan,
  onSendForces,
  onRetreat,
  retreatQueued = false,
  onRelocateCapital,
  relocationQueued = false,
  relocationBlocked = null,
}: PlanetActionPanelProps) {
  const [targetId, setTargetId] = useState<string>("");
  const [sendAmount, setSendAmount] = useState<number>(1);

  if (!selectedPlanetId || !view) {
    return (
      <div class="panel" id="action-panel">
        <h3>Orders & Actions</h3>
        <p id="action-help" style={{ fontSize: "12px", color: "#64748b" }}>
          Click an owned planet on the map to issue quick orders or drag forces.
        </p>
      </div>
    );
  }

  const planet = view.planets[selectedPlanetId];
  const isOwned = planet && planet.ownerId === playerId;
  const landedHere = planet?.landed?.[playerId] ?? 0;

  if (planet && !isOwned && landedHere > 0) {
    // Siege (DDR-003 §4/§6): our landed force on someone else's planet can only retreat
    // A Warp route needs a Warp planet you control: no retreat over it
    const neighbours = view.routes
      .filter((r) => r.from === selectedPlanetId && !r.warp)
      .map((r) => view.planets[r.to])
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    const retreatTarget = targetId && neighbours.some((p) => p.id === targetId) ? targetId : (neighbours[0]?.id ?? "");
    return (
      <div class="panel" id="action-panel">
        <h3>
          <span>Siege</span>
          <span style={{ fontSize: "11px", color: "#f59e0b", fontWeight: "600" }}>{planet.name}</span>
        </h3>
        <p style={{ fontSize: "12px", color: "#94a3b8", margin: "6px 0" }}>
          Your {landedHere} landed units fight {planet.forces ?? "?"} defenders. The battle continues next round.
        </p>
        {planet.equipment && <EquipmentLine eq={planet.equipment} view={view} />}
        {(() => {
          const net = planetNetworkStatus(view, planet.id);
          if (net === null) return null;
          const text =
            net === "capital"
              ? "⚙ In your capital's production network: +1 unit per round"
              : net === "beacon"
              ? "⚙ Powered by your Production Beacon: +1 unit per round"
              : "⚙ Outside your production network: no passive units (Muster, cards and equipment still work)";
          return (
            <p class="network-line" id="planet-network" style={{ fontSize: "11px", color: net === "none" ? "#f59e0b" : "#94a3b8", margin: "0 0 8px" }}>
              {text}
            </p>
          );
        })()}
        {retreatQueued ? (
          <p id="retreat-queued" style={{ fontSize: "12px", color: "#f59e0b" }}>
            Retreat queued (see pending orders).
          </p>
        ) : (
          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <select
              id="retreat-target"
              value={retreatTarget}
              onChange={(e) => setTargetId((e.target as HTMLSelectElement).value)}
              style={{ flex: 1 }}
            >
              {neighbours.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.ownerId === playerId ? " (yours)" : " (attack)"}
                </option>
              ))}
            </select>
            <button
              type="button"
              id="btn-retreat"
              class="btn-sm"
              disabled={!retreatTarget || !onRetreat}
              title="Pull all landed units out before this round's exchange. Each defender may shoot one fleeing unit."
              onClick={() => onRetreat && retreatTarget && onRetreat(retreatTarget)}
            >
              ↩ Retreat
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!planet || !isOwned) {
    return (
      <div class="panel" id="action-panel">
        <h3>Orders & Actions</h3>
        <p id="action-help" style={{ fontSize: "12px", color: "#64748b" }}>
          Click an owned planet on the map to issue quick orders or drag forces.
        </p>
        {planet?.equipment && (
          <>
            <p style={{ fontSize: "12px", color: "#94a3b8", margin: "6px 0 0" }}>{planet.name}</p>
            <EquipmentLine eq={planet.equipment} view={view} />
          </>
        )}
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
      <h3>
        <span>Planet Orders</span>
        <span style={{ fontSize: "11px", color: "#38bdf8", fontWeight: "600" }}>{planet.name}</span>
      </h3>
      <div id="planet-actions" style={{ marginTop: "6px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "#090e1a",
            padding: "6px 10px",
            borderRadius: "6px",
            marginBottom: "10px",
            border: "1px solid #1e293b",
          }}
        >
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>Available Forces:</span>
          <span style={{ fontSize: "13px", fontWeight: "800", color: "#38bdf8" }}>
            {availableForces} <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "400" }}>/ {planet.forces ?? 0}</span>
          </span>
        </div>

        {planet.equipment && <EquipmentLine eq={planet.equipment} view={view} />}
        {(() => {
          const net = planetNetworkStatus(view, planet.id);
          if (net === null) return null;
          const text =
            net === "capital"
              ? "⚙ In your capital's production network: +1 unit per round"
              : net === "beacon"
              ? "⚙ Powered by your Production Beacon: +1 unit per round"
              : "⚙ Outside your production network: no passive units (Muster, cards and equipment still work)";
          return (
            <p class="network-line" id="planet-network" style={{ fontSize: "11px", color: net === "none" ? "#f59e0b" : "#94a3b8", margin: "0 0 8px" }}>
              {text}
            </p>
          );
        })()}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "10px" }}>
          {/* GENERATE does not exist in the Command Deck mode (DDR-004 §1): cards produce instead */}
          {planetQuickActions(view).includes("generate") && (
            <button type="button" class="btn btn-secondary btn-sm" id="btn-generate" onClick={onGenerate}>
              ⚡ Generate
            </button>
          )}
          {planetQuickActions(view).includes("muster") && onMuster && (
            <button
              type="button"
              class={`btn btn-secondary btn-sm${musterQueued ? " btn-active" : ""}`}
              id="btn-muster"
              onClick={onMuster}
              title={`Muster: 1 action, +${view.musterUnits ?? 1} unit${(view.musterUnits ?? 1) === 1 ? "" : "s"} here. Once per planet per round; works after two production cards and outside the production network.`}
            >
              🛠 {musterQueued ? "Muster ✓" : "Muster"}
            </button>
          )}
          <button type="button" class="btn btn-secondary btn-sm" id="btn-scan" onClick={onScan}>
            📡 Scan
          </button>
        </div>

        {(() => {
          const status = planetCapitalStatus(view, planet.id);
          const canOffer = view.cardMode === "commandDeck" && onRelocateCapital && !status;
          if (!status && !canOffer) return null;
          return (
            <div id="planet-capital" style={{ fontSize: "11px", color: "#94a3b8", margin: "0 0 10px" }}>
              {status && <p style={{ margin: "0 0 4px" }}>{status}</p>}
              {canOffer && (
                <button
                  type="button"
                  class={`btn btn-secondary btn-sm${relocationQueued ? " btn-active" : ""}`}
                  id="btn-relocate-capital"
                  onClick={onRelocateCapital}
                  disabled={!relocationQueued && !!relocationBlocked}
                  title={
                    relocationBlocked && !relocationQueued
                      ? relocationBlocked
                      : `Move your capital here: ${CAPITAL_RELOCATION_COST} Credits, no action. It takes effect after 2 full rounds; your current capital keeps its benefits until then. Cancelled (no refund) if you lose this planet first.`
                  }
                  style={{ width: "100%" }}
                >
                  🏛 {relocationQueued ? "Capital move queued ✓" : `Move capital here (${CAPITAL_RELOCATION_COST} ◈)`}
                </button>
              )}
            </div>
          );
        })()}

        <div id="send-forces-form" style={{ marginTop: "10px", borderTop: "1px solid #1e293b", paddingTop: "10px" }}>
          <label style={{ fontSize: "11px", fontWeight: "700", color: "#94a3b8", display: "block", marginBottom: "4px" }}>
            DISPATCH FLEET TO:
          </label>
          <select
            id="target-planet-select"
            value={currentTargetId}
            onChange={(e) => setTargetId((e.target as HTMLSelectElement).value)}
            style={{
              width: "100%",
              padding: "6px 8px",
              marginBottom: "8px",
              background: "#090e1a",
              color: "#f1f5f9",
              border: "1px solid #334155",
              borderRadius: "6px",
              fontSize: "12px",
              outline: "none",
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
                width: "70px",
                padding: "6px 8px",
                background: "#090e1a",
                color: "#ffffff",
                border: "1px solid #334155",
                borderRadius: "6px",
                fontSize: "13px",
                fontWeight: "700",
                textAlign: "center",
                outline: "none",
              }}
            />
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              id="btn-send-forces"
              onClick={handleSend}
              style={{ flex: 1 }}
            >
              Dispatch Fleet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
