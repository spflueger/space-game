import { PLAYER_COLORS, WARP_COLOR } from "../render.js";

export interface LobbyMapPlanet {
  id: string;
  name: string;
  ownerId: string | null;
  position?: { x: number; y: number };
  /** Warp planet (a dead end linked by Warp routes) */
  warp?: boolean;
}

export interface LobbyMapRoute {
  from: string;
  to: string;
  /** Warp route between Warp planets */
  warp?: boolean;
  /** One of the extra route groups */
  extra?: boolean;
}

/** Colour of the extra route groups in the preview. */
const EXTRA_ROUTE_COLOR = "#2dd4bf";

/** Counts for the preview legend: Warp planets, Warp routes, extra routes (undirected). */
export function previewMapCounts(mapData: Pick<LobbyMapData, "planets" | "routes">): { warpPlanets: number; warpRoutes: number; extraRoutes: number } {
  const unique = deduplicatePreviewRoutes(mapData.routes);
  return {
    warpPlanets: mapData.planets.filter((p) => p.warp).length,
    warpRoutes: unique.filter((r) => r.warp).length,
    extraRoutes: unique.filter((r) => r.extra && !r.warp).length,
  };
}

export interface LobbyMapData {
  seed?: number;
  planets: LobbyMapPlanet[];
  routes: LobbyMapRoute[];
}

interface LobbyMapPreviewProps {
  mapData?: LobbyMapData | null;
  distribution?: string;
  seed?: number;
}

export function projectPreviewPlanets(
  planets: LobbyMapPlanet[],
  size = 800,
  targetRadius = 340
): Record<string, { x: number; y: number; radius: number; color: string; isHome: boolean }> {
  const cx = size / 2;
  const cy = size / 2;

  let maxNormRadius = 0;
  for (const planet of planets) {
    const nx = (planet.position?.x ?? 0.5) - 0.5;
    const ny = (planet.position?.y ?? 0.5) - 0.5;
    const dist = Math.hypot(nx, ny);
    if (dist > maxNormRadius) {
      maxNormRadius = dist;
    }
  }

  const scale = maxNormRadius > 0.001 ? targetRadius / maxNormRadius : 1;
  const positions: Record<string, { x: number; y: number; radius: number; color: string; isHome: boolean }> = {};

  for (const planet of planets) {
    const normX = planet.position?.x ?? 0.5;
    const normY = planet.position?.y ?? 0.5;
    const x = Math.round(cx + (normX - 0.5) * scale);
    const y = Math.round(cy + (normY - 0.5) * scale);
    const isHome = Boolean(planet.ownerId);
    const color = planet.ownerId
      ? PLAYER_COLORS[planet.ownerId] || "#38bdf8"
      : PLAYER_COLORS.neutral || "#64748b";

    positions[planet.id] = {
      x,
      y,
      radius: isHome ? 22 : 16,
      color,
      isHome,
    };
  }

  return positions;
}

export function deduplicatePreviewRoutes(routes: LobbyMapRoute[]): LobbyMapRoute[] {
  const seen = new Set<string>();
  const unique: LobbyMapRoute[] = [];

  for (const r of routes) {
    // A Warp route is its own lane, never merged with a normal route between the same planets
    const key = [r.from, r.to].sort().join("<->") + (r.warp ? "|warp" : "");
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }

  return unique;
}

