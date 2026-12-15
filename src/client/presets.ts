import { CLASSIC_RULES, MODE_PRESETS, NEW_RULES, type GameConfig } from "../config.js";

/**
 * Settings presets for the lobby (DDR-003 §1). Built-in presets switch only the DDR-003 rule
 * settings. Custom presets keep every lobby setting except the seed, and live in the host's
 * browser (localStorage), so they survive server restarts but stay on that browser.
 */

export interface SettingsPreset {
  name: string;
  /** Settings to apply on top of the current form */
  values: Partial<GameConfig>;
  builtIn?: boolean;
}

export const BUILT_IN_PRESETS: readonly SettingsPreset[] = Object.freeze([
  { name: "New rules", values: { ...NEW_RULES }, builtIn: true },
  { name: "Classic", values: { ...CLASSIC_RULES }, builtIn: true },
  // Game modes on top of the New rules (DDR-005 §4)
  ...Object.entries(MODE_PRESETS).map(([name, values]) => ({ name, values: { ...values }, builtIn: true })),
]);

/** Settings that are count tables (DDR-004 deck setup): card id → whole number */
const DECK_FIELDS = new Set(["startingDeck", "marketDeck"]);

function isCountTable(value: unknown): value is Record<string, number> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value as Record<string, unknown>).every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

/** Settings that are lists of ids (DDR-006 sector bonus pool) */
const LIST_FIELDS = new Set(["sectorBonusPool"]);

/** Equal setting values; count tables and id lists compare by content. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
  }
  if (isCountTable(a) && isCountTable(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
  }
  return a === b;
}

export const PRESET_STORAGE_KEY = "space_game_settings_presets";
const EXPORT_FORMAT = "space-game-presets/1";

/** Minimal storage interface (localStorage in the browser, a stub in tests). */
export interface PresetStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Keeps only plain setting values and never the seed (a preset is a rule set, not one map). */
export function presetValues(values: Record<string, unknown>): Partial<GameConfig> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === "seed") continue;
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
      result[key] = value;
    } else if (DECK_FIELDS.has(key) && isCountTable(value)) {
      result[key] = { ...value };
    } else if (LIST_FIELDS.has(key) && Array.isArray(value) && value.every((v) => typeof v === "string")) {
      result[key] = [...value];
    }
  }
  return result as Partial<GameConfig>;
}

function isPreset(value: unknown): value is SettingsPreset {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return typeof p.name === "string" && p.name.trim() !== "" && !!p.values && typeof p.values === "object";
}

export function loadCustomPresets(storage: PresetStorage | null): SettingsPreset[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isPreset)
      .map((p) => ({ name: p.name.trim(), values: presetValues(p.values as Record<string, unknown>) }));
  } catch {
    return [];
  }
}

function store(storage: PresetStorage | null, presets: SettingsPreset[]): void {
  storage?.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets.map((p) => ({ name: p.name, values: p.values }))));
}

/** Saves (or overwrites) a custom preset. Built-in names are reserved. */
export function saveCustomPreset(
  storage: PresetStorage | null,
  name: string,
  values: Record<string, unknown>
): { ok: boolean; error?: string; presets: SettingsPreset[] } {
  const trimmed = name.trim();
  const presets = loadCustomPresets(storage);
  if (!trimmed) return { ok: false, error: "Enter a name for the preset", presets };
  if (BUILT_IN_PRESETS.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: false, error: `"${trimmed}" is a built-in preset, choose another name`, presets };
  }
  const next = presets.filter((p) => p.name !== trimmed);
  next.push({ name: trimmed, values: presetValues(values) });
  store(storage, next);
  return { ok: true, presets: next };
}

export function deleteCustomPreset(storage: PresetStorage | null, name: string): SettingsPreset[] {
  const next = loadCustomPresets(storage).filter((p) => p.name !== name);
  store(storage, next);
  return next;
}

/** JSON text of all custom presets, for sharing. */
export function exportPresets(presets: SettingsPreset[]): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, presets: presets.map((p) => ({ name: p.name, values: p.values })) },
    null,
    2
  );
}

/** Merges presets from an export file into the stored ones (same name: imported wins). */
export function importPresets(
  storage: PresetStorage | null,
  json: string
): { ok: boolean; error?: string; imported: number; presets: SettingsPreset[] } {
  const current = loadCustomPresets(storage);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: "The file is not valid JSON", imported: 0, presets: current };
  }
  const list = (parsed as { presets?: unknown })?.presets;
  if (!Array.isArray(list)) {
    return { ok: false, error: "No presets found in the file", imported: 0, presets: current };
  }
  const incoming = list
    .filter(isPreset)
    .filter((p) => !BUILT_IN_PRESETS.some((b) => b.name.toLowerCase() === p.name.trim().toLowerCase()))
    .map((p) => ({ name: p.name.trim(), values: presetValues(p.values as Record<string, unknown>) }));
  const names = new Set(incoming.map((p) => p.name));
  const next = [...current.filter((p) => !names.has(p.name)), ...incoming];
  store(storage, next);
  return { ok: true, imported: incoming.length, presets: next };
}

/** Name of the preset whose values all match the form, or null ("custom settings"). */
export function matchingPreset(
  formData: Record<string, unknown>,
  presets: readonly SettingsPreset[]
): string | null {
  for (const preset of presets) {
    const entries = Object.entries(preset.values);
    if (entries.length > 0 && entries.every(([k, v]) => sameValue(formData[k], v))) return preset.name;
  }
  return null;
}
