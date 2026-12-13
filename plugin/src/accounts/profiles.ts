import type { EngineInterface } from 'claude-code'
import type { Account } from '../vendor/deps.js'
import { privateFolder } from '../compat/files'
import { versionedStore, versionOf } from '../compat/store'
import { pathKey } from '../launch/places'
import { lastName } from '../launch/projects'
import type { AccountRoots } from './roots'

// Claude Code profiles: the default one (`~/.claude`) and the ones Afar added,
// each a folder Claude Code is pointed at with CLAUDE_CONFIG_DIR and signed in
// to with its own /login. Afar keeps each added profile's label and folder in
// its store, and reads the email and organization Claude Code recorded, never
// a credential.

const STORE = 'accounts.profiles'
type Stored = { id: string; label: string; folder: string; addedAt: number }

export type Profile = {
  id: string
  label: string
  /** The CLAUDE_CONFIG_DIR that selects it; absent for the default profile. */
  configDir?: string
  /** Claude Code's folder for it, `~/.claude` for the default. */
  config: string
  /** Its `.claude.json`, where Claude Code records the sign-in's account and trusted folders. */
  settingsFile: string
  isDefault: boolean
  isCurrent: boolean
} & Recorded

export type Recorded = {
  email?: string
  /** The organization's name, only for a Team, Enterprise or Console organization. */
  organization?: string
  isOrganization: boolean
}

export const DEFAULT_ID = 'default'
const LABEL_MOST = 32

/**
 * The account Claude Code recorded at the profile's sign-in (`oauthAccount`).
 * A personal plan's organization is named after its email ("me@example.com's
 * Organization"); any other name, or a seat (Team and Enterprise give one),
 * is an organization a conversation leaves only after the person says yes.
 */
export function recordedAccount(settings: unknown): Recorded {
  const account = (settings as { oauthAccount?: Record<string, unknown> } | null)?.oauthAccount
  if (!account || typeof account !== 'object') return { isOrganization: false }
  const email = typeof account.emailAddress === 'string' && account.emailAddress ? account.emailAddress : undefined
  const name = typeof account.organizationName === 'string' ? account.organizationName.trim() : ''
  const hasSeat = typeof account.seatTier === 'string' && account.seatTier !== ''
  const isPersonal = /'s organization$/i.test(name)
  const isOrganization = hasSeat || (name !== '' && !isPersonal)
  return { ...(email && { email }), ...(isOrganization && name && { organization: name }), isOrganization }
}

async function readRecorded($: EngineInterface, file: string): Promise<Recorded> {
  try {
    return recordedAccount(JSON.parse(await $.fs.read(file)))
  } catch {
    return { isOrganization: false }
  }
}

async function stored($: EngineInterface): Promise<Stored[]> {
  const value = await versionedStore($).get(STORE)
  return Array.isArray(value) ? (value as Stored[]).filter(p => p && typeof p.id === 'string' && typeof p.folder === 'string') : []
}

async function editStored($: EngineInterface, edit: (list: Stored[]) => Stored[]): Promise<void> {
  for (;;) {
    const held = await versionedStore($).get(STORE, { isVersioned: true })
    const list = Array.isArray(held.value) ? held.value as Stored[] : []
    if ((await versionedStore($).set(STORE, edit(list), { ifVersion: held.version })).isSet) return
  }
}

/**
 * Every profile: the default, the added ones, and this process's own folder
 * when it is neither (a CLAUDE_CONFIG_DIR the person set themselves), each
 * with what Claude Code recorded about its sign-in.
 */
export async function listProfiles($: EngineInterface, roots: AccountRoots): Promise<Profile[]> {
  const { current } = roots
  const { isWindows, separator } = current
  const key = (folder: string) => pathKey(folder, isWindows)
  const here = key(current.configDir ?? roots.defaultConfig)
  const found: Omit<Profile, 'isCurrent' | keyof Recorded>[] = [
    { id: DEFAULT_ID, label: 'Default', config: roots.defaultConfig, settingsFile: roots.defaultSettings, isDefault: true },
    ...(await stored($)).map(p => ({
      id: p.id, label: p.label, configDir: p.folder, config: p.folder, settingsFile: p.folder + separator + '.claude.json',
      isDefault: false,
    })),
  ]
  if (current.configDir && !found.some(p => key(p.config) === here)) {
    found.push({
      id: 'folder-' + versionOf(here).toString(16), label: lastName(current.configDir, isWindows), configDir: current.configDir,
      config: current.configDir, settingsFile: current.settingsFile, isDefault: false,
    })
  }
  return Promise.all(found.map(async p => ({ ...p, isCurrent: key(p.config) === here, ...(await readRecorded($, p.settingsFile)) })))
}