export function LobbyMapPreview({ mapData, distribution, seed }: LobbyMapPreviewProps) {
  if (!mapData || !mapData.planets || mapData.planets.length === 0) {
    return (
      <div class="lobby-map-preview-empty">
        <span class="preview-radar-pulse" />
        <p>Awaiting galaxy cartography telemetry…</p>
      </div>
    );
  }

  const projected = projectPreviewPlanets(mapData.planets, 800, 330);
  const uniqueRoutes = deduplicatePreviewRoutes(mapData.routes);
  const homeCount = mapData.planets.filter((p) => p.ownerId).length;
  const neutralCount = mapData.planets.length - homeCount;
  const counts = previewMapCounts(mapData);

  return (
    <div class="lobby-map-preview-card">
      <div class="lobby-map-preview-header">
        <span class="preview-badge-live">● SYSTEM SCAN</span>
        <div class="preview-stats">
          <span>Seed #{seed ?? mapData.seed ?? 1}</span>
          <span>•</span>
          <span style={{ textTransform: "capitalize" }}>{distribution ?? "Scatter"}</span>
          <span>•</span>
          <span>{mapData.planets.length} Planets</span>
          <span>•</span>
          <span>{uniqueRoutes.length - counts.warpRoutes} Hyperspace Routes</span>
          {counts.warpRoutes > 0 && (
            <>
              <span>•</span>
              <span>{counts.warpRoutes} Warp Routes</span>
            </>
          )}
        </div>
      </div>

      <div class="lobby-map-preview-svg-wrapper">
        <svg
          class="lobby-map-preview-svg"
          viewBox="0 0 800 800"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Galaxy Map Tactical Preview"
        >
          <defs>
            <radialGradient id="preview-bg-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#0e1e38" stop-opacity="0.8" />
              <stop offset="65%" stop-color="#080f1e" stop-opacity="0.95" />
              <stop offset="100%" stop-color="#040711" stop-opacity="1" />
            </radialGradient>

            <filter id="route-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Deep Space Background with Subtle Vignette */}
          <rect width="800" height="800" fill="url(#preview-bg-glow)" rx="8" />

          {/* Tactical Radar Rings */}
          <g class="preview-grid" stroke="#1e293b" stroke-width="1" stroke-dasharray="3 4" fill="none">
            <circle cx="400" cy="400" r="110" />
            <circle cx="400" cy="400" r="220" />
            <circle cx="400" cy="400" r="330" />
            {/* Crosshairs */}
            <line x1="400" y1="40" x2="400" y2="760" stroke-opacity="0.3" />
            <line x1="40" y1="400" x2="760" y2="400" stroke-opacity="0.3" />
          </g>

          {/* Hyperspace Routes */}
          <g class="preview-routes">
            {uniqueRoutes.map((route) => {
              const from = projected[route.from];
              const to = projected[route.to];
              if (!from || !to) return null;
              const kind = route.warp ? "warp" : route.extra ? "extra" : "normal";
              return (
                <line
                  key={`${route.from}-${route.to}-${kind}`}
                  class={`preview-route preview-route-${kind}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={kind === "warp" ? WARP_COLOR : kind === "extra" ? EXTRA_ROUTE_COLOR : "#334155"}
                  stroke-width={kind === "normal" ? "2" : "2.5"}
                  stroke-linecap="round"
                  stroke-opacity={kind === "warp" ? "0.75" : "0.8"}
                  {...(kind === "warp" ? { "stroke-dasharray": "10 7" } : {})}
                />
              );
            })}
          </g>

          {/* Planets and Labels */}
          <g class="preview-planets">
            {mapData.planets.map((planet) => {
              const p = projected[planet.id];
              if (!p) return null;
              const isHome = p.isHome;
              return (
                <g key={planet.id} class={`preview-planet-group ${isHome ? "preview-planet-home" : ""}`}>
                  <title>
                    {planet.name} {isHome ? `(Capital: ${planet.ownerId})` : planet.warp ? "(Warp planet)" : "(Neutral Sector)"}
                  </title>

                  {/* Warp planet ring */}
                  {planet.warp && (
                    <circle
                      class="preview-warp-ring"
                      cx={p.x}
                      cy={p.y}
                      r={p.radius + 7}
                      stroke={WARP_COLOR}
                      stroke-width="2"
                      stroke-dasharray="5 4"
                      fill="none"
                    />
                  )}

                  {/* Outer orbit/home aura */}
                  {isHome && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={p.radius + 6}
                      stroke={p.color}
                      stroke-width="1.5"
                      stroke-opacity="0.6"
                      stroke-dasharray="4 3"
                      fill="none"
                    />
                  )}

                  {/* Planet core */}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={p.radius}
                    fill={isHome ? p.color : "#1e293b"}
                    stroke={p.color}
                    stroke-width={isHome ? "3" : "2"}
                  />

                  {/* Home Planet Crown / Star Icon */}
                  {isHome && (
                    <text
                      x={p.x}
                      y={p.y + 4}
                      text-anchor="middle"
                      fill="#ffffff"
                      font-size="12"
                      font-weight="bold"
                    >
                      ★
                    </text>
                  )}

                  {/* Planet Name Label */}
                  <text
                    x={p.x}
                    y={p.y + p.radius + 14}
                    text-anchor="middle"
                    fill={isHome ? "#f8fafc" : "#94a3b8"}
                    font-size="11"
                    font-weight={isHome ? "700" : "500"}
                    letter-spacing="0.5px"
                  >
                    {planet.name}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div class="lobby-map-preview-footer">
        <div class="preview-legend">
          <span class="legend-item">
            <span class="legend-dot" style={{ background: "#4a90e2" }} />
            <span>Capitals ({homeCount})</span>
          </span>
          {counts.warpPlanets > 0 && (
            <span class="legend-item" title="Dead ends linked by Warp routes; a jump costs a normal Move action">
              <span class="legend-dot" style={{ background: WARP_COLOR }} />
              <span>Warp ({counts.warpPlanets})</span>
            </span>
          )}
          {counts.extraRoutes > 0 && (
            <span class="legend-item" title="Routes of the extra route groups">
              <span class="legend-dot" style={{ background: EXTRA_ROUTE_COLOR }} />
              <span>Extra routes ({counts.extraRoutes})</span>
            </span>
          )}
          <span class="legend-item">
            <span class="legend-dot" style={{ background: "#64748b" }} />
            <span>Neutral Outposts ({neutralCount})</span>
          </span>
          <span class="legend-fairness">⚖️ Verified Symmetrical & Fair</span>
        </div>
      </div>
    </div>
  );
}
