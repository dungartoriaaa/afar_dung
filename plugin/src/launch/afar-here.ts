import type { EngineInterface } from 'claude-code'
import { cacheParts } from '../update/install'
import { isInside, normalPath, pathKey } from './places'
import { claudeHome, type ClaudeHome } from './projects'

// A plugin installed for one project only (`--scope local` or `project`) is on
// in that folder alone: a session the phone starts in any other folder, a new
// one inside it among them, would run without Afar, never reach the phone and
// read as closed while it waits at a prompt. A terminal start turns Afar on
// for that session alone (Claude Code's `--settings`) and writes no settings
// file (Claude Code may note the plugin in its own install records, as for
// any plugin a flag enables); Claude Desktop takes no such flag, so a start
// there is refused, as is any start in a folder whose own settings turn Afar off.

/** The marketplace id of this loaded copy. Claude Code can load a directory marketplace directly from its source. */
async function ownPluginId($: EngineInterface): Promise<string | undefined> {
  let root: string
  try { root = $.plugin.root } catch { return undefined }
  const parts = typeof root === 'string' && root ? cacheParts(root) : undefined
  if (parts) return parts.plugin + '@' + parts.marketplace
  const name = $.plugin.name
  if (!root || !name || !/^[\w.-]+$/.test(name)) return undefined
  const current = await claudeHome($)
  if (!current) return undefined
  const { separator, isWindows } = current
  const plugins = (await $.env.get('CLAUDE_CODE_PLUGIN_CACHE_DIR')) || current.config + separator + 'plugins'
  const known = await jsonFile<Record<string, { installLocation?: string; source?: { source?: string } }>>($,
    plugins + separator + 'known_marketplaces.json')
  for (const [market, entry] of Object.entries(known ?? {})) {
    if (entry?.source?.source !== 'directory' || typeof entry.installLocation !== 'string' || !/^[\w.-]+$/.test(market)) continue
    const base = normalPath(entry.installLocation, isWindows)
    if (!isInside(root, base, isWindows)) continue
    const manifest = await jsonFile<{ name?: string; plugins?: { name?: string; source?: unknown }[] }>($,
      base + separator + '.claude-plugin' + separator + 'marketplace.json')
    if (manifest?.name !== market || !Array.isArray(manifest.plugins)) continue
    const loaded = manifest.plugins.some(p => p?.name === name && typeof p.source === 'string' &&
      p.source.startsWith('./') && pathKey(base + separator + p.source.slice(2), isWindows) === pathKey(root, isWindows))
    if (loaded) return name + '@' + market
  }
  return undefined
}

async function jsonFile<T>($: EngineInterface, path: string): Promise<T | undefined> {
  try { return JSON.parse(await $.fs.read(path)) as T } catch { return undefined }
}

/** What a settings file's `enabledPlugins` says of `id`: on, off, or nothing. */
function saysOf(text: string | undefined, id: string): boolean | undefined {
  if (!text) return undefined
  try {
    const value: unknown = (JSON.parse(text) as { enabledPlugins?: Record<string, unknown> } | null)?.enabledPlugins?.[id]
    return typeof value === 'boolean' ? value : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether Afar runs in a new session in `folder`: `on` when the person's own
 * settings or the folder's turn it on there (or this Afar cannot tell its id),
 * `off` when the folder turns it off, which a start from the phone does not
 * overrule, else the id a terminal start turns on for that session alone.
 */
export async function afarThere($: EngineInterface, where: ClaudeHome, folder: string): Promise<'on' | 'off' | { turnOn: string }> {
  const id = await ownPluginId($)
  if (!id) return 'on'
  const project = folder.replace(/[\\/]+$/, '') + where.separator + '.claude' + where.separator
  const read = (file: string) => $.fs.read(file).catch(() => undefined)
  const [user, shared, local] = await Promise.all([read(where.config + where.separator + 'settings.json'), read(project + 'settings.json'),
    read(project + 'settings.local.json')])
  const enabled = saysOf(local, id) ?? saysOf(shared, id) ?? saysOf(user, id)
  if (enabled === undefined) return { turnOn: id }
  return enabled ? 'on' : 'off'
}

/** Claude Code's flag that turns the plugin `id` on for one session; none without an id. */
export function turnOnArguments(id: string | undefined): string[] {
  return id ? ['--settings', JSON.stringify({ enabledPlugins: { [id]: true } })] : []
}
