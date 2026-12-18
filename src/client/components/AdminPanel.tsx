import { useState, useEffect } from "preact/hooks";
import { NEW_RULES, SECTOR_BONUS_IDS, DEFAULT_CONFIG, EXPERIMENTAL_DEFAULTS, DEEP_SPACE_DEFAULTS } from "../../config.js";
import { SECTOR_BONUSES } from "../../engine/sectorBonus.js";
import { DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK } from "../../engine/cards.js";
import { DeckEditor } from "./DeckEditor.js";
import { battleOddsUrl } from "../oddsLink.js";
import {
  BUILT_IN_PRESETS,
  deleteCustomPreset,
  exportPresets,
  importPresets,
  loadCustomPresets,
  matchingPreset,
  saveCustomPreset,
  type PresetStorage,
  type SettingsPreset,
} from "../presets.js";

/** The host browser's storage for custom presets, or null when it is unavailable. */
function presetStorage(): PresetStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Visible "NEW" marker for the DDR-003 settings, so they are easy to find. */
function NewTag() {
  return <span class="cfg-new-tag">NEW</span>;
}

interface AdminPanelProps {
  config: Record<string, any> | null;
  revealAll: boolean;
  devMode?: boolean;
  readOnly?: boolean;
  onToggleFog: () => void;
  onRestart: (newConfig: Record<string, any>) => Promise<{ ok: boolean; details?: any[]; error?: string }>;
  /** "panel": folded "Dev / Admin Panel" box; "dashboard": the lobby's settings area, sections as cards with a jump bar */
  layout?: "panel" | "dashboard";
  /** Opens the card gallery (Command Deck section) */
  onShowCards?: () => void;
}

/** The hand size steps as the comma list of the form, e.g. "7, 10, 14, 19, 25" (DDR-008 §3). */
export function formatSteps(steps: unknown): string {
  return Array.isArray(steps) ? steps.join(", ") : typeof steps === "string" ? steps : "";
}

/** The comma list of the form as numbers; junk stays as NaN so the server names the field. */
export function parseSteps(text: unknown): number[] {
  if (Array.isArray(text)) return text.map(Number);
  return String(text ?? "")
    .split(/[,;\s]+/)
    .filter((t) => t !== "")
    .map(Number);
}

/** The experimental settings (DDR-008) at their defaults, as form values. */
export function experimentalFormDefaults(): Record<string, any> {
  return { ...EXPERIMENTAL_DEFAULTS, handSizeSteps: formatSteps(EXPERIMENTAL_DEFAULTS.handSizeSteps) };
}

/** Lobby limits of "Planets per player" (owner 2026-12-16); the total is this × the players. */
export const PLANETS_PER_PLAYER_MIN = 2;
export const PLANETS_PER_PLAYER_MAX = 20;

/**
 * The lobby sets planets per player (owner 2026-12-16): the config keeps `planetCount` (the total,
 * divisible by the players), the form shows `planetsPerPlayer` next to it. This derives the
 * per-player value from the total, e.g. after a preset or a host update.
 */
export function withPlanetsPerPlayer(form: Record<string, any>): Record<string, any> {
  const players = Number(form.playerCount) || 2;
  const total = Number(form.planetCount);
  return { ...form, planetsPerPlayer: total > 0 ? Math.max(1, Math.round(total / players)) : "" };
}

/**
 * A form edit of the players or of the planets per player: the total follows, the per-player value
 * stays (changing the players keeps the planets each player gets).
 */
export function applyPlanetEdit(form: Record<string, any>, name: "playerCount" | "planetsPerPlayer", value: number | ""): Record<string, any> {
  const next = { ...form, [name]: value };
  const players = Number(next.playerCount);
  const perPlayer = Number(next.planetsPerPlayer);
  if (Number.isInteger(players) && players >= 2 && players <= 4 && Number.isInteger(perPlayer) && perPlayer > 0) {
    next.planetCount = perPlayer * players;
  }
  return next;
}

/** Error text when the planets per player are out of the lobby's range, else null. */
export function planetsPerPlayerError(form: Record<string, any>): string | null {
  const n = Number(form.planetsPerPlayer);
  return Number.isInteger(n) && n >= PLANETS_PER_PLAYER_MIN && n <= PLANETS_PER_PLAYER_MAX
    ? null
    : `Planets per player must be a whole number from ${PLANETS_PER_PLAYER_MIN} to ${PLANETS_PER_PLAYER_MAX}`;
}

