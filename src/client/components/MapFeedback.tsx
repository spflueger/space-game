import type { OrderArrowKind, OrderMarkers, PlanetPoint, RoundReplay, ReplayResult, SiegeMarker } from "../feedback.js";
import { REPLAY_TIMING, shipLaunchDelays, isArrowExpanded, compactArrowLabel, type ArrowExpandMode } from "../feedback.js";

/** Diameter (map units) of a −/+/× touch target, before scaling. */
export const MARKER_BUTTON_HIT_DIAMETER = 34;

/**
 * On-map feedback layers (demo branch `demo/round-feedback`). Both live inside the camera world
 * group, so they pan and zoom with the map, and ignore the pointer so planets stay clickable.
 * `scale` counter-scales labels so they stay legible on small screens and when zoomed out.
 */

const ATTACK_COLOR = "#fb923c";
const REINFORCE_COLOR = "#22d3ee";
const RETREAT_COLOR = "#f59e0b";

function arrowColor(kind: OrderArrowKind): string {
  return kind === "attack" ? ATTACK_COLOR : kind === "retreat" ? RETREAT_COLOR : REINFORCE_COLOR;
}

function arrowIcon(kind: OrderArrowKind): string {
  return kind === "attack" ? "⚔" : kind === "retreat" ? "↩" : "🛡";
}

function textWidth(text: string, pxPerChar: number): number {
  // Emoji and symbols are wider than letters; a rough estimate is enough for a pill background
  return [...text].length * pxPerChar;
}

interface PlannedOrderMarkersProps {
  markers: OrderMarkers;
  scale: number;
  /** +1 / −1 unit on a queued send route */
  onAdjust: (fromId: string, toId: string, delta: 1 | -1, evt: MouseEvent) => void;
  /** Remove every queued send on the route, or the queued retreat for a retreat arrow */
  onRemove: (fromId: string, toId: string, evt: MouseEvent, kind: OrderArrowKind) => void;
  /** all: every arrow expanded; single: compact, one expanded at a time; readOnly: no controls */
  mode: ArrowExpandMode;
  /** The arrow the player expanded in `single` mode */
  expandedKey: string | null;
  /** Tap on a compact number (key) or on ✓ (null) */
  onToggleExpand: (arrowKey: string | null, evt: MouseEvent) => void;
  /** Smallest scale of the controls, so they stay finger-sized on touch screens (0 = none) */
  controlScale: number;
}

/** Pill height and font size (map units, before the counter-scale) of the planned-order labels. */
const PILL_H = 32;
const BUTTON_R = 12;

function stop(evt: Event) {
  evt.stopPropagation();
}

interface MarkerButtonProps {
  x: number;
  y: number;
  label: string;
  title: string;
  kind: "step" | "remove" | "done";
  enabled: boolean;
  onActivate: (evt: MouseEvent) => void;
}

function MarkerButton({ x, y, label, title, kind, enabled, onActivate }: MarkerButtonProps) {
  return (
    <g
      class={`planned-btn planned-btn-${kind} ${enabled ? "" : "planned-btn-disabled"}`}
      transform={`translate(${x}, ${y})`}
      onPointerDown={stop}
      onClick={(e) => {
        e.stopPropagation();
        if (enabled) onActivate(e);
      }}
    >
      <title>{title}</title>
      {/* Larger invisible touch target */}
      <circle r={BUTTON_R + 5} fill="rgba(0,0,0,0.001)" />
      <circle class="planned-btn-bg" r={BUTTON_R} />
      <text class="planned-btn-label" y={1}>
        {label}
      </text>
    </g>
  );
}

/** Radius (map units, before the counter-scale) of a compact arrow's number disc. */
export const COMPACT_R = 13;

/**
 * Deep Space (DDR-010 §7): "⚔−N" next to an arrow's label, the defenders the Assault queued on
 * this send's fleet destroys before its battle. Drawn in the label's scaled frame.
 */
