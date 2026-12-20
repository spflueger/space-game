import { useState, useEffect } from "preact/hooks";
import { DEFAULT_GALAXY_GAP, DEFAULT_GALAXY_LINKS_MAX, DEFAULT_GALAXY_LINKS_MIN, MAX_GALAXY_GAP, MAX_GALAXY_LINKS } from "../../map/clusters.js";
import {
  NEW_RULES,
  SECTOR_BONUS_IDS,
  DEFAULT_CONFIG,
  EXPERIMENTAL_DEFAULTS,
  CARD_BALANCE_DEFAULTS,
  DEEP_SPACE_DEFAULTS,
  MAX_EXTRA_ROUTES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  normalizePlanetCount,
  planetCountOptions,
} from "../../config.js";
import { SECTOR_BONUSES } from "../../engine/sectorBonus.js";
import { DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK } from "../../engine/cards.js";
import { DeckEditor } from "./DeckEditor.js";

/** Numeric Command Deck balance settings of the lobby form (DDR-009), in display order. */
export const CARD_BALANCE_FIELDS: ReadonlyArray<{
  field: Exclude<keyof typeof CARD_BALANCE_DEFAULTS, "rerollCosts">;
  label: string;
  min: number;
  max: number;
}> = [
  { field: "cardProductionPerPlanet", label: "Production cards per planet", min: 0, max: 20 },
  { field: "capitalProductionRadius", label: "Capital network radius", min: -1, max: 10 },
  { field: "musterUnits", label: "Muster units", min: 0, max: 20 },
  { field: "beaconCapitalRadius", label: "Beacon: Capital Boost radius", min: 0, max: 10 },
  { field: "beaconOutpostRadius", label: "Beacon: Outpost radius", min: 0, max: 10 },
  { field: "beaconRounds", label: "Beacon rounds", min: 1, max: 20 },
  { field: "beaconMaxExtraPlanets", label: "Beacon extra planets", min: 0, max: 50 },
  { field: "freeRerollRounds", label: "Free reroll rounds", min: 0, max: 1000 },
];
import { HelpTip } from "./HelpTip.js";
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
  return { ...EXPERIMENTAL_DEFAULTS };
}

/**
 * The galaxy settings of a `clusters` map (DDR-014) from the form, clamped into range; nothing for
 * the other distributions, so their rooms keep no galaxy settings.
 */
export function galaxyConfigFromForm(formData: Record<string, any>): Record<string, number> {
  if (formData.distribution !== "clusters") return {};
  const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && v !== "" ? Number(v) : fallback);
  const gap = Math.max(0, Math.min(MAX_GALAXY_GAP, num(formData.galaxyGap, DEFAULT_GALAXY_GAP)));
  const links = (v: unknown, fallback: number) => Math.max(1, Math.min(MAX_GALAXY_LINKS, Math.round(num(v, fallback))));
  const min = links(formData.galaxyLinksMin, DEFAULT_GALAXY_LINKS_MIN);
  const max = Math.max(min, links(formData.galaxyLinksMax, DEFAULT_GALAXY_LINKS_MAX));
  return { galaxyGap: gap, galaxyLinksMin: min, galaxyLinksMax: max };
}