/** A profile named by its label, whatever the case, or by its id. */
export function findProfile(profiles: readonly Profile[], name: string): Profile | undefined {
  const wanted = name.trim().toLowerCase()
  return profiles.find(p => p.label.toLowerCase() === wanted) ?? profiles.find(p => p.id === wanted)
}

/** The accounts as a phone lists them; `preferredId`, the one its new sessions start under (dashboard, New sessions use). */
export function accountsList(profiles: readonly Profile[], preferredId?: string): { v: 1; type: 'accounts.list'; accounts: Account[] } {
  return {
    v: 1, type: 'accounts.list', accounts: profiles.map(p => ({
      accountId: p.id, label: p.label,
      ...(p.email && { email: p.email }), ...(p.organization && { organization: p.organization }),
      ...(p.isOrganization && { isOrganization: true }), ...(p.isDefault && { isDefault: true }),
      ...(p.id === preferredId && { isPreferred: true }),
    })),
  }
}

/**
 * A label as typed, tidied: one line, single spaces; undefined when empty,
 * too long, holding control characters, or a word `/afar account` takes itself.
 */
export function cleanLabel(label: string): string | undefined {
  const tidy = label.replace(/\s+/g, ' ').trim()
  if (!tidy || tidy.length > LABEL_MOST || /[\u0000-\u001f\u007f]/.test(label)) return undefined
  return /^(add|remove)$/i.test(tidy) ? undefined : tidy
}

/** A folder name for the label: plain lower-case letters and digits. */
export function folderName(label: string): string {
  return label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'account'
}

/**
 * The settings a new profile takes from the person's: how Claude Code looks and
 * answers, what it may do (permissions and sandbox, so a new account is never
 * less guarded), and the plugins they enabled, Afar among them. Nothing else:
 * never `env`, `hooks`, a status line, a helper or any other setting that runs
 * a command, picks a sign-in, or can carry a key, a header or a proxy's
 * password. Those stay with the account they were set up for.
 */
const COPIED_SETTINGS = ['$schema', 'model', 'theme', 'outputStyle', 'alwaysThinkingEnabled', 'includeCoAuthoredBy', 'cleanupPeriodDays',
  'spinnerTipsEnabled', 'permissions', 'sandbox', 'enabledPlugins']

/** The person's settings for a new profile, without anything of their sign-in; undefined when they cannot be read as settings. */
export function settingsForProfile(text: string): string | undefined {
  let settings: unknown
  try {
    settings = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return undefined
  const from = settings as Record<string, unknown>
  const copy = Object.fromEntries(COPIED_SETTINGS.filter(key => Object.hasOwn(from, key)).map(key => [key, from[key]]))
  return JSON.stringify(copy, null, 2) + '\n'
}

export type AddRefusal = 'bad-label' | 'taken' | 'failed'

/**
 * A new profile folder with the person's settings (their plugin list, the
 * enabled Afar included, comes with them), recorded under `label`. Claude
 * Code makes everything else there at its first start, the sign-in included.
 */
export async function addProfile($: EngineInterface, roots: AccountRoots, label: string): Promise<{ profile: Profile } | { reason: AddRefusal }> {
  const name = cleanLabel(label)
  if (!name) return { reason: 'bad-label' }
  const profiles = await listProfiles($, roots)
  if (profiles.some(p => p.label.toLowerCase() === name.toLowerCase())) return { reason: 'taken' }
  const { separator } = roots.current
  const base = folderName(name)
  let id = base
  for (let n = 2; profiles.some(p => p.id === id) || await $.fs.exists(roots.profiles + separator + id).catch(() => true); n++) {
    if (n > 20) return { reason: 'failed' }
    id = base + '-' + n
  }
  const folder = roots.profiles + separator + id
  // A sign-in will live here: on macOS and Linux both folders are this user's alone.
  if (!(await privateFolder($, roots.profiles, true)) || !(await privateFolder($, folder, true))) return { reason: 'failed' }
  const source = await $.fs.read(roots.current.config + separator + 'settings.json').catch(() => '{}')
  try {
    await $.fs.write(folder + separator + 'settings.json', settingsForProfile(source) ?? '{}\n')
  } catch {
    return { reason: 'failed' }
  }
  await editStored($, list => [...list.filter(p => p.id !== id), { id, label: name, folder, addedAt: Date.now() }])
  const profile = (await listProfiles($, roots)).find(p => p.id === id)
  return profile ? { profile } : { reason: 'failed' }
}

/** Afar forgets an added profile; its folder and sign-in stay where they are. */
export async function forgetProfile($: EngineInterface, id: string): Promise<void> {
  await editStored($, list => list.filter(p => p.id !== id))
}
