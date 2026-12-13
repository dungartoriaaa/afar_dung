import { t } from "../../i18n";

/**
 * "3 agents working · 1 command in the background": what still works besides the turn, as Claude Code counts
 * it, for the agents bar, their list and the home row; empty when nothing does.
 */
export function workSummary(agents: number, commands: number): string {
  return [
    ...(agents ? [agents === 1 ? t("agents.workingOne") : t("agents.working", { count: agents })] : []),
    ...(commands ? [commands === 1 ? t("agents.commandsWorkingOne") : t("agents.commandsWorking", { count: commands })] : []),
  ].join(" · ");
}
