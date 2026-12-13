import type { IconName } from "../icons";

/** Claude Code's own tools. */
const TOOL_ICONS: Record<string, IconName> = {
  Bash: "terminal",
  PowerShell: "terminal",
  Read: "fileText",
  Edit: "pencil",
  Write: "pencil",
  NotebookEdit: "pencil",
  Grep: "magnifier",
  Glob: "magnifier",
  WebFetch: "globe",
  WebSearch: "globe",
  TodoWrite: "listChecks",
  Agent: "robot",
  Task: "robot",
  // Claude Desktop's: files Claude sends the person.
  SendUserFile: "file",
};

/** Afar's own browser tools (`mcp__afar__browser_*`), by what each does to the page. */
const AFAR_BROWSER_ICONS: Record<string, IconName> = {
  browser_choose_profile: "chrome",
  browser_tabs: "chrome",
  browser_keep_tab: "chrome",
  browser_status: "chrome",
  browser_open: "globe",
  browser_navigate: "globe",
  browser_read: "eye",
  browser_text: "eye",
  browser_find: "magnifier",
  browser_act: "cursorClick",
  browser_screenshot: "image",
};

const AFAR_PREFIX = "mcp__afar__";

/** The icon a tool row starts with. */
export function toolIcon(tool: string): IconName {
  if (TOOL_ICONS[tool]) return TOOL_ICONS[tool];
  const afar = tool.startsWith(AFAR_PREFIX) ? AFAR_BROWSER_ICONS[tool.slice(AFAR_PREFIX.length)] : undefined;
  if (afar) return afar;
  if (tool.startsWith("mcp__") && tool.includes("browser")) return "cursorClick";
  if (tool.startsWith("mcp__")) return "puzzle";
  return "wrench";
}
