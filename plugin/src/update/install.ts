import type { EngineInterface } from 'claude-code'

import { REPOSITORY } from './release'

// How this Afar was installed, read from Claude Code's own records. A plugin
// installed from a marketplace runs from Claude Code's plugin cache,
// `<plugins>/cache/<marketplace>/<plugin>/<version>`, and
// `<plugins>/known_marketplaces.json` says where that marketplace comes from.
// Only a marketplace that is the public GitHub repository updates in one step;
// a folder or zip marketplace, or `--plugin-dir`, is updated by hand.

export type Install =
  | { kind: 'github'; marketplace: string; plugin: string; plugins: string; separator: string }
  | { kind: 'folder' }
  | { kind: 'unknown' }

type Source = { source?: unknown; repo?: unknown; url?: unknown }

/** Whether a marketplace source is this repository on GitHub, by `owner/repo` or by its git address. */
export function isGitHubSource(source: Source | undefined): boolean {
  if (!source) return false
  const repo = REPOSITORY.toLowerCase()
  if (source.source === 'github') return typeof source.repo === 'string' && source.repo.toLowerCase().replace(/\.git$/, '') === repo
  if (source.source === 'git' || source.source === 'url') {
    if (typeof source.url !== 'string') return false
    const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+\/[^/\s#?]+?)(?:\.git)?\/?$/i.exec(source.url.trim())
    return match?.[1]?.toLowerCase() === repo
  }
  return false
}

/** The plugin cache parts of a plugin folder: undefined for a folder outside Claude Code's plugin cache. */
export function cacheParts(root: string): { plugins: string; marketplace: string; plugin: string; separator: string } | undefined {
  const separator = root.includes('\\') ? '\\' : '/'
  const parts = root.replace(/[\\/]+$/, '').split(/[\\/]/)
  if (parts.length < 5 || parts.at(-4)?.toLowerCase() !== 'cache') return undefined
  const marketplace = parts.at(-3)!
  const plugin = parts.at(-2)!
  if (!/^[\w.-]+$/.test(marketplace) || !/^[\w.-]+$/.test(plugin)) return undefined
  return { plugins: parts.slice(0, -4).join(separator), marketplace, plugin, separator }
}

/** How the code this process runs was installed; `unknown` when Claude Code's records cannot be read. */
export async function installKind($: EngineInterface): Promise<Install> {
  let root: string
  try { root = $.plugin.root } catch { return { kind: 'unknown' } }
  if (typeof root !== 'string' || !root) return { kind: 'unknown' }
  const parts = cacheParts(root)
  if (!parts) return { kind: 'folder' }
  const text = await $.fs.read(parts.plugins + parts.separator + 'known_marketplaces.json').catch(() => undefined)
  if (typeof text !== 'string') return { kind: 'unknown' }
  let known: Record<string, { source?: Source } | undefined>
  try { known = JSON.parse(text) as typeof known } catch { return { kind: 'unknown' } }
  const entry = known && typeof known === 'object' ? known[parts.marketplace] : undefined
  if (!entry) return { kind: 'unknown' }
  return isGitHubSource(entry.source) ? { kind: 'github', ...parts } : { kind: 'folder' }
}

/**
 * The version Claude Code installed for `<plugin>@<marketplace>` as its
 * records say now (installed_plugins.json): after an update, the new one;
 * the highest when several scopes hold it.
 */
export async function installedVersion($: EngineInterface, install: Extract<Install, { kind: 'github' }>,
  isNewer: (a: string, b: string) => boolean): Promise<string | undefined> {
  const text = await $.fs.read(install.plugins + install.separator + 'installed_plugins.json').catch(() => undefined)
  if (typeof text !== 'string') return undefined
  try {
    const records = JSON.parse(text) as { plugins?: Record<string, { version?: unknown }[] | undefined> }
    const rows = records.plugins?.[`${install.plugin}@${install.marketplace}`]
    const versions = (Array.isArray(rows) ? rows : []).map(row => row?.version).filter((v): v is string => typeof v === 'string')
    return versions.reduce<string | undefined>((best, v) => (best === undefined || isNewer(v, best) ? v : best), undefined)
  } catch {
    return undefined
  }
}

/** The steps that move a folder or zip install to the GitHub marketplace, keeping the plugin's data (same id, afar@afar). */
export const SWITCH_STEPS = 'claude plugin uninstall afar@afar --keep-data, then claude plugin marketplace remove afar, ' +
  `claude plugin marketplace add ${REPOSITORY} and claude plugin install afar@afar, then /reload-plugins in each open session`

/** How to move to the GitHub marketplace, as one sentence and its last word. */
export const SWITCH_HOW = `To get updates from GitHub in one step, run ${SWITCH_STEPS}. Pairings, sessions and settings stay.`

export const SWITCH_LINE = 'This Afar was installed from a folder or a zip, so it cannot update itself. ' + SWITCH_HOW
