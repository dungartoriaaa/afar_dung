import type { EngineInterface } from 'claude-code'
import { desktopPathsOf } from '../accounts/desktop/folders'
import { desktopIdentity } from '../accounts/desktop/registry'
import { readRange, SESSION_ID } from '../accounts/transcripts'
import { features } from '../compat/features'
import type { Conversation } from './conversations'
import { isPlainAbsolute, pathKey } from './places'
import type { ClaudeHome } from './projects'
import { hostKind } from './route'
import type { Refresh } from './transcript-index'

// Desktop can give one sidebar entry a new Claude Code id. Only Desktop's
// own record ties the two together. A name, folder or date never does.
const MOST = 256
const FILE_BYTES = 256 * 1024
const TOTAL_BYTES = 16 * 1024 * 1024
const BATCH = 8
const isId = (id: unknown): id is string => typeof id === 'string' && SESSION_ID.test(id)
type Links = Map<string, string>
const reads = new WeakMap<Refresh, Promise<Links | undefined>>()

/** One account, one organization, no links. Keep just ids in memory for this index refresh. */
async function readLinks($: EngineInterface, where: ClaudeHome): Promise<Links | undefined> {
  if (await hostKind($) !== 'desktop' || !(await features($)).rangedRead) return
  const { isWindows, separator } = where
  const paths = desktopPathsOf(await $.env.get('CLAUDE_CODE_EXECPATH'), isWindows)
  if (!paths || !isPlainAbsolute(paths.data, isWindows)) return
  const { accountId } = await desktopIdentity($)
  if (!isId(accountId)) return
  async function plain(path: string, kind: 'file' | 'dir') {
    const stat = await $.fs.stat(path, { resolve: true })
    return stat.kind === kind && !stat.isLink && !!stat.realPath && pathKey(stat.realPath, isWindows) === pathKey(path, isWindows)
  }
  const root = paths.data + separator + 'claude-code-sessions'
  const account = root + separator + accountId
  if (!await plain(root, 'dir') || !await plain(account, 'dir')) return
  const orgs = (await $.fs.list(account)).filter(e => e.kind === 'dir')
  if (orgs.length !== 1 || orgs[0]!.isLink || !isId(orgs[0]!.name)) return
  const folder = account + separator + orgs[0]!.name
  if (!await plain(folder, 'dir')) return
  const files = (await $.fs.list(folder)).filter(e => e.name.startsWith('local_') && e.name.endsWith('.json'))
    .map(e => ({ ...e, size: e.size ?? 0 }))
  if (files.length > MOST || files.some(e => e.kind !== 'file' || e.isLink || !isId(e.name.slice(6, -5)) ||
    !Number.isSafeInteger(e.size) || e.size <= 0 || e.size > FILE_BYTES) ||
    files.reduce((n, e) => n + e.size, 0) > TOTAL_BYTES) return

  // An incomplete scan could miss a second claim on the same id. In doubt keep both rows.
  const claimed = new Set<string>()
  const prior: Links = new Map()
  for (let i = 0; i < files.length; i += BATCH) {
    const batch = await Promise.all(files.slice(i, i + BATCH).map(async file => {
      const path = folder + separator + file.name
      if (!await plain(path, 'file')) return
      const entry = JSON.parse(await readRange($, path, 0, file.size + 1))
      if (entry?.sessionId !== file.name.slice(0, -5) || !isId(entry.cliSessionId)) return
      const old: unknown = entry.priorCliSessionIds ?? []
      if (!Array.isArray(old) || old.length > MOST || !old.every(isId)) return
      return { current: entry.cliSessionId as string, old }
    }))
    for (const entry of batch) {
      if (!entry) return
      for (const id of [entry.current, ...entry.old]) {
        if (claimed.has(id)) return
        claimed.add(id)
        if (id !== entry.current) prior.set(id, entry.current)
      }
    }
  }
  return prior
}

/** Only drop a closed row when its replacement is itself visible in this project list. */
export async function withoutPriors($: EngineInterface, where: ClaudeHome, refresh: Refresh, all: Conversation[]): Promise<Conversation[]> {
  const desktop = all.filter(c => c.isDesktop)
  if (desktop.length < 2) return all
  let reading = reads.get(refresh)
  if (!reading) {
    reading = readLinks($, where).catch(() => undefined)
    reads.set(refresh, reading)
  }
  const prior = await reading
  if (!prior?.size) return all
  const shown = new Map<string, Conversation>()
  for (const c of all) {
    if (shown.has(c.sessionId)) return all
    shown.set(c.sessionId, c)
  }
  return all.filter(c => {
    if (!c.isDesktop || c.isOpen || c.isActive || !c.path) return true
    const current = shown.get(prior.get(c.sessionId) ?? '')
    return !current?.isDesktop || !current.path || pathKey(current.path, where.isWindows) !== pathKey(c.path, where.isWindows)
  })
}
