import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import type { RowChoice, SettingRow } from "../../model/types";

/**
 * One line under each permission mode, in Claude Desktop's words for its mode
 * menu (2026-12); Don't ask, which Desktop does not offer, in the same voice.
 */
const MODE_NOTES: Record<string, MessageKey> = {
  default: "desk.modeNote.default",
  acceptEdits: "desk.modeNote.acceptEdits",
  plan: "desk.modeNote.plan",
  auto: "desk.modeNote.auto",
  dontAsk: "desk.modeNote.dontAsk",
  bypassPermissions: "desk.modeNote.bypassPermissions",
};

/** What a permission mode does, in a line; undefined for one the phone does not know. */
export function modeNote(value: string): string | undefined {
  const key = MODE_NOTES[value];
  return key ? t(key) : undefined;
}

/** Choices that read better in the phone's own words than spelled out from their value, by row and value. */
const CHOICE_LABELS: Record<string, MessageKey> = {
  "model/opusplan": "sheet.modelOpusPlan",
  "permissionMode/default": "sheet.modeDefault",
  "permissionMode/plan": "sheet.modePlan",
  "permissionMode/acceptEdits": "sheet.modeAcceptEdits",
  "permissionMode/auto": "sheet.modeAuto",
  "permissionMode/dontAsk": "sheet.modeDontAsk",
  "permissionMode/bypassPermissions": "sheet.modeBypass",
  "effort/low": "sheet.effortLow",
  "effort/medium": "sheet.effortMedium",
  "effort/high": "sheet.effortHigh",
  "effort/xhigh": "sheet.effortXhigh",
  "effort/max": "sheet.effortMax",
  "effort/auto": "sheet.effortAuto",
  "fast/on": "sheet.on",
  "fast/off": "sheet.off",
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "acceptEdits" reads "Accept edits", "opus[1m]" reads "Opus 1M"; words the computer sends stay as they are. */
export function optionLabel(value: string): string {
  const [, base = value, wide] = /^(.*?)(\[1m\])?$/i.exec(value) ?? [];
  const spaced = base.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return capitalize(base === spaced ? base : spaced) + (wide ? " 1M" : "");
}

/** A model id as Claude Code reports one: `claude-opus-5-5`, `claude-haiku-4-5-20251001`, `claude-opus-5-5[1m]`. */
const MODEL_ID = /^claude-([a-z0-9-]+?)(-\d{8})?(\[1m\])?$/i;

/** "Opus 5.5" for `claude-opus-5-5`, "Opus 5.5 1M" for its 1M variant, "Sonnet 3.5" for `claude-3-5-sonnet-…`; undefined for anything else. */
export function modelName(id: string): string | undefined {
  const [, body, , wide] = MODEL_ID.exec(id) ?? [];
  if (!body) return undefined;
  const words = body.split("-");
  const family = words.find(word => /^[a-z]+$/i.test(word));
  const version = words.filter(word => /^\d{1,2}$/.test(word)).join(".");
  if (!family || words.some(word => word !== family && !/^\d{1,2}$/.test(word))) return undefined;
  return capitalize(family) + (version ? ` ${version}` : "") + (wide ? " 1M" : "");
}

/** One choice of a settings row as the phone shows it; an empty value (one the computer cannot read) shows nothing. */
export function choiceLabel(rowKey: string, value: string): string {
  const own = CHOICE_LABELS[`${rowKey}/${value}`];
  return own ? t(own) : (rowKey === "model" && modelName(value)) || optionLabel(value);
}

/**
 * A choice in a menu: the model's name with its version where the computer
 * says which model it runs ("Opus 5.5"), `default` as Claude Code's menu
 * names it, with the model it resolves to as `detail` where known.
 */
export function menuChoice(rowKey: string, choice: RowChoice): { label: string; detail?: string } {
  const name = rowKey === "model" && choice.model ? modelName(choice.model) : undefined;
  if (rowKey === "model" && choice.value === "default") return { label: t("sheet.modelDefault"), ...(name && { detail: name }) };
  const label = name ?? choiceLabel(rowKey, choice.value);
  if (rowKey !== "permissionMode") return { label };
  // As the computer's own mode menu: "Auto (Recommended)" where it marks one, and what each mode does.
  const note = modeNote(choice.value);
  return { label: choice.recommended ? t("sheet.modeRecommended", { mode: label }) : label, ...(note && { detail: note }) };
}

/** What a row is set to now, in a few words: the model it runs on where the computer says ("Opus 5.5", for `default` too). */
export function valueLabel(row: Pick<SettingRow, "key" | "value" | "choices">): string {
  const value = String(row.value);
  if (row.key === "fast" && value !== "on" && value !== "off") return t("sheet.unknown");
  const id = row.key === "model" ? row.choices?.find(c => c.value === value)?.model : undefined;
  return (id && modelName(id)) || choiceLabel(row.key, value);
}

/** "Opus 5.5 · High · Bypass permissions": the session's model, effort and mode, each one the computer says. */
export function pillText(rows: readonly Pick<SettingRow, "key" | "value" | "choices">[]): string | undefined {
  const shown = ["model", "effort", "permissionMode"].flatMap(key => {
    const row = rows.find(r => r.key === key);
    return row && String(row.value) ? [valueLabel(row)] : [];
  });
  return shown.length ? shown.join(" · ") : undefined;
}

/** True where the choice opens Claude Code's "More models" group: the first of it after the main ones. */
export function startsMore(choices: readonly RowChoice[], index: number): boolean {
  return choices[index]?.group === "more" && choices[index - 1]?.group !== "more";
}

/** Why the computer greys a choice; a reason a later computer adds reads as plainly unavailable. */
const REFUSALS: Record<string, MessageKey> = {
  computer: "sheet.modeOnComputer",
  settings: "sheet.modeOffInSettings",
  start: "sheet.modeBypassStart",
  consent: "sheet.modeConsent",
  desktop: "sheet.modeNotInDesktop",
  host: "sheet.modeAboveHost",
};

export function refusalLabel(reason: string): string {
  return t(REFUSALS[reason] ?? "sheet.choiceUnavailable");
}

/** A row's choices in the computer's order; from a computer that sends `options` alone, those, each one pickable. */
export function rowChoices(row: Pick<SettingRow, "options" | "choices">): RowChoice[] {
  return row.choices ?? (row.options ?? []).map(value => ({ value }));
}
