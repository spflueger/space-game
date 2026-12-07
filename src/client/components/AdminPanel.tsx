import { useState, useEffect } from "preact/hooks";

interface AdminPanelProps {
  config: Record<string, any> | null;
  revealAll: boolean;
  devMode?: boolean;
  readOnly?: boolean;
  onToggleFog: () => void;
  onRestart: (newConfig: Record<string, any>) => Promise<{ ok: boolean; details?: any[]; error?: string }>;
}

export function configToFormData(config: Record<string, any> | null): Record<string, any> {
  if (!config) return {};
  return {
    seed: config.seed ?? 1,
    playerCount: config.playerCount ?? 2,
    planetCount: config.planetCount ?? 12,
    distribution: config.distribution ?? "scatter",
    extraRoutes: config.extraRoutes ?? 0.3,
    routeDistance: config.routeDistance ?? 1,
    roundDurationSeconds: config.roundDurationSeconds ?? 60,
    maxRounds: config.maxRounds ?? 30,
    startingForces: config.startingForces ?? 10,
    neutralForces: config.neutralForces ?? 5,
    neutralDistribution: config.neutralDistribution ?? "uniform",
    neutralForcesMin: config.neutralForcesMin ?? 3,
    neutralForcesMax: config.neutralForcesMax ?? 7,
    neutralDistanceFocus: config.neutralDistanceFocus ?? "center",
    neutralJitter: config.neutralJitter ?? 1,
    passiveProduction: config.passiveProduction ?? 1,
    generateBonus: config.generateBonus ?? 2,
    actionsPerPlanet: config.actionsPerPlanet ?? 1,
    scanRadius: config.scanRadius ?? 1,
    scanDuration: config.scanDuration ?? 2,
    fogHidesOwnership: config.fogHidesOwnership ?? true,
  };
}

export function syncFormDataWithConfig(
  currentFormData: Record<string, any>,
  newConfig: Record<string, any> | null,
  dirtyFields: Set<string>,
  readOnly: boolean = false
): Record<string, any> {
  const fresh = configToFormData(newConfig);
  if (readOnly || dirtyFields.size === 0) {
    return fresh;
  }
  const result: Record<string, any> = { ...fresh };
  for (const field of dirtyFields) {
    if (field in currentFormData) {
      result[field] = currentFormData[field];
    }
  }
  return result;
}

