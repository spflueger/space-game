import type { CardMarker, EquipmentBadge } from "../cards.js";
import { cardDef } from "../../engine/cards.js";

/**
 * Small map markers of this round's queued card plays (DDR-004): "+N" in green where a Produce
 * lands, "✦N" in red on an Assault target. Shown only to the player who queued them.
 */
export function CardMarkers({
  markers,
  scale,
  onMarkerPointerDown,
}: {
  markers: CardMarker[];
  scale: number;
  /** A press on a marker: drag it back onto the hand bar to take the play back (SPEC §3.8.1) */
  onMarkerPointerDown?: (planetId: string, evt: PointerEvent) => void;
}) {
  if (markers.length === 0) return null;
  const draggable = !!onMarkerPointerDown;
  return (
    <g class="card-markers" style={{ pointerEvents: draggable ? "auto" : "none" }}>
      {markers.map((m) => (
        <g
          key={m.planetId}
          class="card-marker"
          data-planet={m.planetId}
          transform={`translate(${m.x + m.radius + 18}, ${m.y}) scale(${scale})`}
          style={draggable ? { cursor: "grab", touchAction: "none" } : undefined}
          onPointerDown={
            draggable
              ? (evt) => {
                  evt.stopPropagation();
                  onMarkerPointerDown!(m.planetId, evt as unknown as PointerEvent);
                }
              : undefined
          }
          onClick={draggable ? (evt) => evt.stopPropagation() : undefined}
        >
          {draggable && <title>Drag onto the hand bar to take the card back</title>}
          {m.produce > 0 && (
            <g transform={`translate(0, ${m.assault > 0 ? -9 : 0})`}>
              <rect x={-14} y={-8} width={28} height={16} rx={8} fill="rgba(15, 23, 42, 0.85)" stroke="#22c55e" />
              <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="700" fill="#4ade80">
                +{m.produce}
              </text>
              <title>{`Produce: +${m.produce} units on this planet (combos included)`}</title>
            </g>
          )}
          {m.assault > 0 && (
            <g transform={`translate(0, ${m.produce > 0 ? 9 : 0})`}>
              <rect x={-17} y={-8} width={34} height={16} rx={8} fill="rgba(15, 23, 42, 0.85)" stroke="#ef4444" />
              <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="700" fill="#f87171">
                ⚔−{m.assault}
              </text>
              <title>{`Assault: destroys ${m.assault} defender${m.assault === 1 ? "" : "s"} before the battle (combos included)`}</title>
            </g>
          )}
          {m.equip && (
            <g transform={`translate(0, ${(m.produce > 0 ? 9 : 0) + (m.assault > 0 ? 18 : 0)})`}>
              <rect x={-14} y={-8} width={28} height={16} rx={8} fill="rgba(15, 23, 42, 0.85)" stroke="#38bdf8" />
              <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="700" fill="#7dd3fc">
                🛡
              </text>
              <title>{`${cardDef(m.equip)?.name ?? m.equip}: queued equip card`}</title>
            </g>
          )}
        </g>
      ))}
    </g>
  );
}

/**
 * Equip cards lying on planets (DDR-007 §5): a small shield with the lives below-left of the
 * planet, blue for the own, grey for an opponent's. Only where the view carries the equipment.
 */
export function EquipmentBadges({ badges, scale }: { badges: EquipmentBadge[]; scale: number }) {
  if (badges.length === 0) return null;
  return (
    <g class="equipment-badges" style={{ pointerEvents: "none" }}>
      {badges.map((b) => (
        <g
          key={b.planetId}
          class="equipment-badge"
          data-planet={b.planetId}
          transform={`translate(${b.x - b.radius - 12}, ${b.y + b.radius * 0.6}) scale(${scale})`}
        >
          <title>{`${cardDef(b.cardId)?.name ?? b.cardId}: ${b.lives} lives, ${b.roundsLeft} rounds left`}</title>
          <path d="M0 -10 L9 -6 L8 4 Q5 10 0 12 Q-5 10 -8 4 L-9 -6 Z" fill="rgba(15, 23, 42, 0.9)" stroke={b.own ? "#38bdf8" : "#94a3b8"} stroke-width="1.5" />
          <text x={0} y={4} text-anchor="middle" font-size="10" font-weight="800" fill={b.own ? "#7dd3fc" : "#e2e8f0"}>
            {b.lives}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Crown above the King of the Hill planet (DDR-005 §2). */
export function HillMarker({ point, scale }: { point: { x: number; y: number; radius: number }; scale: number }) {
  return (
    <g class="hill-marker" style={{ pointerEvents: "none" }} transform={`translate(${point.x}, ${point.y - point.radius - 10}) scale(${scale})`}>
      <text x={0} y={0} text-anchor="middle" font-size="16" fill="#facc15" stroke="rgba(15, 23, 42, 0.9)" stroke-width="0.8">
        ♛
      </text>
    </g>
  );
}

/**
 * While a card is dragged (or waits for a planet target): a ring around every planet it may land
 * on, the other planets dimmed (SPEC §3.8.1).
 */
export function CardDropHighlights({
  points,
  valid,
}: {
  points: Readonly<Record<string, { x: number; y: number; radius: number }>>;
  valid: ReadonlySet<string>;
}) {
  return (
    <g class="card-drop-highlights" style={{ pointerEvents: "none" }}>
      {Object.entries(points).map(([id, p]) =>
        valid.has(id) ? (
          <circle key={id} data-drop-target={id} cx={p.x} cy={p.y} r={p.radius + 7} fill="none" stroke="#4ade80" stroke-width={3} stroke-dasharray="6,4" opacity={0.9} />
        ) : (
          <circle key={id} cx={p.x} cy={p.y} r={p.radius + 3} fill="rgba(2, 6, 14, 0.6)" />
        )
      )}
    </g>
  );
}