export function configToFormData(config: Record<string, any> | null): Record<string, any> {
  if (!config) return {};
  return withPlanetsPerPlayer({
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
    passiveProduction: config.passiveProduction ?? DEFAULT_CONFIG.passiveProduction,
    generateBonus: config.generateBonus ?? 2,
    actionsPerPlanet: config.actionsPerPlanet ?? 1,
    scanRadius: config.scanRadius ?? 1,
    scanDuration: config.scanDuration ?? 2,
    fogHidesOwnership: config.fogHidesOwnership ?? true,
    spectatorView: config.spectatorView ?? DEFAULT_CONFIG.spectatorView,
    combatModel: config.combatModel ?? NEW_RULES.combatModel,
    dieSides: config.dieSides ?? NEW_RULES.dieSides,
    exchangesPerRound: config.exchangesPerRound ?? NEW_RULES.exchangesPerRound,
    retreatHitChance: config.retreatHitChance ?? NEW_RULES.retreatHitChance,
    retreatCostsAction: config.retreatCostsAction ?? NEW_RULES.retreatCostsAction,
    conquestProductionDelayRounds: config.conquestProductionDelayRounds ?? NEW_RULES.conquestProductionDelayRounds,
    maxGeneratePerPlanet: config.maxGeneratePerPlanet ?? NEW_RULES.maxGeneratePerPlanet,
    productionTiming: config.productionTiming ?? NEW_RULES.productionTiming,
    autoGenerate: config.autoGenerate ?? NEW_RULES.autoGenerate,
    siegeBlocksPlanet: config.siegeBlocksPlanet ?? NEW_RULES.siegeBlocksPlanet,
    crossingFleets: config.crossingFleets ?? NEW_RULES.crossingFleets,
    // Game modes (DDR-004, DDR-005)
    cardMode: config.cardMode ?? NEW_RULES.cardMode,
    baseHandSize: config.baseHandSize ?? 5,
    maxHandSize: config.maxHandSize ?? 9,
    startingDeck: { ...(config.startingDeck ?? DEFAULT_STARTING_DECK) },
    marketDeck: { ...(config.marketDeck ?? DEFAULT_MARKET_DECK) },
    victoryCondition: config.victoryCondition ?? NEW_RULES.victoryCondition,
    hillStartForces: config.hillStartForces ?? 10,
    hillPointsToWin: config.hillPointsToWin ?? 10,
    actionBudgetMode: config.actionBudgetMode ?? NEW_RULES.actionBudgetMode,
    fixedActions: config.fixedActions ?? 3,
    // Sector bonuses (DDR-006)
    sectorBonus: config.sectorBonus ?? NEW_RULES.sectorBonus,
    sectorBonusPool: [...(config.sectorBonusPool ?? DEFAULT_CONFIG.sectorBonusPool)],
    sectorBonusRotation: config.sectorBonusRotation ?? DEFAULT_CONFIG.sectorBonusRotation,
    sectorBonusEveryRounds: config.sectorBonusEveryRounds ?? DEFAULT_CONFIG.sectorBonusEveryRounds,
    // Deep Space (DDR-010)
    deepSpace: config.deepSpace ?? NEW_RULES.deepSpace,
    supplyRounds: config.supplyRounds ?? DEEP_SPACE_DEFAULTS.supplyRounds,
    maxFlightRounds: config.maxFlightRounds ?? DEEP_SPACE_DEFAULTS.maxFlightRounds,
    spaceAttrition: config.spaceAttrition ?? DEEP_SPACE_DEFAULTS.spaceAttrition,
    fleetVision: config.fleetVision ?? DEEP_SPACE_DEFAULTS.fleetVision,
    hitRadius: config.hitRadius ?? DEEP_SPACE_DEFAULTS.hitRadius,
    contactRadius: config.contactRadius ?? DEEP_SPACE_DEFAULTS.contactRadius,
    surveyRange: config.surveyRange ?? DEEP_SPACE_DEFAULTS.surveyRange,
    scanRange: config.scanRange ?? DEEP_SPACE_DEFAULTS.scanRange,
    scanShowsOwner: config.scanShowsOwner ?? DEEP_SPACE_DEFAULTS.scanShowsOwner,
    strandedOrderCostsAction: config.strandedOrderCostsAction ?? DEEP_SPACE_DEFAULTS.strandedOrderCostsAction,
    rangeHints: config.rangeHints ?? DEEP_SPACE_DEFAULTS.rangeHints,
    showRuler: config.showRuler ?? DEEP_SPACE_DEFAULTS.showRuler,
    // Experimental rules (DDR-008)
    duelMaxRatio: config.duelMaxRatio ?? EXPERIMENTAL_DEFAULTS.duelMaxRatio,
    duelTieRule: config.duelTieRule ?? EXPERIMENTAL_DEFAULTS.duelTieRule,
    riskAttackerDice: config.riskAttackerDice ?? EXPERIMENTAL_DEFAULTS.riskAttackerDice,
    riskDefenderDice: config.riskDefenderDice ?? EXPERIMENTAL_DEFAULTS.riskDefenderDice,
    riskDieSides: config.riskDieSides ?? EXPERIMENTAL_DEFAULTS.riskDieSides,
    riskTieRule: config.riskTieRule ?? EXPERIMENTAL_DEFAULTS.riskTieRule,
    handSizeSteps: formatSteps(config.handSizeSteps ?? EXPERIMENTAL_DEFAULTS.handSizeSteps),
    marketOffers: config.marketOffers ?? EXPERIMENTAL_DEFAULTS.marketOffers,
  });
}

