import type { SettingRow } from "./types";
import { widensMode } from "../ui/thread/mode-switch";

// What a new session starts with (model, effort, permission mode), as the
// computer offers them with its projects, and the person's last choices on
// each computer, kept on this phone so the next session starts the same way.

export type StartSettings = { model?: string; effort?: string; permissionMode?: string };

const KEYS = ["model", "effort", "permissionMode"] as const;
const storeKey = (room: string) => `afar:start-settings:${room}`;

/** Whether the computer lets a new session start with `value` for this row now. */
function isOffered(row: SettingRow, value: string): boolean {
  const choice = row.choices?.find(c => c.value === value);
  return choice ? choice.disabled === undefined : (row.options ?? []).includes(value);
}

/**
 * The rows for a new session started in `environment` (`terminal`, `desktop`): the computer sends one row per place
 * where they differ, each named; a row without a place holds everywhere. With no place picked, the first of each key,
 * as an older phone reads them.
 */
export function rowsFor(rows: readonly SettingRow[], environment: string | undefined): SettingRow[] {
  const fits = (r: SettingRow) => r.environment === undefined || r.environment === environment;
  return rows.filter((r, i) => {
    const first = rows.findIndex(o => o.key === r.key && (environment === undefined || fits(o)));
    return first === i || (first === -1 && rows.findIndex(o => o.key === r.key) === i);
  });
}

/** The picks the computer still offers; one it dropped falls back to its default. */
export function startChoices(offered: readonly SettingRow[], picked: StartSettings): StartSettings {
  const kept: StartSettings = {};
  for (const key of KEYS) {
    const row = offered.find(r => r.key === key);
    if (!row) continue;
    const value = picked[key];
    if (value !== undefined && isOffered(row, value)) kept[key] = value;
    // Without an explicit mode Desktop inherits its host's mode, which can be wider than the one shown.
    else if (key === "permissionMode" && row.environment === "desktop" && typeof row.value === "string" && isOffered(row, row.value)) {
      kept.permissionMode = row.value;
    }
  }
  return kept;
}

/** The offered rows with the person's picks as their values, for the composer's status line. */
export function startRows(offered: readonly SettingRow[], picked: StartSettings): SettingRow[] {
  const kept = startChoices(offered, picked);
  return offered.filter(r => (KEYS as readonly string[]).includes(r.key))
    .map(r => ({ ...r, value: kept[r.key as keyof StartSettings] ?? r.value }));
}

/** Model and effort carry over. A mode carries over only if this computer still offers it for this
 * environment and it grants no more than the default the computer reports now. */
function remembered(settings: StartSettings, offered: readonly SettingRow[]): StartSettings {
  const { permissionMode, ...rest } = settings;
  const row = offered.find(r => r.key === "permissionMode");
  return permissionMode && row && typeof row.value === "string" && isOffered(row, permissionMode) && !widensMode(row.value, permissionMode)
    ? settings : rest;
}

export function readStartSettings(room: string | undefined, offered: readonly SettingRow[], storage: Pick<Storage, "getItem"> = localStorage): StartSettings {
  if (!room) return {};
  try {
    const value: unknown = JSON.parse(storage.getItem(storeKey(room)) ?? "{}");
    if (typeof value !== "object" || value === null) return {};
    const read: StartSettings = {};
    for (const key of KEYS) {
      const v = (value as Record<string, unknown>)[key];
      if (typeof v === "string" && v) read[key] = v;
    }
    return remembered(read, offered);
  } catch {
    return {};
  }
}

export function forgetStartSettings(room: string): void {
  localStorage.removeItem(storeKey(room));
}

export function keepStartSettings(room: string | undefined, settings: StartSettings, offered: readonly SettingRow[], storage: Pick<Storage, "setItem"> = localStorage): void {
  if (!room) return;
  try {
    storage.setItem(storeKey(room), JSON.stringify(remembered(settings, offered)));
  } catch {
    // Storage full: the choice still holds while the app stays open.
  }
}
