const AFAR = "afar";

/** A name in words, as a row reads it: `update_plan` and `updatePlan` are "Update plan". */
function words(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * How a tool row names its tool: Claude's label, and for an MCP tool
 * (`mcp__<server>__<tool>`) the server as a muted tag. A computer that only
 * named the tool gets its name in words; Afar's own tools need no tag.
 */
export function stepLabel(title: string, tool: string): { title: string; server?: string } {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (!match) return { title };
  // A plugin's server is named `plugin_<plugin>_<server>`: the plugin's name says it.
  const server = /^plugin_([^_]+)_/.exec(match[1]!)?.[1] ?? match[1]!;
  const named = !title || title === tool ? words(match[2]!) : title;
  return server === AFAR ? { title: named } : { title: named, server };
}
