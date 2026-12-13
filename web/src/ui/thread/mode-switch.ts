import type { LockMethod } from "../../app/lock";
import type { SettingRow } from "../../model/types";

/**
 * How much each permission mode does without asking, in Claude Desktop's order
 * (the computer's copy is in plugin/src/mirror/modes.ts). `dontAsk` allows
 * nothing a rule does not, as default does.
 */
const REACH = new Map<string, number>([
  ["plan", 0], ["default", 1], ["dontAsk", 1], ["acceptEdits", 2], ["auto", 3], ["bypassPermissions", 4],
]);

/** True when `to` lets Claude do more without asking than `from`; a mode the phone does not know counts as the most. */
export function widensMode(from: string, to: string): boolean {
  return (REACH.get(to) ?? Infinity) > (REACH.get(from) ?? -1);
}

/**
 * How the phone confirms a mode that does more, as it confirms an approval:
 * the phone's screen lock where the app lock has a passkey, else a hold.
 */
export function confirmWay(lock: LockMethod | undefined): "passkey" | "hold" {
  return lock === "passkey" ? "passkey" : "hold";
}

/**
 * `/plan` typed alone (in any case, as Claude Code folds it) is the mode menu's Plan choice: "plan" where the
 * computer offers that mode now, as the menu would send it; else undefined, and the command goes to the computer,
 * which refuses it as one that runs only there. `/plan` with words after it stays a command.
 */
export function typedMode(name: string, args: string | undefined, rows: readonly SettingRow[]): "plan" | undefined {
  if (name.toLowerCase() !== "plan" || args?.trim()) return undefined;
  const row = rows.find(r => r.key === "permissionMode");
  if (!row) return undefined;
  const choice = row.choices?.find(c => c.value === "plan");
  const isOffered = row.choices ? choice !== undefined && choice.disabled === undefined : row.options?.includes("plan") === true;
  return isOffered || row.value === "plan" ? "plan" : undefined;
}