export function AdminPanel({
  config,
  revealAll,
  devMode = false,
  readOnly = false,
  onToggleFog,
  onRestart,
}: AdminPanelProps) {
  const [formData, setFormData] = useState<Record<string, any>>(() => configToFormData(config));
  const [dirtyFields, setDirtyFields] = useState<Set<string>>(new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (config) {
      setFormData((prev) => syncFormDataWithConfig(prev, config, dirtyFields, readOnly));
    }
  }, [config, readOnly]);

  const handleChange = (e: Event) => {
    const target = e.target as HTMLInputElement | HTMLSelectElement;
    const name = target.name;
    const type = target.type;
    let val: any = target.value;

    if (type === "number") {
      val = val === "" ? "" : Number(val);
    } else if (name === "fogHidesOwnership") {
      val = val === "true";
    }
    setDirtyFields((prev) => new Set(prev).add(name));
    setFormData((prev) => ({ ...prev, [name]: val }));
  };

  const handleRerollSeed = () => {
    setDirtyFields((prev) => new Set(prev).add("seed"));
    setFormData((prev) => ({
      ...prev,
      seed: Math.floor(Math.random() * 1000000) + 1,
    }));
  };

  const handleRevert = () => {
    setDirtyFields(new Set());
    setErrorMessage(null);
    setFormData(configToFormData(config));
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedConfig: Record<string, any> = {
      seed: Number(formData.seed) || 1,
      playerCount: Number(formData.playerCount) || 2,
      planetCount: Number(formData.planetCount) || 12,
      distribution: formData.distribution || "scatter",
      extraRoutes: Number(formData.extraRoutes) ?? 0.3,
      routeDistance: Number(formData.routeDistance) ?? 1,
      roundDurationSeconds: Number(formData.roundDurationSeconds) ?? 60,
      maxRounds: Number(formData.maxRounds) ?? 30,
      startingForces: Number(formData.startingForces) ?? 10,
      neutralForces: Number(formData.neutralForces) ?? 5,
      neutralDistribution: formData.neutralDistribution || "uniform",
      neutralForcesMin: Number(formData.neutralForcesMin) ?? 3,
      neutralForcesMax: Number(formData.neutralForcesMax) ?? 7,
      neutralDistanceFocus: formData.neutralDistanceFocus || "center",
      neutralJitter: Number(formData.neutralJitter) ?? 1,
      passiveProduction: Number(formData.passiveProduction) ?? 1,
      generateBonus: Number(formData.generateBonus) ?? 2,
      actionsPerPlanet: Number(formData.actionsPerPlanet) ?? 1,
      scanRadius: Number(formData.scanRadius) ?? 1,
      scanDuration: Number(formData.scanDuration) ?? 2,
      fogHidesOwnership: formData.fogHidesOwnership !== false,
    };

    const res = await onRestart(parsedConfig);
    if (!res.ok) {
      if (Array.isArray(res.details) && res.details.length > 0) {
        const formatted = res.details.map((d: any) => `• ${d.message || d.field}`).join("\n");
        setErrorMessage(`Invalid game config:\n${formatted}`);
      } else {
        setErrorMessage(res.error || "Failed to restart game");
      }
    } else {
      setDirtyFields(new Set());
    }
  };

  return (
    <div class="panel" id="admin-panel">
      <details>
        <summary>🛠️ Dev / Admin Panel</summary>
        <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", gap: "8px" }}>
            {devMode && (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={onToggleFog}
              >
                {revealAll ? "👁️ Toggle Fog (On)" : "👁️ Toggle Fog (Off)"}
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                style={devMode ? undefined : { flex: 1 }}
                onClick={handleRerollSeed}
              >
                🎲 Reroll Seed
              </button>
            )}
          </div>

          <hr style={{ border: 0, borderTop: "1px solid #30363d", margin: "4px 0" }} />

          <form onSubmit={handleSubmit}>
            <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
            <div class="admin-form-group" title="Seed for deterministic map generation and combat dice rolls.">
              <label htmlFor="cfg-seed">Seed</label>
              <input
                type="number"
                id="cfg-seed"
                name="seed"
                value={formData.seed ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Number of players in the game (2 to 4).">
              <label htmlFor="cfg-playerCount">Players (2–4)</label>
              <input
                type="number"
                id="cfg-playerCount"
                name="playerCount"
                min="2"
                max="4"
                value={formData.playerCount ?? 2}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Total planets in the universe. Must be divisible by player count.">
              <label htmlFor="cfg-planetCount">Planets</label>
              <input
                type="number"
                id="cfg-planetCount"
                name="planetCount"
                min="4"
                max="40"
                value={formData.planetCount ?? 12}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Placement algorithm: 'scatter' (Poisson disk) or 'ring' (concentric rings).">
              <label htmlFor="cfg-distribution">Distribution</label>
              <select
                id="cfg-distribution"
                name="distribution"
                value={formData.distribution ?? "scatter"}
                onChange={handleChange}
              >
                <option value="scatter">scatter (best-candidate Poisson)</option>
                <option value="ring">ring (concentric circular)</option>
              </select>
            </div>
            <div class="admin-form-group" title="Proportion of extra routes added beyond the minimal connecting backbone (0.0 to 1.0).">
              <label htmlFor="cfg-extraRoutes">Extra Routes</label>
              <input
                type="number"
                id="cfg-extraRoutes"
                name="extraRoutes"
                min="0"
                max="1"
                step="0.05"
                value={formData.extraRoutes ?? 0.3}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Rounds required for fleets to travel across a route (1 in v1).">
              <label htmlFor="cfg-routeDistance">Route Distance</label>
              <input
                type="number"
                id="cfg-routeDistance"
                name="routeDistance"
                min="1"
                max="5"
                value={formData.routeDistance ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Duration of each round's planning phase in seconds.">
              <label htmlFor="cfg-roundDurationSeconds">Round Time (s)</label>
              <input
                type="number"
                id="cfg-roundDurationSeconds"
                name="roundDurationSeconds"
                min="5"
                max="300"
                value={formData.roundDurationSeconds ?? 60}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Maximum number of rounds before the game ends in victory or draw.">
              <label htmlFor="cfg-maxRounds">Max Rounds</label>
              <input
                type="number"
                id="cfg-maxRounds"
                name="maxRounds"
                min="5"
                max="100"
                value={formData.maxRounds ?? 30}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Forces stationed on each player's home planet at the start of the game.">
              <label htmlFor="cfg-startingForces">Starting Forces</label>
              <input
                type="number"
                id="cfg-startingForces"
                name="startingForces"
                min="1"
                value={formData.startingForces ?? 10}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Default neutral forces for uniform distribution (>= 0).">
              <label htmlFor="cfg-neutralForces">Neutral Base</label>
              <input
                type="number"
                id="cfg-neutralForces"
                name="neutralForces"
                min="0"
                value={formData.neutralForces ?? 5}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Strategy for neutral planet garrisons: 'uniform', 'random', or 'distance'-scaled.">
              <label htmlFor="cfg-neutralDistribution">Neutral Mode</label>
              <select
                id="cfg-neutralDistribution"
                name="neutralDistribution"
                value={formData.neutralDistribution ?? "uniform"}
                onChange={handleChange}
              >
                <option value="uniform">uniform (constant neutralForces)</option>
                <option value="random">random (uniform min-max draw)</option>
                <option value="distance">distance (distance-interpolated)</option>
              </select>
            </div>
            <div class="admin-form-group" title="Minimum neutral forces for random or distance-scaled distribution (>= 0).">
              <label htmlFor="cfg-neutralForcesMin">Neutral Min</label>
              <input
                type="number"
                id="cfg-neutralForcesMin"
                name="neutralForcesMin"
                min="0"
                value={formData.neutralForcesMin ?? 3}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Maximum neutral forces for random or distance-scaled distribution (>= min).">
              <label htmlFor="cfg-neutralForcesMax">Neutral Max</label>
              <input
                type="number"
                id="cfg-neutralForcesMax"
                name="neutralForcesMax"
                min="0"
                value={formData.neutralForcesMax ?? 7}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="For distance-scaled distribution: 'center' (core/central planets are stronger) or 'home' (planets further from home are stronger).">
              <label htmlFor="cfg-neutralDistanceFocus">Distance Focus</label>
              <select
                id="cfg-neutralDistanceFocus"
                name="neutralDistanceFocus"
                value={formData.neutralDistanceFocus ?? "center"}
                onChange={handleChange}
              >
                <option value="center">center (closer to core = stronger)</option>
                <option value="home">home (further from home = stronger)</option>
              </select>
            </div>
            <div class="admin-form-group" title="Maximum random variation (+/-) applied on top of distance-scaled neutral garrisons (>= 0).">
              <label htmlFor="cfg-neutralJitter">Distance Jitter (±)</label>
              <input
                type="number"
                id="cfg-neutralJitter"
                name="neutralJitter"
                min="0"
                value={formData.neutralJitter ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Units produced automatically by each controlled planet every round.">
              <label htmlFor="cfg-passiveProduction">Passive Prod</label>
              <input
                type="number"
                id="cfg-passiveProduction"
                name="passiveProduction"
                min="0"
                value={formData.passiveProduction ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Extra units produced when spending a budget point on a GENERATE action.">
              <label htmlFor="cfg-generateBonus">Generate Bonus</label>
              <input
                type="number"
                id="cfg-generateBonus"
                name="generateBonus"
                min="0"
                value={formData.generateBonus ?? 2}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Action budget granted per controlled planet each round.">
              <label htmlFor="cfg-actionsPerPlanet">Actions / Planet</label>
              <input
                type="number"
                id="cfg-actionsPerPlanet"
                name="actionsPerPlanet"
                min="1"
                value={formData.actionsPerPlanet ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Hop distance revealed across adjacent routes by a SCAN action.">
              <label htmlFor="cfg-scanRadius">Scan Radius</label>
              <input
                type="number"
                id="cfg-scanRadius"
                name="scanRadius"
                min="1"
                value={formData.scanRadius ?? 1}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="Number of rounds that scan and combat intel remains active before locking again (>= 1).">
              <label htmlFor="cfg-scanDuration">Scan Duration</label>
              <input
                type="number"
                id="cfg-scanDuration"
                name="scanDuration"
                min="1"
                value={formData.scanDuration ?? 2}
                onInput={handleChange}
                required
              />
            </div>
            <div class="admin-form-group" title="When enabled, unscanned/unattacked enemy planets hide their true owner under fog.">
              <label htmlFor="cfg-fogHidesOwnership">Hide Enemy Owners</label>
              <select
                id="cfg-fogHidesOwnership"
                name="fogHidesOwnership"
                value={String(formData.fogHidesOwnership ?? true)}
                onChange={handleChange}
              >
                <option value="true">true (fog hides owners)</option>
                <option value="false">false (public owners)</option>
              </select>
            </div>
            </fieldset>

            {errorMessage && (
              <div
                id="admin-error"
                style={{
                  color: "#f85149",
                  fontSize: "11px",
                  marginTop: "6px",
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.4,
                }}
              >
                {errorMessage}
              </div>
            )}

            {readOnly ? (
              <div
                style={{
                  color: "#94a3b8",
                  fontSize: "12px",
                  textAlign: "center",
                  marginTop: "10px",
                  padding: "8px",
                  background: "rgba(255, 255, 255, 0.04)",
                  borderRadius: "4px",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                🔒 Parameters configured by Room Host
              </div>
            ) : (
              <>
                <button type="submit" class="btn btn-warning btn-sm" style={{ width: "100%", marginTop: "8px" }}>
                  🔄 Apply Parameters
                </button>
                {dirtyFields.size > 0 && (
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    style={{ width: "100%", marginTop: "4px" }}
                    onClick={handleRevert}
                  >
                    ↩️ Discard Changes
                  </button>
                )}
              </>
            )}
          </form>
        </div>
      </details>
    </div>
  );
}