export function configToFormData(config: Record<string, any> | null): Record<string, any> {
  if (!config) return {};
  return {
    seed: config.seed ?? 1,
    playerCount: config.playerCount ?? 2,
    planetCount: config.planetCount ?? 12,
    distribution: config.distribution ?? "scatter",
    galaxyGap: config.galaxyGap ?? DEFAULT_GALAXY_GAP,
    galaxyLinksMin: config.galaxyLinksMin ?? DEFAULT_GALAXY_LINKS_MIN,
    galaxyLinksMax: config.galaxyLinksMax ?? DEFAULT_GALAXY_LINKS_MAX,
    extraRoutes: config.extraRoutes ?? 2,
    capitalPlacement: config.capitalPlacement ?? "innerRing",
    routeDistance: config.routeDistance ?? 1,
    roundDurationSeconds: config.roundDurationSeconds ?? 60,
    marketDurationSeconds: config.marketDurationSeconds ?? 30,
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
    marketMode: config.marketMode ?? DEFAULT_CONFIG.marketMode,
    creditsExpire: config.creditsExpire ?? DEFAULT_CONFIG.creditsExpire,
    tradeRowSize: config.tradeRowSize ?? DEFAULT_CONFIG.tradeRowSize,
    // Command Deck balance (DDR-009)
    ...Object.fromEntries(CARD_BALANCE_FIELDS.map((f) => [f.field, config[f.field] ?? CARD_BALANCE_DEFAULTS[f.field]])),
    rerollCosts: formatSteps(config.rerollCosts ?? CARD_BALANCE_DEFAULTS.rerollCosts),
    startingDeck: { ...(config.startingDeck ?? DEFAULT_STARTING_DECK) },
    marketDeck: { ...(config.marketDeck ?? DEFAULT_MARKET_DECK) },
    victoryCondition: config.victoryCondition ?? NEW_RULES.victoryCondition,
    hillStartForces: config.hillStartForces ?? 10,
    hillPointsToWin: config.hillPointsToWin ?? 10,
    actionBudgetMode: config.actionBudgetMode ?? NEW_RULES.actionBudgetMode,
    fixedActions: config.fixedActions ?? 3,
    baseActions: config.baseActions ?? DEFAULT_CONFIG.baseActions,
    planetsPerAction: config.planetsPerAction ?? DEFAULT_CONFIG.planetsPerAction,
    // Sector bonuses (DDR-006)
    sectorBonus: config.sectorBonus ?? NEW_RULES.sectorBonus,
    sectorBonusPool: [...(config.sectorBonusPool ?? DEFAULT_CONFIG.sectorBonusPool)],
    sectorBonusRotation: config.sectorBonusRotation ?? DEFAULT_CONFIG.sectorBonusRotation,
    sectorBonusEveryRounds: config.sectorBonusEveryRounds ?? DEFAULT_CONFIG.sectorBonusEveryRounds,
    // Deep Space (DDR-012)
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
    marketOffers: config.marketOffers ?? EXPERIMENTAL_DEFAULTS.marketOffers,
    matchType: config.matchType ?? DEFAULT_CONFIG.matchType,
  };
}

/**
 * Applies one form edit, keeping the planet count valid (SPEC §4). The lobby sets planets per
 * player (owner 2026-12-16): a player count change keeps the planets each player gets, so the total
 * follows; a typed or pasted planet count snaps to a valid one.
 */
export function applyFormEdit(prev: Record<string, any>, name: string, value: any): Record<string, any> {
  const next = { ...prev, [name]: value };
  if (name === "playerCount" || name === "planetCount") {
    const players = Number(next.playerCount);
    if (Number.isInteger(players) && players >= MIN_PLAYERS && players <= MAX_PLAYERS && next.planetCount !== "") {
      const before = Number(prev.playerCount);
      const perPlayer =
        name === "playerCount" && Number.isInteger(before) && before > 0 ? Math.round(Number(prev.planetCount) / before) : null;
      next.planetCount = normalizePlanetCount(perPlayer !== null ? perPlayer * players : Number(next.planetCount), players);
    }
  }
  return next;
}

/** The planets per player the lobby offers for `playerCount` players (SPEC §4): 2, 3, … up to the map limit. */
export function planetsPerPlayerOptions(playerCount: number): number[] {
  return planetCountOptions(playerCount).map((n) => n / (Math.round(playerCount) || 2));
}

