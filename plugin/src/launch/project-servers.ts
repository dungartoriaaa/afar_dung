import type { EngineInterface } from 'claude-code'
import { isRoot, parentOf } from './places'

// MCP servers from `.mcp.json` files ("project" scope) that the person never
// approved. In a terminal Claude Code asks about each before it starts; in
// print mode (`-p`, launch/headless.ts) 2.1.287 to 2.1.335 approve every one
// on their own while the project setting source is loaded. A session with no
// window then starts without that source, so no project server runs in it.

/** Claude Code's arguments that keep the project setting source, and with it every `.mcp.json` server, out. */
export const WITHOUT_PROJECT_SOURCE = ['--setting-sources', 'user,local'] as const

type Approvals = { all: boolean; names: Set<string>; refused: Set<string> }

/**
 * Whether a `.mcp.json` in `folder` or a folder above it (not the root, as
 * Claude Code reads them) names a server the person has not approved in their
 * user settings or the folder's local settings, where Claude Code's own dialog
 * records a yes. One that cannot be read counts as not approved.
 */
export async function hasUnapprovedServers($: EngineInterface, folder: string, configFolder: string, isWindows: boolean): Promise<boolean> {
  const separator = isWindows ? '\\' : '/'
  const names: string[] = []
  for (let at: string | undefined = folder; at && !isRoot(at, isWindows); at = parentOf(at, isWindows)) {
    const file = at + separator + '.mcp.json'
    if (!(await $.fs.exists(file).catch(() => true))) continue
    const servers = (await readJson($, file))?.mcpServers
    if (!servers || typeof servers !== 'object') return true
    names.push(...Object.keys(servers))
  }
  if (!names.length) return false
  const approvals = await approved($, [configFolder + separator + 'settings.json',
    folder + separator + '.claude' + separator + 'settings.local.json'])
  return names.some(name => !approvals.refused.has(name) && !approvals.all && !approvals.names.has(name))
}

/** What the settings files say about `.mcp.json` servers; an unreadable one approves nothing. */
async function approved($: EngineInterface, files: string[]): Promise<Approvals> {
  const result: Approvals = { all: false, names: new Set(), refused: new Set() }
  for (const file of files) {
    const settings = await readJson($, file)
    if (!settings) continue
    if (settings.enableAllProjectMcpServers === true) result.all = true
    for (const name of strings(settings.enabledMcpjsonServers)) result.names.add(name)
    for (const name of strings(settings.disabledMcpjsonServers)) result.refused.add(name)
  }
  return result
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

async function readJson($: EngineInterface, file: string): Promise<Record<string, unknown> | undefined> {
  try {
    const parsed: unknown = JSON.parse(await $.fs.read(file))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}