/** Boolean settings edited through a true/false select. */
const BOOLEAN_FIELDS = new Set([
  "fogHidesOwnership",
  "retreatCostsAction",
  "siegeBlocksPlanet",
  "sectorBonus",
  "deepSpace",
  "scanShowsOwner",
  "strandedOrderCostsAction",
  "rangeHints",
  "showRuler",
]);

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
  layout = "panel",
  onShowCards,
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
    } else if (BOOLEAN_FIELDS.has(name)) {
      val = val === "true";
    } else if (name === "sectorBonusEveryRounds") {
      val = Number(val);
    }
    if (name === "playerCount" || name === "planetsPerPlayer") {
      // The total follows the players and the planets per player (owner 2026-12-16)
      setDirtyFields((prev) => new Set(prev).add(name).add("planetCount").add("planetsPerPlayer"));
      setFormData((prev) => applyPlanetEdit(prev, name, val));
      return;
    }
    setDirtyFields((prev) => new Set(prev).add(name));
    setFormData((prev) => ({ ...prev, [name]: val }));
  };

  const handleDecksChange = (decks: Record<string, Record<string, number>>) => {
    setDirtyFields((prev) => {
      const next = new Set(prev);
      for (const k of Object.keys(decks)) next.add(k);
      return next;
    });
    setFormData((prev) => ({ ...prev, ...decks }));
  };

  const togglePoolBonus = (id: string, on: boolean) => {
    setDirtyFields((prev) => new Set(prev).add("sectorBonusPool"));
    setFormData((prev) => {
      const pool = new Set<string>(prev.sectorBonusPool ?? []);
      if (on) pool.add(id);
      else pool.delete(id);
      return { ...prev, sectorBonusPool: SECTOR_BONUS_IDS.filter((b) => pool.has(b)) };
    });
  };

  const handleRerollSeed = () => {
    setDirtyFields((prev) => new Set(prev).add("seed"));
    setFormData((prev) => ({
      ...prev,
      seed: Math.floor(Math.random() * 1000000) + 1,
    }));
  };

  // Presets (DDR-003 §1): built-in rule sets plus custom ones saved in this browser
  const [customPresets, setCustomPresets] = useState<SettingsPreset[]>(() => loadCustomPresets(presetStorage()));
  const [presetMessage, setPresetMessage] = useState<string | null>(null);
  const allPresets = [...BUILT_IN_PRESETS, ...customPresets];
  const activePreset = matchingPreset(formData, [...customPresets, ...BUILT_IN_PRESETS]);

  const applyPreset = (name: string) => {
    const preset = allPresets.find((p) => p.name === name);
    if (!preset) return;
    setDirtyFields((prev) => {
      const next = new Set(prev);
      for (const key of Object.keys(preset.values)) next.add(key);
      if ("planetCount" in preset.values) next.add("planetsPerPlayer");
      return next;
    });
    setFormData((prev) => withPlanetsPerPlayer({ ...prev, ...preset.values }));
    setPresetMessage(`Preset "${name}" loaded: press Apply Parameters to use it`);
  };

  const handleSavePreset = () => {
    const suggestion = activePreset && !BUILT_IN_PRESETS.some((p) => p.name === activePreset) ? activePreset : `Option ${customPresets.length + 1}`;
    const name = typeof window !== "undefined" ? window.prompt("Save the current settings as preset:", suggestion) : null;
    if (name === null) return;
    const res = saveCustomPreset(presetStorage(), name, formData);
    setCustomPresets(res.presets);
    setPresetMessage(res.ok ? `Saved preset "${name.trim()}"` : res.error ?? "Could not save the preset");
  };

  const handleDeletePreset = () => {
    if (!activePreset || BUILT_IN_PRESETS.some((p) => p.name === activePreset)) return;
    setCustomPresets(deleteCustomPreset(presetStorage(), activePreset));
    setPresetMessage(`Deleted preset "${activePreset}"`);
  };

  const handleExportPresets = () => {
    const blob = new Blob([exportPresets(customPresets)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "space-game-presets.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportPresets = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const res = importPresets(presetStorage(), await file.text());
    setCustomPresets(res.presets);
    setPresetMessage(res.ok ? `Imported ${res.imported} preset(s)` : res.error ?? "Import failed");
    input.value = "";
  };

  const resetExperimental = () => {
    const defaults = experimentalFormDefaults();
    setDirtyFields((prev) => {
      const next = new Set(prev);
      for (const k of Object.keys(defaults)) next.add(k);
      return next;
    });
    setFormData((prev) => ({ ...prev, ...defaults }));
  };

  const handleRevert = () => {
    setDirtyFields(new Set());
    setErrorMessage(null);
    setFormData(configToFormData(config));
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMessage(null);
    const planetsError = planetsPerPlayerError(formData);
    if (planetsError) {
      setErrorMessage(planetsError);
      return;
    }

    const parsedConfig: Record<string, any> = {
      seed: Number(formData.seed) || 1,
      playerCount: Number(formData.playerCount) || 2,
      planetCount: Number(formData.planetCount) || (Number(formData.playerCount) || 2) * 6,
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
      spectatorView: formData.spectatorView === "off" ? "off" : "full",
      combatModel: formData.combatModel === "risk" ? "risk" : "duel",
      dieSides: Number(formData.dieSides),
      exchangesPerRound: Number(formData.exchangesPerRound),
      retreatHitChance: Number(formData.retreatHitChance),
      retreatCostsAction: formData.retreatCostsAction === true,
      siegeBlocksPlanet: formData.siegeBlocksPlanet !== false,
      crossingFleets: formData.crossingFleets === "pass" ? "pass" : "skirmish",
      conquestProductionDelayRounds: Number(formData.conquestProductionDelayRounds),
      maxGeneratePerPlanet: Number(formData.maxGeneratePerPlanet),
      productionTiming: formData.productionTiming === "beforeBattles" ? "beforeBattles" : "afterBattles",
      autoGenerate:
        formData.autoGenerate === "random" || formData.autoGenerate === "farthestFromHome"
          ? formData.autoGenerate
          : "off",
      // Game modes (DDR-004, DDR-005)
      cardMode: formData.cardMode === "commandDeck" ? "commandDeck" : "off",
      baseHandSize: Number(formData.baseHandSize),
      maxHandSize: Number(formData.maxHandSize),
      startingDeck: formData.startingDeck,
      marketDeck: formData.marketDeck,
      victoryCondition: formData.victoryCondition === "hill" ? "hill" : "elimination",
      hillStartForces: Number(formData.hillStartForces),
      hillPointsToWin: Number(formData.hillPointsToWin),
      actionBudgetMode: formData.actionBudgetMode === "fixed" ? "fixed" : "perPlanet",
      fixedActions: Number(formData.fixedActions),
      sectorBonus: formData.sectorBonus === true,
      sectorBonusPool: [...(formData.sectorBonusPool ?? [])],
      sectorBonusRotation: ["announce", "surprise", "constant"].includes(formData.sectorBonusRotation)
        ? formData.sectorBonusRotation
        : "announce",
      sectorBonusEveryRounds: Number(formData.sectorBonusEveryRounds),
      // Deep Space (DDR-010); the server validates the ranges
      deepSpace: formData.deepSpace === true,
      supplyRounds: Number(formData.supplyRounds),
      maxFlightRounds: Number(formData.maxFlightRounds),
      spaceAttrition: Number(formData.spaceAttrition),
      fleetVision: Number(formData.fleetVision),
      hitRadius: Number(formData.hitRadius),
      contactRadius: Number(formData.contactRadius),
      surveyRange: Number(formData.surveyRange),
      scanRange: Number(formData.scanRange),
      scanShowsOwner: formData.scanShowsOwner === true,
      strandedOrderCostsAction: formData.strandedOrderCostsAction === true,
      rangeHints: formData.rangeHints === true,
      showRuler: formData.showRuler === true,
      // Experimental rules (DDR-008); the server validates the ranges
      duelMaxRatio: Number(formData.duelMaxRatio),
      duelTieRule: formData.duelTieRule,
      riskAttackerDice: Number(formData.riskAttackerDice),
      riskDefenderDice: Number(formData.riskDefenderDice),
      riskDieSides: Number(formData.riskDieSides),
      riskTieRule: formData.riskTieRule,
      handSizeSteps: parseSteps(formData.handSizeSteps),
      marketOffers: Number(formData.marketOffers),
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

  const sections = settingsSections(devMode);
  const content = (
        <div class={`settings-layout settings-layout-${layout}`}>
          {layout === "dashboard" && (
            <nav class="settings-nav" aria-label="Settings sections">
              {sections.map((sec) => (
                <a
                  key={sec.id}
                  href={`#settings-${sec.id}`}
                  class="settings-nav-link"
                  onClick={(e) => {
                    e.preventDefault();
                    const el = document.getElementById(`settings-${sec.id}`) as HTMLDetailsElement | null;
                    if (el) {
                      el.open = true;
                      el.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                >
                  {sec.title}
                </a>
              ))}
            </nav>
          )}
          <form onSubmit={handleSubmit} class="settings-form">
            <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
              <SettingsSection id="presets" title="Presets" layout={layout}>
                <div class="admin-form-group" title="Load a whole set of settings: the built-in rule sets or your own presets saved in this browser.">
                  <label htmlFor="cfg-preset">
                    Preset <NewTag />
                  </label>
                  <select
                    id="cfg-preset"
                    value={activePreset ?? ""}
                    onChange={(e) => applyPreset((e.target as HTMLSelectElement).value)}
                  >
                    {activePreset === null && <option value="">(custom settings)</option>}
                    {allPresets.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                        {p.builtIn ? " (built-in)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {!readOnly && (
                  <div class="preset-actions" style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "6px" }}>
                    <button type="button" class="btn btn-secondary btn-sm" id="btn-preset-save" onClick={handleSavePreset}>
                      💾 Save as preset…
                    </button>
                    {activePreset && !BUILT_IN_PRESETS.some((p) => p.name === activePreset) && (
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-preset-delete" onClick={handleDeletePreset}>
                        🗑 Delete
                      </button>
                    )}
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      id="btn-preset-export"
                      disabled={customPresets.length === 0}
                      onClick={handleExportPresets}
                    >
                      ⬇ Export
                    </button>
                    <label class="btn btn-secondary btn-sm" style={{ cursor: "pointer" }}>
                      ⬆ Import
                      <input type="file" accept="application/json,.json" style={{ display: "none" }} onChange={handleImportPresets} />
                    </label>
                  </div>
                )}
                {presetMessage && (
                  <div id="preset-message" style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "6px" }}>
                    {presetMessage}
                  </div>
                )}

              </SettingsSection>
              <SettingsSection id="game" title="Game" layout={layout}>
                {!readOnly && (
                  <button type="button" class="btn btn-secondary btn-sm settings-reroll" onClick={handleRerollSeed}>
                    🎲 Reroll Seed
                  </button>
                )}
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
                <div class="admin-form-group" title="Planets in each player's sector, the home planet included. The map has this many per player.">
                  <label htmlFor="cfg-planetsPerPlayer">
                    Planets per player{" "}
                    <span class="cfg-planet-total" id="cfg-planetTotal">
                      = {formData.planetCount || "?"} planets
                    </span>
                  </label>
                  <input
                    type="number"
                    id="cfg-planetsPerPlayer"
                    name="planetsPerPlayer"
                    min={PLANETS_PER_PLAYER_MIN}
                    max={PLANETS_PER_PLAYER_MAX}
                    value={formData.planetsPerPlayer ?? 6}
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
                <div class="admin-form-group" title="full: a player who is out can switch on a spectator view and watch the rest of the game with the whole board and every player's moves (no cards). off: they keep their own fogged view.">
                  <label htmlFor="cfg-spectatorView">
                    Spectators After Defeat <NewTag />
                  </label>
                  <select id="cfg-spectatorView" name="spectatorView" value={formData.spectatorView ?? "full"} onChange={handleChange}>
                    <option value="full">full (watch the whole board)</option>
                    <option value="off">off (keep the fog)</option>
                  </select>
                </div>
              </SettingsSection>
              <SettingsSection id="combat" title="Combat" layout={layout}>
                <div class="admin-form-group" title="Risk: Risk dice (DDR-002). Duel: all units fight in parallel 1v1 (at most 2v1) with the die below; ties are 50/50 both or neither die.">
                  <label htmlFor="cfg-combatModel">
                    Combat Model <NewTag />
                  </label>
                  <select id="cfg-combatModel" name="combatModel" value={formData.combatModel ?? "duel"} onChange={handleChange}>
                    <option value="duel">duel (parallel 1v1, max 2v1)</option>
                    <option value="risk">risk (3 vs 2 dice)</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Sides of the die in the Duel model: 2 = coin flip, 6 = normal die, 10, ... More sides = fewer ties.">
                  <label htmlFor="cfg-dieSides">
                    Die Sides <NewTag />
                  </label>
                  <input type="number" id="cfg-dieSides" name="dieSides" min="2" max="100" value={formData.dieSides ?? 6} onInput={handleChange} required />
                </div>
                <div class="admin-form-group battle-odds-row">
                  <a
                    id="battle-odds-link"
                    class="battle-odds-link"
                    href={battleOddsUrl(formData)}
                    target="_blank"
                    rel="noopener"
                    title="Exact win chances of attackers against defenders for the combat settings shown here (also the unsaved ones). Opens in a new tab."
                  >
                    🎲 Battle odds table
                  </a>
                </div>
                <div class="admin-form-group" title="Sieges: exchanges per planet battle per round. 0 = fight to the end in one round. Otherwise the planet stays contested until one side is gone.">
                  <label htmlFor="cfg-exchangesPerRound">
                    Siege Exchanges / Round <NewTag />
                  </label>
                  <input type="number" id="cfg-exchangesPerRound" name="exchangesPerRound" min="0" value={formData.exchangesPerRound ?? 2} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Enemy fleets flying the same route in opposite directions. pass: they fly past each other. skirmish: they fight in space first (combat model above, Siege Exchanges / Round exchanges, 0 = until one side is gone) and the survivors fly on.">
                  <label htmlFor="cfg-crossingFleets">
                    Crossing Fleets <NewTag />
                  </label>
                  <select id="cfg-crossingFleets" name="crossingFleets" value={formData.crossingFleets ?? NEW_RULES.crossingFleets} onChange={handleChange}>
                    <option value="skirmish">skirmish (fight in space, survivors fly on)</option>
                    <option value="pass">pass (fly past each other)</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Retreat fire: chance that one defender's shot destroys a fleeing unit (0 to 1). Shots = min(defenders, fleeing units).">
                  <label htmlFor="cfg-retreatHitChance">
                    Retreat Hit Chance <NewTag />
                  </label>
                  <input type="number" id="cfg-retreatHitChance" name="retreatHitChance" min="0" max="1" step="0.05" value={formData.retreatHitChance ?? 0.25} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Whether ordering a retreat uses one action from the budget.">
                  <label htmlFor="cfg-retreatCostsAction">
                    Retreat Costs Action <NewTag />
                  </label>
                  <select id="cfg-retreatCostsAction" name="retreatCostsAction" value={String(formData.retreatCostsAction ?? false)} onChange={handleChange}>
                    <option value="false">false (free)</option>
                    <option value="true">true (1 action)</option>
                  </select>
                </div>
                <div class="admin-form-group" title="true: while enemy units are landed on a planet, its owner gets no production, no Generate and no Scan there. false: the besieged planet produces and scans as usual.">
                  <label htmlFor="cfg-siegeBlocksPlanet">
                    Siege Blocks Production &amp; Scan <NewTag />
                  </label>
                  <select id="cfg-siegeBlocksPlanet" name="siegeBlocksPlanet" value={String(formData.siegeBlocksPlanet ?? NEW_RULES.siegeBlocksPlanet)} onChange={handleChange}>
                    <option value="true">true (besieged planet is blocked)</option>
                    <option value="false">false (produces and scans as usual)</option>
                  </select>
                </div>
              </SettingsSection>
              <SettingsSection id="economy" title="Economy & production" layout={layout}>
                <div class="admin-form-group" title="Rounds without production (and without Generate) after the conquest round. 0 = the new owner produces at once.">
                  <label htmlFor="cfg-conquestProductionDelayRounds">
                    Production Delay After Conquest <NewTag />
                  </label>
                  <input type="number" id="cfg-conquestProductionDelayRounds" name="conquestProductionDelayRounds" min="0" value={formData.conquestProductionDelayRounds ?? 1} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Generate orders allowed per planet per round. 0 = unlimited stacking. Passive production is not affected.">
                  <label htmlFor="cfg-maxGeneratePerPlanet">
                    Max Generate / Planet <NewTag />
                  </label>
                  <input type="number" id="cfg-maxGeneratePerPlanet" name="maxGeneratePerPlanet" min="0" value={formData.maxGeneratePerPlanet ?? 1} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="afterBattles: production and Generate come after the battles (a lost planet voids its Generate). beforeBattles: they come before arrivals, so new units defend this round.">
                  <label htmlFor="cfg-productionTiming">
                    Production Timing <NewTag />
                  </label>
                  <select id="cfg-productionTiming" name="productionTiming" value={formData.productionTiming ?? NEW_RULES.productionTiming} onChange={handleChange}>
                    <option value="afterBattles">after battles</option>
                    <option value="beforeBattles">before battles (new units defend)</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Actions a player leaves unused are spent as Generate when the round resolves, on own planets that may still generate (cap, not contested, not blocked). off: they are lost.">
                  <label htmlFor="cfg-autoGenerate">
                    Auto Generate Unused Actions <NewTag />
                  </label>
                  <select id="cfg-autoGenerate" name="autoGenerate" value={formData.autoGenerate ?? NEW_RULES.autoGenerate} onChange={handleChange}>
                    <option value="farthestFromHome">farthest from home first</option>
                    <option value="random">random planets</option>
                    <option value="off">off (unused actions are lost)</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Units produced automatically by each controlled planet every round.">
                  <label htmlFor="cfg-passiveProduction">Passive Prod</label>
                  <input
                    type="number"
                    id="cfg-passiveProduction"
                    name="passiveProduction"
                    min="0"
                    value={formData.passiveProduction ?? DEFAULT_CONFIG.passiveProduction}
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
              </SettingsSection>
              <SettingsSection id="deck" title="Command Deck" layout={layout}>
                <div class="admin-form-group" title="Command Deck: no Generate; each player has a deck of cards and plays them for production, assaults and credits, and buys new cards (DDR-004).">
                  <label htmlFor="cfg-cardMode">
                    Card Mode <NewTag />
                  </label>
                  <select id="cfg-cardMode" name="cardMode" value={formData.cardMode ?? "off"} onChange={handleChange}>
                    <option value="off">off (Generate actions)</option>
                    <option value="commandDeck">Command Deck (cards)</option>
                  </select>
                </div>
                {formData.cardMode === "commandDeck" && (
                  <>
                    <div class="admin-form-group" title="Smallest hand; the hand grows by one card at 7, 10, 14, 19 and 25 planets (with 5).">
                      <label htmlFor="cfg-baseHandSize">
                        Base Hand Size <NewTag />
                      </label>
                      <input type="number" id="cfg-baseHandSize" name="baseHandSize" min="1" max="20" value={formData.baseHandSize ?? 5} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Largest hand size from planets (Draw cards can go above it for one round).">
                      <label htmlFor="cfg-maxHandSize">
                        Max Hand Size <NewTag />
                      </label>
                      <input type="number" id="cfg-maxHandSize" name="maxHandSize" min="1" max="30" value={formData.maxHandSize ?? 9} onInput={handleChange} required />
                    </div>
                    <details class="admin-form-group" title="Copies of each card in the starting deck and in the market deck, the same for every player.">
                      <summary>
                        Deck setup <NewTag />
                      </summary>
                      <DeckEditor
                        startingDeck={formData.startingDeck ?? DEFAULT_STARTING_DECK}
                        marketDeck={formData.marketDeck ?? DEFAULT_MARKET_DECK}
                        onChange={handleDecksChange}
                        disabled={readOnly}
                      />
                    </details>
                  </>
                )}
                {formData.cardMode === "commandDeck" && onShowCards && (
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-cards" onClick={onShowCards}>
                    🂠 Show the cards
                  </button>
                )}
              </SettingsSection>
              <SettingsSection id="modes" title="Modes" layout={layout}>
                <div class="admin-form-group" title="elimination: last player standing. hill: hold the central Hill planet uncontested for points; first to the target wins (DDR-005).">
                  <label htmlFor="cfg-victoryCondition">
                    Victory Condition <NewTag />
                  </label>
                  <select id="cfg-victoryCondition" name="victoryCondition" value={formData.victoryCondition ?? "elimination"} onChange={handleChange}>
                    <option value="elimination">elimination</option>
                    <option value="hill">King of the Hill</option>
                  </select>
                </div>
                {formData.victoryCondition === "hill" && (
                  <>
                    <div class="admin-form-group" title="Neutral defenders on the Hill at the start.">
                      <label htmlFor="cfg-hillStartForces">
                        Hill Start Forces <NewTag />
                      </label>
                      <input type="number" id="cfg-hillStartForces" name="hillStartForces" min="0" max="1000" value={formData.hillStartForces ?? 10} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Points to win: 1 point per round the Hill is yours and not contested.">
                      <label htmlFor="cfg-hillPointsToWin">
                        Hill Points to Win <NewTag />
                      </label>
                      <input type="number" id="cfg-hillPointsToWin" name="hillPointsToWin" min="1" max="1000" value={formData.hillPointsToWin ?? 10} onInput={handleChange} required />
                    </div>
                  </>
                )}
                <div class="admin-form-group" title="perPlanet: actions per owned planet. fixed: the same number of actions every round for every player (DDR-005).">
                  <label htmlFor="cfg-actionBudgetMode">
                    Action Budget <NewTag />
                  </label>
                  <select id="cfg-actionBudgetMode" name="actionBudgetMode" value={formData.actionBudgetMode ?? "perPlanet"} onChange={handleChange}>
                    <option value="perPlanet">per planet</option>
                    <option value="fixed">fixed (Limited Moves)</option>
                  </select>
                </div>
                {formData.actionBudgetMode === "fixed" && (
                  <div class="admin-form-group" title="Actions per round for every player with at least one planet.">
                    <label htmlFor="cfg-fixedActions">
                      Fixed Actions <NewTag />
                    </label>
                    <input type="number" id="cfg-fixedActions" name="fixedActions" min="1" max="50" value={formData.fixedActions ?? 3} onInput={handleChange} required />
                  </div>
                )}
                <div class="admin-form-group" title="Deep Space (DDR-010): planets are hidden until found by Survey, Scan or your fleets; fleets fly to any known planet or any point and need supplies off the lanes.">
                  <label htmlFor="cfg-deepSpace">
                    Deep Space <NewTag />
                  </label>
                  <select id="cfg-deepSpace" name="deepSpace" value={String(formData.deepSpace ?? false)} onChange={handleChange}>
                    <option value="false">off</option>
                    <option value="true">on</option>
                  </select>
                </div>
                {formData.deepSpace === true && (
                  <>
                    <div class="admin-form-group" title="Rounds a fleet off the lanes survives in open space without losses (0–5).">
                      <label htmlFor="cfg-supplyRounds">Supply Rounds</label>
                      <input type="number" id="cfg-supplyRounds" name="supplyRounds" min="0" max="5" value={formData.supplyRounds ?? 2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Most rounds one Send or Fly order may fly (0 = no limit). Longer trips go in steps: fly to a point, then on with a Fly order.">
                      <label htmlFor="cfg-maxFlightRounds">Max Flight (rounds)</label>
                      <input type="number" id="cfg-maxFlightRounds" name="maxFlightRounds" min="0" max="5" value={formData.maxFlightRounds ?? 1} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Share of a fleet lost per round once its supplies are used up: 100 = the whole fleet, 0 = never; at least 1 unit while above 0, rounded down (50 %: 5 → 2 → 1 → 0).">
                      <label htmlFor="cfg-spaceAttrition">Losses Without Supplies (%)</label>
                      <input type="number" id="cfg-spaceAttrition" name="spaceAttrition" min="0" max="100" value={formData.spaceAttrition ?? 100} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Radius in which a fleet finds planets, in distance units (1 = one round of flight = the typical distance between neighbouring planets, see the ruler on the map).">
                      <label htmlFor="cfg-fleetVision">Fleet Vision (units)</label>
                      <input type="number" id="cfg-fleetVision" name="fleetVision" min="0" max="1" step="0.05" value={formData.fleetVision ?? 0.2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="How close a flight to a point must end to a planet to land on it, in distance units (1 = one round of flight, see the ruler on the map). 0.15 is about the drawn planet plus a little.">
                      <label htmlFor="cfg-hitRadius">Hit Radius (units)</label>
                      <input type="number" id="cfg-hitRadius" name="hitRadius" min="0.05" max="1" step="0.01" value={formData.hitRadius ?? 0.15} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="With Crossing Fleets = skirmish: enemy fleets whose paths come this close during a round (in distance units, see the ruler) fight in open space, flying or waiting.">
                      <label htmlFor="cfg-contactRadius">Fleet Contact Radius (units)</label>
                      <input type="number" id="cfg-contactRadius" name="contactRadius" min="0.05" max="1" step="0.05" value={formData.contactRadius ?? 0.2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Range of a Survey (finds planets) in distance units (see the ruler on the map).">
                      <label htmlFor="cfg-surveyRange">Survey Range (units)</label>
                      <input type="number" id="cfg-surveyRange" name="surveyRange" min="0.5" max="5" step="0.1" value={formData.surveyRange ?? 2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Range of a Scan (planets and their units) in distance units (see the ruler on the map).">
                      <label htmlFor="cfg-scanRange">Scan Range (units)</label>
                      <input type="number" id="cfg-scanRange" name="scanRange" min="0.5" max="5" step="0.1" value={formData.scanRange ?? 1.5} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group" title="Whether a Scan also shows who owns the scanned planets. Off: only with the Decoder card.">
                      <label htmlFor="cfg-scanShowsOwner">Scan Shows Owners</label>
                      <select id="cfg-scanShowsOwner" name="scanShowsOwner" value={String(formData.scanShowsOwner ?? false)} onChange={handleChange}>
                        <option value="false">no (Decoder card needed)</option>
                        <option value="true">yes</option>
                      </select>
                    </div>
                    <div class="admin-form-group" title="Whether giving a stranded fleet a new target uses one action.">
                      <label htmlFor="cfg-strandedOrderCostsAction">Stranded Fleet Order Costs Action</label>
                      <select
                        id="cfg-strandedOrderCostsAction"
                        name="strandedOrderCostsAction"
                        value={String(formData.strandedOrderCostsAction ?? false)}
                        onChange={handleChange}
                      >
                        <option value="false">no (free)</option>
                        <option value="true">yes</option>
                      </select>
                    </div>
                    <div class="admin-form-group" title="Display help for finding the right settings: the planets' hit circles while a flight is dragged, and the vision band of a clicked fleet. Changes nothing in the rules.">
                      <label htmlFor="cfg-rangeHints">Range Hints</label>
                      <select id="cfg-rangeHints" name="rangeHints" value={String(formData.rangeHints ?? true)} onChange={handleChange}>
                        <option value="true">on</option>
                        <option value="false">off</option>
                      </select>
                    </div>
                    <div class="admin-form-group" title="A ruler of 1 distance unit (= 1 round of flight) at the map's bottom left, scaled with the zoom. Display only.">
                      <label htmlFor="cfg-showRuler">Show Ruler</label>
                      <select id="cfg-showRuler" name="showRuler" value={String(formData.showRuler ?? DEEP_SPACE_DEFAULTS.showRuler)} onChange={handleChange}>
                        <option value="true">on</option>
                        <option value="false">off</option>
                      </select>
                    </div>
                  </>
                )}
                <div class="admin-form-group" title="Every named sector gives a bonus to the player who owns all its planets at the end of a round, none of them contested; the bonus works in the next round (DDR-006).">
                  <label htmlFor="cfg-sectorBonus">
                    Sector Bonus <NewTag />
                  </label>
                  <select id="cfg-sectorBonus" name="sectorBonus" value={String(formData.sectorBonus ?? false)} onChange={handleChange}>
                    <option value="false">off</option>
                    <option value="true">on</option>
                  </select>
                </div>
                {formData.sectorBonus === true && (
                  <>
                    <fieldset class="admin-form-group sector-bonus-pool" title="The bonuses handed out to the sectors, about equally often. Credit and card need the Command Deck.">
                      <legend>
                        Sector Bonus Pool <NewTag />
                      </legend>
                      {SECTOR_BONUS_IDS.map((id) => {
                        const b = SECTOR_BONUSES[id];
                        const unusable = b.cardsOnly && formData.cardMode !== "commandDeck";
                        return (
                          <label key={id} class="sector-bonus-option" title={b.text} style={{ display: "block", opacity: unusable ? 0.5 : 1 }}>
                            <input
                              type="checkbox"
                              name={`sectorBonusPool-${id}`}
                              checked={(formData.sectorBonusPool ?? []).includes(id)}
                              disabled={unusable}
                              onChange={(e) => togglePoolBonus(id, (e.target as HTMLInputElement).checked)}
                            />{" "}
                            {b.icon} {b.label}
                            {unusable ? " (Command Deck only)" : ""}
                          </label>
                        );
                      })}
                    </fieldset>
                    <div class="admin-form-group" title="announce: the bonuses are reshuffled among the sectors, and the next assignment is shown one round ahead. surprise: it is shown only when it starts. constant: the start assignment stays.">
                      <label htmlFor="cfg-sectorBonusRotation">
                        Sector Bonus Rotation <NewTag />
                      </label>
                      <select id="cfg-sectorBonusRotation" name="sectorBonusRotation" value={formData.sectorBonusRotation ?? "announce"} onChange={handleChange}>
                        <option value="announce">announce (next one shown a round ahead)</option>
                        <option value="surprise">surprise (shown when it starts)</option>
                        <option value="constant">constant (never changes)</option>
                      </select>
                    </div>
                    {formData.sectorBonusRotation !== "constant" && (
                      <div class="admin-form-group" title="Rounds between two reshuffles.">
                        <label htmlFor="cfg-sectorBonusEveryRounds">
                          Reshuffle Every <NewTag />
                        </label>
                        <select id="cfg-sectorBonusEveryRounds" name="sectorBonusEveryRounds" value={String(formData.sectorBonusEveryRounds ?? 2)} onChange={handleChange}>
                          <option value="1">1 round</option>
                          <option value="2">2 rounds</option>
                          <option value="3">3 rounds</option>
                        </select>
                      </div>
                    )}
                  </>
                )}
              </SettingsSection>
              <SettingsSection id="experimental" title="Advanced (experimental)" layout={layout} defaultOpen={false}>
                <p class="settings-note" id="experimental-note">
                  For trying out rules; defaults = current game rules (DDR-008). Min hand size: Base Hand Size in Command Deck.
                </p>
                <div class="admin-form-group" title="Duel model: each unit of the smaller side faces at most this many enemy units while the other side has more; the extra units add dice to its duels (best die counts), spread evenly. 2 = today's 2 v 1.">
                  <label htmlFor="cfg-duelMaxRatio">
                    Duel: Max Units per Duel <NewTag />
                  </label>
                  <input type="number" id="cfg-duelMaxRatio" name="duelMaxRatio" min="1" max="5" value={formData.duelMaxRatio ?? 2} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Duel model, planet battles: what a tie does. coin = 50/50 both or neither die (today). Space skirmishes and fights between attackers keep the coin. A Laser Tower always gives ties to the defender.">
                  <label htmlFor="cfg-duelTieRule">
                    Duel: Tie Rule <NewTag />
                  </label>
                  <select id="cfg-duelTieRule" name="duelTieRule" value={formData.duelTieRule ?? "coin"} onChange={handleChange}>
                    <option value="coin">coin (50/50 both or neither die)</option>
                    <option value="defender">defender wins</option>
                    <option value="attacker">attacker wins</option>
                    <option value="both">both die</option>
                    <option value="none">neither dies</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Risk model: most dice the attacker rolls per roll (one per unit, up to this). Today 3.">
                  <label htmlFor="cfg-riskAttackerDice">
                    Risk: Attacker Dice <NewTag />
                  </label>
                  <input type="number" id="cfg-riskAttackerDice" name="riskAttackerDice" min="1" max="4" value={formData.riskAttackerDice ?? 3} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Risk model: most dice the defender rolls per roll. Today 2. The highest dice are compared in pairs.">
                  <label htmlFor="cfg-riskDefenderDice">
                    Risk: Defender Dice <NewTag />
                  </label>
                  <input type="number" id="cfg-riskDefenderDice" name="riskDefenderDice" min="1" max="3" value={formData.riskDefenderDice ?? 2} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Risk model: sides of the dice (2–20). Today 6. More sides = fewer ties.">
                  <label htmlFor="cfg-riskDieSides">
                    Risk: Die Sides <NewTag />
                  </label>
                  <input type="number" id="cfg-riskDieSides" name="riskDieSides" min="2" max="20" value={formData.riskDieSides ?? 6} onInput={handleChange} required />
                </div>
                <div class="admin-form-group" title="Risk model: who wins equal dice. Today the defender. A Laser Tower always keeps ties for the defender.">
                  <label htmlFor="cfg-riskTieRule">
                    Risk: Ties Go To <NewTag />
                  </label>
                  <select id="cfg-riskTieRule" name="riskTieRule" value={formData.riskTieRule ?? "defender"} onChange={handleChange}>
                    <option value="defender">defender (today)</option>
                    <option value="attacker">attacker</option>
                  </select>
                </div>
                <div class="admin-form-group" title="Command Deck: the planet counts at which the hand grows by one card, as a comma list (increasing). Today 7, 10, 14, 19, 25. Max Hand Size still caps it; empty = the hand never grows.">
                  <label htmlFor="cfg-handSizeSteps">
                    Deck: Hand Size Steps <NewTag />
                  </label>
                  <input type="text" id="cfg-handSizeSteps" name="handSizeSteps" inputMode="numeric" value={formatSteps(formData.handSizeSteps)} onInput={handleChange} />
                </div>
                <div class="admin-form-group" title="Command Deck: personal market offers per round (1–6). Today 3.">
                  <label htmlFor="cfg-marketOffers">
                    Deck: Market Offers <NewTag />
                  </label>
                  <input type="number" id="cfg-marketOffers" name="marketOffers" min="1" max="6" value={formData.marketOffers ?? 3} onInput={handleChange} required />
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-experimental" onClick={resetExperimental}>
                  Reset to current rules
                </button>
              </SettingsSection>
              {devMode && (
                <SettingsSection id="dev" title="Dev / advanced" layout={layout}>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-fog" onClick={onToggleFog}>
                    {revealAll ? "👁️ Toggle Fog (On)" : "👁️ Toggle Fog (Off)"}
                  </button>
                </SettingsSection>
              )}
            </fieldset>

            <div class="settings-actions">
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
            </div>
          </form>
        </div>
  );

  return (
    <div class={`panel${layout === "dashboard" ? " admin-panel-dashboard" : ""}`} id="admin-panel">
      {layout === "dashboard" ? (
        content
      ) : (
        <details>
          <summary>🛠️ Dev / Admin Panel</summary>
          <div style={{ marginTop: "10px" }}>{content}</div>
        </details>
      )}
    </div>
  );
}

/** The sections of the settings (Task: lobby settings layout), in display order. */
export const SETTINGS_SECTIONS: ReadonlyArray<{ id: string; title: string; devOnly?: boolean }> = Object.freeze([
  { id: "presets", title: "Presets" },
  { id: "game", title: "Game" },
  { id: "combat", title: "Combat" },
  { id: "economy", title: "Economy & production" },
  { id: "deck", title: "Command Deck" },
  { id: "modes", title: "Modes" },
  { id: "experimental", title: "Advanced (experimental)" },
  { id: "dev", title: "Dev / advanced", devOnly: true },
]);

/** The sections shown: Dev / advanced only on a DEV_MODE server. */
export function settingsSections(devMode: boolean): Array<{ id: string; title: string }> {
  return SETTINGS_SECTIONS.filter((s) => devMode || !s.devOnly).map(({ id, title }) => ({ id, title }));
}

/**
 * One settings section: a collapsible block (open by default, `defaultOpen={false}` starts it
 * folded). On a phone the sections stack and fold; in the lobby dashboard they are cards side by
 * side and the jump bar scrolls to them (and opens them).
 */
function SettingsSection({
  id,
  title,
  children,
  defaultOpen = true,
}: {
  id: string;
  title: string;
  layout: "panel" | "dashboard";
  children: preact.ComponentChildren;
  defaultOpen?: boolean;
}) {
  return (
    <details class="settings-section" id={`settings-${id}`} data-section={id} open={defaultOpen}>
      <summary class="settings-section-title">{title}</summary>
      <div class="settings-section-body">{children}</div>
    </details>
  );
}