/** Boolean settings edited through a true/false select. */
const BOOLEAN_FIELDS = new Set([
  "creditsExpire",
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
    setDirtyFields((prev) => {
      const next = new Set(prev).add(name);
      // A player count change can move the planet count with it
      if (name === "playerCount") next.add("planetCount");
      return next;
    });
    setFormData((prev) => applyFormEdit(prev, name, val));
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
      return next;
    });
    setFormData((prev) => ({ ...prev, ...preset.values }));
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

    const parsedConfig: Record<string, any> = {
      seed: Number(formData.seed) || 1,
      playerCount: Number(formData.playerCount) || 2,
      // Never submit an invalid combination; the server rejects one anyway
      planetCount: normalizePlanetCount(Number(formData.planetCount) || 12, Number(formData.playerCount) || 2),
      distribution: formData.distribution || "scatter",
      ...galaxyConfigFromForm(formData),
      // Whole route groups 0–4 (older rooms stored a 0–1 share: round it into range)
      extraRoutes: Math.max(0, Math.min(MAX_EXTRA_ROUTES, Math.round(Number(formData.extraRoutes) || 0))),
      capitalPlacement: formData.capitalPlacement || "innerRing",
      routeDistance: Number(formData.routeDistance) ?? 1,
      roundDurationSeconds: Number(formData.roundDurationSeconds) ?? 60,
      marketDurationSeconds: Number(formData.marketDurationSeconds) || 30,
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
      marketMode: formData.marketMode === "tradeRow" ? "tradeRow" : "personal",
      creditsExpire: formData.creditsExpire === true,
      tradeRowSize: Number(formData.tradeRowSize),
      // Command Deck balance (DDR-009); the server validates the ranges
      ...Object.fromEntries(CARD_BALANCE_FIELDS.map((f) => [f.field, Number(formData[f.field])])),
      rerollCosts: parseSteps(formData.rerollCosts),
      startingDeck: formData.startingDeck,
      marketDeck: formData.marketDeck,
      victoryCondition: formData.victoryCondition === "hill" ? "hill" : "elimination",
      hillStartForces: Number(formData.hillStartForces),
      hillPointsToWin: Number(formData.hillPointsToWin),
      actionBudgetMode: formData.actionBudgetMode === "fixed" || formData.actionBudgetMode === "deck" ? formData.actionBudgetMode : "perPlanet",
      fixedActions: Number(formData.fixedActions),
      baseActions: Number(formData.baseActions),
      planetsPerAction: Number(formData.planetsPerAction),
      sectorBonus: formData.sectorBonus === true,
      sectorBonusPool: [...(formData.sectorBonusPool ?? [])],
      sectorBonusRotation: ["announce", "surprise", "constant"].includes(formData.sectorBonusRotation)
        ? formData.sectorBonusRotation
        : DEFAULT_CONFIG.sectorBonusRotation,
      sectorBonusEveryRounds: Number(formData.sectorBonusEveryRounds),
      // Deep Space (DDR-012); the server validates the ranges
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
      marketOffers: Number(formData.marketOffers),
      matchType: formData.matchType === "competitive" ? "competitive" : "casual",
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-preset">
                    Preset <NewTag />
                  </label>
                  <HelpTip field="preset" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-seed">Seed</label>
                  <HelpTip field="seed" />
                  <input
                    type="number"
                    id="cfg-seed"
                    name="seed"
                    value={formData.seed ?? 1}
                    onInput={handleChange}
                    required
                  />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-playerCount">Players (2–4)</label>
                  <HelpTip field="playerCount" />
                  <select
                    id="cfg-playerCount"
                    name="playerCount"
                    value={String(formData.playerCount ?? 2)}
                    onChange={(e) => {
                      const t = e.target as HTMLSelectElement;
                      setDirtyFields((prev) => new Set(prev).add("playerCount").add("planetCount"));
                      setFormData((prev) => applyFormEdit(prev, "playerCount", Number(t.value)));
                    }}
                  >
                    {[2, 3, 4].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} players
                      </option>
                    ))}
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-planetCount">
                    Planets per player{" "}
                    <span class="cfg-planet-total" id="cfg-planetTotal">
                      = {formData.planetCount ?? 12} planets
                    </span>
                  </label>
                  <HelpTip field="planetCount" />
                  {/* Planets per player (owner 2026-12-16); the total is a multiple of the players (SPEC §4) */}
                  <select
                    id="cfg-planetCount"
                    name="planetCount"
                    value={String(formData.planetCount ?? 12)}
                    onChange={(e) => {
                      const t = e.target as HTMLSelectElement;
                      setDirtyFields((prev) => new Set(prev).add("planetCount"));
                      setFormData((prev) => applyFormEdit(prev, "planetCount", Number(t.value)));
                    }}
                  >
                    {planetsPerPlayerOptions(Number(formData.playerCount) || 2).map((per) => (
                      <option key={per} value={String(per * (Number(formData.playerCount) || 2))}>
                        {per}
                      </option>
                    ))}
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-distribution">Distribution</label>
                  <HelpTip field="distribution" />
                  <select
                    id="cfg-distribution"
                    name="distribution"
                    value={formData.distribution ?? "scatter"}
                    onChange={handleChange}
                  >
                    <option value="scatter">scatter (best-candidate Poisson)</option>
                    <option value="ring">ring (concentric circular)</option>
                    <option value="clusters">clusters (galaxies)</option>
                  </select>
                </div>
                {formData.distribution === "clusters" && (
                  <>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-galaxyGap">Galaxy Gap</label>
                      <HelpTip field="galaxyGap" />
                      <input
                        type="number"
                        id="cfg-galaxyGap"
                        name="galaxyGap"
                        min="0"
                        max={String(MAX_GALAXY_GAP)}
                        step="0.05"
                        value={formData.galaxyGap ?? DEFAULT_GALAXY_GAP}
                        onInput={handleChange}
                      />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-galaxyLinksMin">Links per Galaxy Pair (min–max)</label>
                      <HelpTip field="galaxyLinks" />
                      <input
                        type="number"
                        id="cfg-galaxyLinksMin"
                        name="galaxyLinksMin"
                        aria-label="Fewest links per galaxy pair"
                        min="1"
                        max={String(MAX_GALAXY_LINKS)}
                        step="1"
                        value={formData.galaxyLinksMin ?? DEFAULT_GALAXY_LINKS_MIN}
                        onInput={handleChange}
                      />
                      <input
                        type="number"
                        id="cfg-galaxyLinksMax"
                        name="galaxyLinksMax"
                        aria-label="Most links per galaxy pair"
                        min="1"
                        max={String(MAX_GALAXY_LINKS)}
                        step="1"
                        value={formData.galaxyLinksMax ?? DEFAULT_GALAXY_LINKS_MAX}
                        onInput={handleChange}
                      />
                    </div>
                  </>
                )}
                <div class="admin-form-group">
                  <label htmlFor="cfg-extraRoutes">Extra Routes</label>
                  <HelpTip field="extraRoutes" />
                  <input
                    type="number"
                    id="cfg-extraRoutes"
                    name="extraRoutes"
                    min="0"
                    max={String(MAX_EXTRA_ROUTES)}
                    step="1"
                    value={formData.extraRoutes ?? 2}
                    onInput={handleChange}
                    required
                  />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-capitalPlacement">Capital Placement</label>
                  <HelpTip field="capitalPlacement" />
                  <select
                    id="cfg-capitalPlacement"
                    name="capitalPlacement"
                    value={formData.capitalPlacement ?? "innerRing"}
                    onChange={handleChange}
                  >
                    <option value="outerEdge">Outer Edge</option>
                    <option value="innerRing">Inner Ring (default)</option>
                    <option value="nearCenter">Near Center</option>
                    <option value="randomSymmetric">Random Symmetric</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-routeDistance">Route Distance</label>
                  <HelpTip field="routeDistance" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-roundDurationSeconds">Round Time (s)</label>
                  <HelpTip field="roundDurationSeconds" />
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
                {formData.cardMode === "commandDeck" && (
                  <div class="admin-form-group">
                    <label htmlFor="cfg-marketDurationSeconds">Market Time (s)</label>
                    <HelpTip field="marketDurationSeconds" />
                    <input
                      type="number"
                      id="cfg-marketDurationSeconds"
                      name="marketDurationSeconds"
                      min="5"
                      max="300"
                      value={formData.marketDurationSeconds ?? 30}
                      onInput={handleChange}
                      required
                    />
                  </div>
                )}
                <div class="admin-form-group">
                  <label htmlFor="cfg-maxRounds">Max Rounds</label>
                  <HelpTip field="maxRounds" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-startingForces">Starting Forces</label>
                  <HelpTip field="startingForces" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralForces">Neutral Base</label>
                  <HelpTip field="neutralForces" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralDistribution">Neutral Mode</label>
                  <HelpTip field="neutralDistribution" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralForcesMin">Neutral Min</label>
                  <HelpTip field="neutralForcesMin" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralForcesMax">Neutral Max</label>
                  <HelpTip field="neutralForcesMax" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralDistanceFocus">Distance Focus</label>
                  <HelpTip field="neutralDistanceFocus" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-neutralJitter">Distance Jitter (±)</label>
                  <HelpTip field="neutralJitter" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-fogHidesOwnership">Hide Enemy Owners</label>
                  <HelpTip field="fogHidesOwnership" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-matchType">Match Type</label>
                  <HelpTip field="matchType" />
                  <select id="cfg-matchType" name="matchType" value={formData.matchType ?? "casual"} onChange={handleChange}>
                    <option value="casual">casual (players who are out watch the whole map)</option>
                    <option value="competitive">competitive (players who are out keep their fog)</option>
                  </select>
                </div>
              </SettingsSection>
              <SettingsSection id="combat" title="Combat" layout={layout}>
                <div class="admin-form-group">
                  <label htmlFor="cfg-combatModel">
                    Combat Model <NewTag />
                  </label>
                  <HelpTip field="combatModel" />
                  <select id="cfg-combatModel" name="combatModel" value={formData.combatModel ?? "duel"} onChange={handleChange}>
                    <option value="duel">duel (parallel 1v1, max 2v1)</option>
                    <option value="risk">risk (3 vs 2 dice)</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-dieSides">
                    Die Sides <NewTag />
                  </label>
                  <HelpTip field="dieSides" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-exchangesPerRound">
                    Siege Exchanges / Round <NewTag />
                  </label>
                  <HelpTip field="exchangesPerRound" />
                  <input type="number" id="cfg-exchangesPerRound" name="exchangesPerRound" min="0" value={formData.exchangesPerRound ?? NEW_RULES.exchangesPerRound} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-crossingFleets">
                    Crossing Fleets <NewTag />
                  </label>
                  <HelpTip field="crossingFleets" />
                  <select id="cfg-crossingFleets" name="crossingFleets" value={formData.crossingFleets ?? NEW_RULES.crossingFleets} onChange={handleChange}>
                    <option value="skirmish">skirmish (fight in space, survivors fly on)</option>
                    <option value="pass">pass (fly past each other)</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-retreatHitChance">
                    Retreat Hit Chance <NewTag />
                  </label>
                  <HelpTip field="retreatHitChance" />
                  <input type="number" id="cfg-retreatHitChance" name="retreatHitChance" min="0" max="1" step="0.05" value={formData.retreatHitChance ?? 0.25} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-retreatCostsAction">
                    Retreat Costs Action <NewTag />
                  </label>
                  <HelpTip field="retreatCostsAction" />
                  <select id="cfg-retreatCostsAction" name="retreatCostsAction" value={String(formData.retreatCostsAction ?? false)} onChange={handleChange}>
                    <option value="false">false (free)</option>
                    <option value="true">true (1 action)</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-siegeBlocksPlanet">
                    Siege Blocks Production &amp; Scan <NewTag />
                  </label>
                  <HelpTip field="siegeBlocksPlanet" />
                  <select id="cfg-siegeBlocksPlanet" name="siegeBlocksPlanet" value={String(formData.siegeBlocksPlanet ?? NEW_RULES.siegeBlocksPlanet)} onChange={handleChange}>
                    <option value="true">true (besieged planet is blocked)</option>
                    <option value="false">false (produces and scans as usual)</option>
                  </select>
                </div>
              </SettingsSection>
              <SettingsSection id="economy" title="Economy & production" layout={layout}>
                <div class="admin-form-group">
                  <label htmlFor="cfg-conquestProductionDelayRounds">
                    Production Delay After Conquest <NewTag />
                  </label>
                  <HelpTip field="conquestProductionDelayRounds" />
                  <input type="number" id="cfg-conquestProductionDelayRounds" name="conquestProductionDelayRounds" min="0" value={formData.conquestProductionDelayRounds ?? 1} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-maxGeneratePerPlanet">
                    Max Generate / Planet <NewTag />
                  </label>
                  <HelpTip field="maxGeneratePerPlanet" />
                  <input type="number" id="cfg-maxGeneratePerPlanet" name="maxGeneratePerPlanet" min="0" value={formData.maxGeneratePerPlanet ?? 1} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-productionTiming">
                    Production Timing <NewTag />
                  </label>
                  <HelpTip field="productionTiming" />
                  <select id="cfg-productionTiming" name="productionTiming" value={formData.productionTiming ?? NEW_RULES.productionTiming} onChange={handleChange}>
                    <option value="afterBattles">after battles</option>
                    <option value="beforeBattles">before battles (new units defend)</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-autoGenerate">
                    Auto Generate Unused Actions <NewTag />
                  </label>
                  <HelpTip field="autoGenerate" />
                  <select id="cfg-autoGenerate" name="autoGenerate" value={formData.autoGenerate ?? NEW_RULES.autoGenerate} onChange={handleChange}>
                    <option value="farthestFromHome">farthest from home first</option>
                    <option value="random">random planets</option>
                    <option value="off">off (unused actions are lost)</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-passiveProduction">Passive Prod</label>
                  <HelpTip field="passiveProduction" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-generateBonus">Generate Bonus</label>
                  <HelpTip field="generateBonus" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-actionsPerPlanet">Actions / Planet</label>
                  <HelpTip field="actionsPerPlanet" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-scanRadius">Scan Radius</label>
                  <HelpTip field="scanRadius" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-scanDuration">Scan Duration</label>
                  <HelpTip field="scanDuration" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-cardMode">
                    Card Mode <NewTag />
                  </label>
                  <HelpTip field="cardMode" />
                  <select id="cfg-cardMode" name="cardMode" value={formData.cardMode ?? "off"} onChange={handleChange}>
                    <option value="off">off (Generate actions)</option>
                    <option value="commandDeck">Command Deck (cards)</option>
                  </select>
                </div>
                {formData.cardMode === "commandDeck" && (
                  <>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-baseHandSize">
                        Base Hand Size <NewTag />
                      </label>
                      <HelpTip field="baseHandSize" />
                      <input type="number" id="cfg-baseHandSize" name="baseHandSize" min="1" max="20" value={formData.baseHandSize ?? 5} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-marketMode">
                        Market <NewTag />
                      </label>
                      <HelpTip field="marketMode" />
                      <select id="cfg-marketMode" name="marketMode" value={formData.marketMode ?? "personal"} onChange={handleChange}>
                        <option value="personal">personal (own offers, rerolls)</option>
                        <option value="tradeRow">trade row (shared, blind bids)</option>
                      </select>
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-creditsExpire">
                        Credits Expire <NewTag />
                      </label>
                      <HelpTip field="creditsExpire" />
                      <select id="cfg-creditsExpire" name="creditsExpire" value={String(formData.creditsExpire ?? false)} onChange={handleChange}>
                        <option value="false">off (Credits are banked)</option>
                        <option value="true">on (spend them this round)</option>
                      </select>
                    </div>
                    {formData.marketMode === "tradeRow" && (
                      <div class="admin-form-group">
                        <label htmlFor="cfg-tradeRowSize">
                          Trade row size <NewTag />
                        </label>
                        <HelpTip field="tradeRowSize" />
                        <input type="number" id="cfg-tradeRowSize" name="tradeRowSize" min="1" max="10" value={formData.tradeRowSize ?? 5} onInput={handleChange} required />
                      </div>
                    )}
                    {CARD_BALANCE_FIELDS.map((f) => (
                      <div class="admin-form-group" key={f.field}>
                        <label htmlFor={`cfg-${f.field}`}>
                          {f.label} <NewTag />
                        </label>
                        <HelpTip field={f.field} />
                        <input
                          type="number"
                          id={`cfg-${f.field}`}
                          name={f.field}
                          min={String(f.min)}
                          max={String(f.max)}
                          value={formData[f.field] ?? CARD_BALANCE_DEFAULTS[f.field]}
                          onInput={handleChange}
                          required
                        />
                      </div>
                    ))}
                    <div class="admin-form-group">
                      <label htmlFor="cfg-rerollCosts">
                        Reroll prices <NewTag />
                      </label>
                      <HelpTip field="rerollCosts" />
                      <input type="text" id="cfg-rerollCosts" name="rerollCosts" inputMode="numeric" value={formatSteps(formData.rerollCosts)} onInput={handleChange} />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-victoryCondition">
                    Victory Condition <NewTag />
                  </label>
                  <HelpTip field="victoryCondition" />
                  <select id="cfg-victoryCondition" name="victoryCondition" value={formData.victoryCondition ?? "elimination"} onChange={handleChange}>
                    <option value="elimination">elimination</option>
                    <option value="hill">King of the Hill</option>
                  </select>
                </div>
                {formData.victoryCondition === "hill" && (
                  <>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-hillStartForces">
                        Hill Start Forces <NewTag />
                      </label>
                      <HelpTip field="hillStartForces" />
                      <input type="number" id="cfg-hillStartForces" name="hillStartForces" min="0" max="1000" value={formData.hillStartForces ?? 10} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-hillPointsToWin">
                        Hill Points to Win <NewTag />
                      </label>
                      <HelpTip field="hillPointsToWin" />
                      <input type="number" id="cfg-hillPointsToWin" name="hillPointsToWin" min="1" max="1000" value={formData.hillPointsToWin ?? 10} onInput={handleChange} required />
                    </div>
                  </>
                )}
                <div class="admin-form-group">
                  <label htmlFor="cfg-actionBudgetMode">
                    Action Budget <NewTag />
                  </label>
                  <HelpTip field="actionBudgetMode" />
                  <select id="cfg-actionBudgetMode" name="actionBudgetMode" value={formData.actionBudgetMode ?? "perPlanet"} onChange={handleChange}>
                    <option value="perPlanet">per planet</option>
                    <option value="fixed">fixed (Limited Moves)</option>
                    <option value="deck">base + planets (Command Deck)</option>
                  </select>
                </div>
                {formData.actionBudgetMode === "deck" && (
                  <>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-baseActions">
                        Base Actions <NewTag />
                      </label>
                      <HelpTip field="baseActions" />
                      <input type="number" id="cfg-baseActions" name="baseActions" min="0" max="50" value={formData.baseActions ?? 3} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-planetsPerAction">
                        Planets per Extra Action <NewTag />
                      </label>
                      <HelpTip field="planetsPerAction" />
                      <input type="number" id="cfg-planetsPerAction" name="planetsPerAction" min="1" max="100" value={formData.planetsPerAction ?? 4} onInput={handleChange} required />
                    </div>
                  </>
                )}
                {formData.actionBudgetMode === "fixed" && (
                  <div class="admin-form-group">
                    <label htmlFor="cfg-fixedActions">
                      Fixed Actions <NewTag />
                    </label>
                    <HelpTip field="fixedActions" />
                    <input type="number" id="cfg-fixedActions" name="fixedActions" min="1" max="50" value={formData.fixedActions ?? 3} onInput={handleChange} required />
                  </div>
                )}
                <div class="admin-form-group">
                  <label htmlFor="cfg-deepSpace">
                    Deep Space <NewTag />
                  </label>
                  <HelpTip field="deepSpace" />
                  <select id="cfg-deepSpace" name="deepSpace" value={String(formData.deepSpace ?? false)} onChange={handleChange}>
                    <option value="false">off</option>
                    <option value="true">on</option>
                  </select>
                </div>
                {formData.deepSpace === true && (
                  <>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-supplyRounds">Supply Rounds</label>
                      <HelpTip field="supplyRounds" />
                      <input type="number" id="cfg-supplyRounds" name="supplyRounds" min="0" max="5" value={formData.supplyRounds ?? 2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-maxFlightRounds">Max Flight (rounds)</label>
                      <HelpTip field="maxFlightRounds" />
                      <input type="number" id="cfg-maxFlightRounds" name="maxFlightRounds" min="0" max="5" value={formData.maxFlightRounds ?? 1} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-spaceAttrition">Losses Without Supplies (%)</label>
                      <HelpTip field="spaceAttrition" />
                      <input type="number" id="cfg-spaceAttrition" name="spaceAttrition" min="0" max="100" value={formData.spaceAttrition ?? 100} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-fleetVision">Fleet Vision (units)</label>
                      <HelpTip field="fleetVision" />
                      <input type="number" id="cfg-fleetVision" name="fleetVision" min="0" max="1" step="0.05" value={formData.fleetVision ?? 0.2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-hitRadius">Hit Radius (units)</label>
                      <HelpTip field="hitRadius" />
                      <input type="number" id="cfg-hitRadius" name="hitRadius" min="0.05" max="1" step="0.01" value={formData.hitRadius ?? 0.15} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-contactRadius">Fleet Contact Radius (units)</label>
                      <HelpTip field="contactRadius" />
                      <input type="number" id="cfg-contactRadius" name="contactRadius" min="0.05" max="1" step="0.05" value={formData.contactRadius ?? 0.2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-surveyRange">Survey Range (units)</label>
                      <HelpTip field="surveyRange" />
                      <input type="number" id="cfg-surveyRange" name="surveyRange" min="0.5" max="5" step="0.1" value={formData.surveyRange ?? 2} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-scanRange">Scan Range (units)</label>
                      <HelpTip field="scanRange" />
                      <input type="number" id="cfg-scanRange" name="scanRange" min="0.5" max="5" step="0.1" value={formData.scanRange ?? 1.5} onInput={handleChange} required />
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-scanShowsOwner">Scan Shows Owners</label>
                      <HelpTip field="scanShowsOwner" />
                      <select id="cfg-scanShowsOwner" name="scanShowsOwner" value={String(formData.scanShowsOwner ?? false)} onChange={handleChange}>
                        <option value="false">no (Decoder card needed)</option>
                        <option value="true">yes</option>
                      </select>
                    </div>
                    <div class="admin-form-group">
                      <label htmlFor="cfg-strandedOrderCostsAction">Stranded Fleet Order Costs Action</label>
                      <HelpTip field="strandedOrderCostsAction" />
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
                    <div class="admin-form-group">
                      <label htmlFor="cfg-showRuler">Show Ruler</label>
                      <HelpTip field="showRuler" />
                      <select id="cfg-showRuler" name="showRuler" value={String(formData.showRuler ?? false)} onChange={handleChange}>
                        <option value="true">on</option>
                        <option value="false">off</option>
                      </select>
                    </div>
                  </>
                )}
                <div class="admin-form-group">
                  <label htmlFor="cfg-sectorBonus">
                    Sector Bonus <NewTag />
                  </label>
                  <HelpTip field="sectorBonus" />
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
                    <div class="admin-form-group">
                      <label htmlFor="cfg-sectorBonusRotation">
                        Sector Bonus Rotation <NewTag />
                      </label>
                      <HelpTip field="sectorBonusRotation" />
                      <select id="cfg-sectorBonusRotation" name="sectorBonusRotation" value={formData.sectorBonusRotation ?? DEFAULT_CONFIG.sectorBonusRotation} onChange={handleChange}>
                        <option value="announce">announce (next one shown a round ahead)</option>
                        <option value="surprise">surprise (shown when it starts)</option>
                        <option value="constant">constant (never changes, default)</option>
                      </select>
                    </div>
                    {formData.sectorBonusRotation !== "constant" && (
                      <div class="admin-form-group">
                        <label htmlFor="cfg-sectorBonusEveryRounds">
                          Reshuffle Every <NewTag />
                        </label>
                        <HelpTip field="sectorBonusEveryRounds" />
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
                <div class="admin-form-group">
                  <label htmlFor="cfg-duelMaxRatio">
                    Duel: Max Units per Duel <NewTag />
                  </label>
                  <HelpTip field="duelMaxRatio" />
                  <input type="number" id="cfg-duelMaxRatio" name="duelMaxRatio" min="1" max="5" value={formData.duelMaxRatio ?? 2} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-duelTieRule">
                    Duel: Tie Rule <NewTag />
                  </label>
                  <HelpTip field="duelTieRule" />
                  <select id="cfg-duelTieRule" name="duelTieRule" value={formData.duelTieRule ?? "coin"} onChange={handleChange}>
                    <option value="coin">coin (50/50 both or neither die)</option>
                    <option value="defender">defender wins</option>
                    <option value="attacker">attacker wins</option>
                    <option value="both">both die</option>
                    <option value="none">neither dies</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-riskAttackerDice">
                    Risk: Attacker Dice <NewTag />
                  </label>
                  <HelpTip field="riskAttackerDice" />
                  <input type="number" id="cfg-riskAttackerDice" name="riskAttackerDice" min="1" max="4" value={formData.riskAttackerDice ?? 3} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-riskDefenderDice">
                    Risk: Defender Dice <NewTag />
                  </label>
                  <HelpTip field="riskDefenderDice" />
                  <input type="number" id="cfg-riskDefenderDice" name="riskDefenderDice" min="1" max="3" value={formData.riskDefenderDice ?? 2} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-riskDieSides">
                    Risk: Die Sides <NewTag />
                  </label>
                  <HelpTip field="riskDieSides" />
                  <input type="number" id="cfg-riskDieSides" name="riskDieSides" min="2" max="20" value={formData.riskDieSides ?? 6} onInput={handleChange} required />
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-riskTieRule">
                    Risk: Ties Go To <NewTag />
                  </label>
                  <HelpTip field="riskTieRule" />
                  <select id="cfg-riskTieRule" name="riskTieRule" value={formData.riskTieRule ?? "defender"} onChange={handleChange}>
                    <option value="defender">defender (today)</option>
                    <option value="attacker">attacker</option>
                  </select>
                </div>
                <div class="admin-form-group">
                  <label htmlFor="cfg-marketOffers">
                    Deck: Market Offers <NewTag />
                  </label>
                  <HelpTip field="marketOffers" />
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
