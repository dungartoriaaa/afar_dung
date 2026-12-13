import { t } from "../../i18n";
import { filterLabel, type FilterChoice, type ProjectFilter } from "../../model/project-filter";

/** The filter as its chip reads: "All projects", "shop-api + site", or "3 projects". */
export function filterText(filter: ProjectFilter): string {
  const label = filterLabel(filter);
  if (label.kind === "all") return t("filter.all");
  if (label.kind === "names") return label.names.join(" + ");
  return t("filter.count", { count: label.count });
}

/** "1 other project active", "3 other projects active". */
export const othersText = (count: number) => (count === 1 ? t("filter.othersActiveOne") : t("filter.othersActive", { count }));

/** "1 session", "12 sessions". */
export const sessionsText = (count: number) => (count === 1 ? t("filter.sessionsOne") : t("filter.sessions", { count }));

/** The choices whose name or folder holds the search, as typed. */
export function matchingChoices(choices: readonly FilterChoice[], query: string): readonly FilterChoice[] {
  const q = query.trim().toLowerCase();
  return q ? choices.filter(c => `${c.name}\n${c.folder}`.toLowerCase().includes(q)) : choices;
}