function AssaultChip({ n, x, y }: { n: number; x: number; y: number }) {
  const text = `⚔−${n}`;
  const w = textWidth(text, 7) + 10;
  return (
    <g class="planned-assault-chip" style={{ pointerEvents: "none" }}>
      <rect x={x} y={y - 8} width={w} height={16} rx={8} />
      <text x={x + w / 2} y={y + 0.5}>
        {text}
      </text>
    </g>
  );
}

/**
 * Arrows for queued sends and badges for Generate and Scan (T95). An arrow is compact by default:
 * a thin line with its units in a small disc in the middle. Tapping the disc expands it to the
 * pill with − / + to change the units, × to remove and ✓ to fold it again.
 */
export function PlannedOrderMarkers({
  markers,
  scale,
  onAdjust,
  onRemove,
  mode,
  expandedKey,
  onToggleExpand,
  controlScale,
}: PlannedOrderMarkersProps) {
  if (markers.arrows.length === 0 && markers.badges.length === 0) return null;
  const lineScale = Math.min(scale, 1.6);
  // Expanded arrows last, so their buttons lie above the compact numbers of other arrows
  const arrows = [...markers.arrows].sort(
    (a, b) => Number(isArrowExpanded(a.key, mode, expandedKey)) - Number(isArrowExpanded(b.key, mode, expandedKey))
  );
  return (
    <g class="planned-orders">
      {arrows.map((a) => {
        const color = arrowColor(a.kind);
        const angle = (Math.atan2(a.y2 - a.y1, a.x2 - a.x1) * 180) / Math.PI;
        const expanded = isArrowExpanded(a.key, mode, expandedKey);
        const line = (
          <g style={{ pointerEvents: "none" }}>
            {expanded && (
              <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke={color} stroke-width={9 * lineScale} opacity="0.18" stroke-linecap="round" />
            )}
            <line class={`planned-arrow-line ${a.kind === "retreat" ? "planned-arrow-retreat" : ""}`} x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke={color} stroke-width={(expanded ? 3.2 : 2.2) * lineScale} stroke-linecap="round" />
            <g transform={`translate(${a.x2}, ${a.y2}) rotate(${angle}) scale(${lineScale * (expanded ? 1.7 : 1.3)})`}>
              <path d="M2,0 L-8,-5.5 L-5,0 L-8,5.5 Z" fill={color} />
            </g>
          </g>
        );

        if (!expanded) {
          const text = compactArrowLabel(a.kind, a.forces);
          const r = Math.max(COMPACT_R, textWidth(text, 6.5) / 2 + 6);
          const tappable = mode !== "readOnly";
          return (
            <g key={a.key} class={`planned-arrow planned-${a.kind} planned-compact`}>
              {line}
              <g
                transform={`translate(${a.labelX}, ${a.labelY}) scale(${tappable ? Math.max(scale, controlScale) : scale})`}
                class={tappable ? "planned-compact-tap" : ""}
                data-card-target={a.cardTarget}
                style={{ pointerEvents: tappable ? "all" : "none" }}
                onPointerDown={tappable ? stop : undefined}
                onClick={tappable ? (e) => onToggleExpand(a.key, e) : undefined}
              >
                {tappable && <title>Tap to change or remove this order</title>}
                {tappable && <circle r={r + 6} fill="rgba(0,0,0,0.001)" />}
                <circle r={r} class="planned-compact-disc" stroke={color} />
                <text class="planned-compact-text" y={1}>
                  {text}
                </text>
                {(a.assault ?? 0) > 0 && <AssaultChip n={a.assault!} x={r - 3} y={-r + 2} />}
              </g>
            </g>
          );
        }

        const label = `${arrowIcon(a.kind)} ${a.forces}`;
        const textW = textWidth(label, 12.5);
        // A retreat always takes every landed unit: no −/+, only the ×
        const steppable = a.kind !== "retreat";
        // Pill: [−] label [+], with × on the upper right and, when folding is possible, ✓ on the upper left
        const w = steppable ? textW + 2 * (BUTTON_R * 2 + 6) + 4 : textW + 20;
        const stepX = w / 2 - BUTTON_R - 4;
        const pillScale = Math.max(scale, controlScale);
        return (
          <g key={a.key} class={`planned-arrow planned-${a.kind}`}>
            {line}
            <g transform={`translate(${a.labelX}, ${a.labelY}) scale(${pillScale})`}>
              <rect x={-w / 2} y={-PILL_H / 2} width={w} height={PILL_H} rx={PILL_H / 2} class="planned-pill" stroke={color} style={{ pointerEvents: "none" }} />
              <text class="planned-pill-text" y={1} style={{ pointerEvents: "none" }}>
                {label}
              </text>
              {(a.assault ?? 0) > 0 && <AssaultChip n={a.assault!} x={-w / 2 + 14} y={-PILL_H / 2 - 8} />}
              {steppable && (
                <>
                  <MarkerButton
                    x={-stepX}
                    y={0}
                    label="−"
                    title="One unit less"
                    kind="step"
                    enabled={a.canDecrease}
                    onActivate={(e) => onAdjust(a.fromId, a.toId, -1, e)}
                  />
                  <MarkerButton
                    x={stepX}
                    y={0}
                    label="+"
                    title="One unit more"
                    kind="step"
                    enabled={a.canIncrease}
                    onActivate={(e) => onAdjust(a.fromId, a.toId, 1, e)}
                  />
                </>
              )}
              <MarkerButton
                x={w / 2 + 2}
                y={-PILL_H / 2 - 4}
                label="×"
                title={a.kind === "retreat" ? "Cancel this retreat" : "Remove this order"}
                kind="remove"
                enabled
                onActivate={(e) => onRemove(a.fromId, a.toId, e, a.kind)}
              />
              {mode === "single" && (
                <MarkerButton
                  x={-w / 2 - 2}
                  y={-PILL_H / 2 - 4}
                  label="✓"
                  title="Done: fold this order back to its number"
                  kind="done"
                  enabled
                  onActivate={(e) => onToggleExpand(null, e)}
                />
              )}
            </g>
          </g>
        );
      })}
      {markers.badges.map((b) => {
        const label = b.kind === "generate" ? `🏭${b.label}` : "📡";
        const w = b.kind === "generate" ? textWidth(label, 12.5) + 16 : PILL_H + 4;
        return (
          <g
            key={b.key}
            transform={`translate(${b.x}, ${b.y}) scale(${scale})`}
            class={`planned-badge planned-badge-${b.kind}`}
            style={{ pointerEvents: "none" }}
          >
            <rect x={-w / 2} y={-PILL_H / 2} width={w} height={PILL_H} rx={PILL_H / 2} class="planned-pill" />
            <text class="planned-pill-text" y={1}>
              {label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

interface RoundReplayLayerProps {
  replay: RoundReplay;
  points: Record<string, PlanetPoint>;
  scale: number;
}

function ms(n: number): string {
  return `${Math.round(n)}ms`;
}

function ResultLabel({ result, point, scale }: { result: ReplayResult; point: PlanetPoint; scale: number }) {
  const vsText = result.vs ? `${result.vs.prefix ? result.vs.prefix + " " : ""}${result.vs.name}` : "";
  const mainW = textWidth(result.text, 9) + (vsText ? textWidth(vsText, 6.4) + 6 : 0);
  const subW = result.sub ? textWidth(result.sub, 6.8) : 0;
  const w = Math.max(mainW, subW) + 20;
  const h = result.sub ? 34 : 22;
  // Stack labels above the planet, the first one closest
  const y = point.y - (point.radius + 10) - result.stack * (h + 4) * scale;
  return (
    <g transform={`translate(${point.x}, ${y}) scale(${scale})`}>
      <g
        class={`replay-result replay-tone-${result.tone}`}
        style={{ "--delay": ms(REPLAY_TIMING.actionMs), "--hold": ms(REPLAY_TIMING.resultMs) }}
      >
        <rect x={-w / 2} y={-h} width={w} height={h} rx={7} class="replay-result-bg" stroke={result.color} />
        <text class="replay-result-text" x={0} y={result.sub ? -h + 13 : -h / 2 + 0.5}>
          <tspan fill={result.color} class="replay-result-main">
            {result.text}
          </tspan>
          {result.vs && (
            <tspan fill={result.vs.color} class="replay-result-vs" dx="5">
              {vsText}
            </tspan>
          )}
        </text>
        {result.sub && (
          <text class="replay-result-sub" x={0} y={-8}>
            {result.sub}
          </text>
        )}
      </g>
    </g>
  );
}

/**
 * Round replay over the map: phase 1 (ships, clashes, scans, generators), then phase 2 (labels).
 * Pure CSS animations; `key` on the parent restarts them for a replay.
 */
export function RoundReplayLayer({ replay, points, scale }: RoundReplayLayerProps) {
  const s = Math.min(scale, 1.8);
  return (
    <g class="round-replay" style={{ pointerEvents: "none" }}>
      {replay.flights.map((f) => {
        const from = points[f.fromId];
        const to = points[f.toId];
        if (!from || !to) return null;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const fx = from.x + ux * from.radius;
        const fy = from.y + uy * from.radius;
        const tx = to.x - ux * to.radius * 0.6;
        const ty = to.y - uy * to.radius * 0.6;
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const delays = shipLaunchDelays(f.units);
        return (
          <g key={f.key} class={`replay-flight replay-${f.kind}`}>
            <line
              class="replay-route"
              x1={fx}
              y1={fy}
              x2={tx}
              y2={ty}
              stroke={f.color}
              stroke-width={3 * s}
              stroke-linecap="round"
              style={{ "--hold": ms(REPLAY_TIMING.actionMs) }}
            />
            {delays.map((d, i) => (
              <g
                key={i}
                class="replay-ship"
                style={{
                  "--fx": `${fx}px`,
                  "--fy": `${fy}px`,
                  "--tx": `${tx}px`,
                  "--ty": `${ty}px`,
                  "--angle": `${angle}deg`,
                  "--delay": ms(d),
                  "--flight": ms(REPLAY_TIMING.flightMs),
                }}
              >
                <path d="M6,0 L-5,-4 L-2.5,0 L-5,4 Z" fill={f.color} transform={`scale(${s})`} class="replay-ship-body" />
              </g>
            ))}
          </g>
        );
      })}

      {replay.effects.map((e) => {
        const p = points[e.planetId];
        if (!p) return null;
        if (e.kind === "clash") {
          return (
            <g key={e.key} transform={`translate(${p.x}, ${p.y})`} class="replay-effect replay-clash">
              {[0, 1, 2].map((i) => (
                <circle
                  key={i}
                  r={p.radius + 4}
                  fill="none"
                  stroke={i === 1 ? "#fde68a" : e.color}
                  stroke-width={2.5}
                  style={{ "--delay": ms(REPLAY_TIMING.flightMs + i * 180), "--hold": ms(REPLAY_TIMING.actionMs - REPLAY_TIMING.flightMs) }}
                />
              ))}
              <text class="replay-clash-icon" y={1} style={{ "--delay": ms(REPLAY_TIMING.flightMs) }}>
                💥
              </text>
            </g>
          );
        }
        if (e.kind === "scan") {
          return (
            <g key={e.key} transform={`translate(${p.x}, ${p.y})`} class="replay-effect replay-scan">
              {[0, 1].map((i) => (
                <circle key={i} r={p.radius} fill="none" stroke={e.color} stroke-width={2} style={{ "--delay": ms(200 + i * 700) }} />
              ))}
            </g>
          );
        }
        if (e.kind === "survey") {
          return (
            <g key={e.key} transform={`translate(${p.x}, ${p.y})`} class="replay-effect replay-survey">
              {[0, 1, 2].map((i) => (
                <circle key={i} r={p.radius} fill="none" stroke={e.color} stroke-width={1.6} stroke-dasharray="4 3" style={{ "--delay": ms(150 + i * 450) }} />
              ))}
            </g>
          );
        }
        if (e.kind === "generate") {
          return (
            <g key={e.key} transform={`translate(${p.x}, ${p.y})`} class="replay-effect replay-generate">
              <circle r={p.radius + 3} fill="none" stroke="#4ade80" stroke-width={2.5} />
              <text class="replay-generate-icon" y={-p.radius}>
                🏭
              </text>
            </g>
          );
        }
        return (
          <g key={e.key} transform={`translate(${p.x}, ${p.y})`} class="replay-effect replay-capture">
            <circle r={p.radius} fill="none" stroke={e.color} stroke-width={4} style={{ "--delay": ms(REPLAY_TIMING.actionMs) }} />
          </g>
        );
      })}

      {replay.skirmishes.map((sk) => {
        const from = points[sk.fromId];
        const to = points[sk.toId];
        const at = sk.atId ? points[sk.atId] : undefined;
        if (!at && (!from || !to)) return null;
        // Space skirmish (DDR-003 §10): a clash in the middle of the route, then its label there;
        // in deep space where the fleets met (DDR-010 §4.6)
        const mid = at ? { x: at.x, y: at.y, radius: 8 } : { x: (from!.x + to!.x) / 2, y: (from!.y + to!.y) / 2, radius: 8 };
        return (
          <g key={sk.key}>
            <g transform={`translate(${mid.x}, ${mid.y})`} class="replay-effect replay-clash replay-skirmish">
              {[0, 1, 2].map((i) => (
                <circle
                  key={i}
                  r={mid.radius + 4}
                  fill="none"
                  stroke={i === 1 ? "#fde68a" : sk.colors[i === 0 ? 0 : 1]}
                  stroke-width={2.5}
                  style={{ "--delay": ms(REPLAY_TIMING.flightMs / 2 + i * 180), "--hold": ms(REPLAY_TIMING.actionMs - REPLAY_TIMING.flightMs) }}
                />
              ))}
              <text class="replay-clash-icon" y={1} style={{ "--delay": ms(REPLAY_TIMING.flightMs / 2) }}>
                💥
              </text>
            </g>
            <ResultLabel result={sk.result} point={mid} scale={scale} />
          </g>
        );
      })}

      {replay.results.map((r) => {
        const p = points[r.planetId];
        return p ? <ResultLabel key={r.key} result={r} point={p} scale={scale} /> : null;
      })}
    </g>
  );
}

/**
 * Contested planets (DDR-003 §4): a dashed amber ring and a pill with the landed attacker units
 * per colour. Only planets the viewer may see as contested are passed in.
 */
export function SiegeMarkers({ markers, scale }: { markers: SiegeMarker[]; scale: number }) {
  if (markers.length === 0) return null;
  return (
    <g class="siege-markers" style={{ pointerEvents: "none" }}>
      {markers.map((m) => {
        const text = `⚔ ${m.landed.map((l) => l.units).join(" / ")}`;
        const w = textWidth(text, 8) + 14;
        const h = 16;
        return (
          <g key={m.planetId} class="siege-marker" data-planet={m.planetId}>
            <circle
              cx={m.x}
              cy={m.y}
              r={m.radius + 7}
              fill="none"
              stroke="#f59e0b"
              stroke-width={2}
              stroke-dasharray="5 4"
              opacity={0.9}
            />
            <g transform={`translate(${m.x}, ${m.y + m.radius + 14}) scale(${scale})`}>
              <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="rgba(15, 23, 42, 0.85)" stroke="#f59e0b" />
              <text x={-w / 2 + 7} y={4} font-size="11" font-weight="700" fill="#fbbf24">
                ⚔
                {m.landed.map((l, i) => (
                  <tspan key={l.playerId} fill={l.color}>
                    {i === 0 ? " " : " / "}
                    {l.units}
                  </tspan>
                ))}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}
