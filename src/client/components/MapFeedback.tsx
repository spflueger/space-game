import type { OrderMarkers, PlanetPoint, RoundReplay, ReplayResult } from "../feedback.js";
import { REPLAY_TIMING, shipLaunchDelays } from "../feedback.js";

/**
 * On-map feedback layers (demo branch `demo/round-feedback`). Both live inside the camera world
 * group, so they pan and zoom with the map, and ignore the pointer so planets stay clickable.
 * `scale` counter-scales labels so they stay legible on small screens and when zoomed out.
 */

const ATTACK_COLOR = "#fb923c";
const REINFORCE_COLOR = "#22d3ee";

function textWidth(text: string, pxPerChar: number): number {
  // Emoji and symbols are wider than letters; a rough estimate is enough for a pill background
  return [...text].length * pxPerChar;
}

interface PlannedOrderMarkersProps {
  markers: OrderMarkers;
  scale: number;
}

/** Arrows for queued sends (⚔ attack / 🛡 reinforce with units) and badges for Generate and Scan. */
export function PlannedOrderMarkers({ markers, scale }: PlannedOrderMarkersProps) {
  if (markers.arrows.length === 0 && markers.badges.length === 0) return null;
  return (
    <g class="planned-orders" style={{ pointerEvents: "none" }}>
      {markers.arrows.map((a) => {
        const color = a.kind === "attack" ? ATTACK_COLOR : REINFORCE_COLOR;
        const angle = (Math.atan2(a.y2 - a.y1, a.x2 - a.x1) * 180) / Math.PI;
        const label = `${a.kind === "attack" ? "⚔" : "🛡"} ${a.forces}`;
        const w = textWidth(label, 8) + 12;
        return (
          <g key={a.key} class={`planned-arrow planned-${a.kind}`}>
            <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke={color} stroke-width={6 * Math.min(scale, 1.6)} opacity="0.18" stroke-linecap="round" />
            <line class="planned-arrow-line" x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke={color} stroke-width={2.2 * Math.min(scale, 1.6)} stroke-linecap="round" />
            <g transform={`translate(${a.x2}, ${a.y2}) rotate(${angle}) scale(${Math.min(scale, 1.6)})`}>
              <path d="M2,0 L-8,-5.5 L-5,0 L-8,5.5 Z" fill={color} />
            </g>
            <g transform={`translate(${a.labelX}, ${a.labelY}) scale(${scale})`}>
              <rect x={-w / 2} y={-9} width={w} height={18} rx={9} class="planned-pill" stroke={color} />
              <text class="planned-pill-text" y={0.5}>
                {label}
              </text>
            </g>
          </g>
        );
      })}
      {markers.badges.map((b) => {
        const label = b.kind === "generate" ? `🏭${b.label}` : "📡";
        const w = b.kind === "generate" ? textWidth(label, 8) + 10 : 20;
        return (
          <g key={b.key} transform={`translate(${b.x}, ${b.y}) scale(${scale})`} class={`planned-badge planned-badge-${b.kind}`}>
            <rect x={-w / 2} y={-10} width={w} height={20} rx={10} class="planned-pill" />
            <text class="planned-pill-text" y={0.5}>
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
  const subW = result.sub ? textWidth(result.sub, 6.4) : 0;
  const w = Math.max(mainW, subW) + 18;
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

      {replay.results.map((r) => {
        const p = points[r.planetId];
        return p ? <ResultLabel key={r.key} result={r} point={p} scale={scale} /> : null;
      })}
    </g>
  );
}
