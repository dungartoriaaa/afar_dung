import type { SettingRow } from "../../model/types";
import { choiceLabel, valueLabel } from "../thread/setting-labels";

/**
 * The model button's words under the desktop composer, as Claude Desktop puts
 * them: the model, then its effort, quieter. An effort the computer cannot
 * read (an empty value) is left out.
 */
export function footerLabel(model: SettingRow, effort?: SettingRow): { model: string; effort?: string } {
  const level = effort && String(effort.value) ? choiceLabel("effort", String(effort.value)) : undefined;
  return { model: valueLabel(model), ...(level && { effort: level }) };
}

/** The engine can offer fast mode without reporting its current state. */
export const isFastOn = (row: Pick<SettingRow, "value">) =>
  row.value === "on" ? true : row.value === "off" ? false : undefined;
