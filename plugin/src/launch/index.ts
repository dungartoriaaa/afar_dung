import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { homeOf } from '../accounts/open'
import { DEFAULT_ID, listProfiles } from '../accounts/profiles'
import { accountRoots } from '../accounts/roots'
import { createFolder, removeCreated, type CreatedPath } from '../files/created'
import { desktopPrompt, openInDesktop, type DesktopRefusal } from './desktop'
import { closedLanding } from './folders'
import { openHeadless, openTerminalOrWindowless } from './headless'
import { isFolderName, isPlainAbsolute, normalPath, pathKey } from './places'
import { claudeHome, homePlace, isFolder, knownFolder, projectPlaces, type ClaudeHome } from './projects'
import { claimRequest, settleRequest, type Opened } from './requests'
import { launchSettings, newSessionRows, type LaunchSettings } from './settings'
import { claudeCommand, firstPrompt, type LaunchProfile, type Launched } from './terminal'
import { hostKind, routeOf, type HostKind } from './route'
import { delegateStart } from './delegate'
import { afarThere } from './afar-here'
import { keepLastEnvironment } from './environments'
import { saveStart, startTrace, type StartTrace } from './last-start'
import { rememberPlace } from './remembered'
import { recordTrust } from './trust'
import { folderProject } from '../files/project'
import { saveUploadsIn, withFiles } from '../files/uploads'
import { photoPaths, withPhotos } from '../mirror/media'
import { shortenFolder } from '../mirror/registry'

// A phone asks for a new session: whichever Claude Code session on this
// computer reads the request starts another one. The environment the phone
// picked decides how, else the kind of host (launch/route.ts): in Claude
// Desktop from a session Desktop runs (launch/desktop.ts), never the CLI on
// PATH there; else in a new terminal window, or with no window
// (launch/headless.ts). A pick this host cannot start goes to a live session
// that can (launch/delegate.ts).

type NewSession = Extract<Message, { type: 'session.new' }>
type ProjectsList = Extract<Message, { type: 'projects.list' }>
export type Refusal = 'bad-request' | 'bad-path' | 'root' | 'missing' | 'not-trusted' | 'exists' | 'not-folder' | 'bad-name' |
  'home-folder' | 'no-account' | 'bad-setting' | 'desktop-account' | 'no-desktop' | 'no-cli' | 'no-answer' | 'afar-off' | DesktopRefusal |
  Exclude<Launched, 'opened'>

export { foldersList, unreadable } from './folders'
export { answerConversations, conversationsList, noConversations } from './conversations'
export { resumeSession } from './resume'

/**
 * The folders and settings a new session may start with. A phone asks as its
 * new-session screen opens, so the `claude` command is looked up now, while
 * the person types, rather than after they send.
 */
export async function projectsList($: EngineInterface): Promise<ProjectsList> {
  void claudeCommand($).catch(() => undefined)
  const [{ projects, parents }, where, settings] = await Promise.all([projectPlaces($), claudeHome($), newSessionRows($).catch(() => [])])
  const home = where && await homePlace($, where)
  return {
    v: 1, type: 'projects.list', projects, ...(parents.length > 0 && { parents }), ...(home && { home }),
    ...(settings.length > 0 && { settings }), startsWithFiles: true,
  }
}

/**
 * Any folder on this computer the person picked, or a new folder with a plain
 * name inside one; never a root or a folder holding the home folder, by any
 * name or link, and the home folder itself with no window. A prompt sent with
 * the ask is the session's first (`hasPrompt`). A copy of an ask already
 * answered gets that answer; one still being opened gets none (undefined), as
 * the first copy's answer goes.
 */
export async function openSession($: EngineInterface, m: NewSession): Promise<Opened | { reason: Refusal } | undefined> {
  const prompt = firstPrompt(m.prompt)
  if (prompt === false) return { reason: 'bad-request' }
  const own = await hostKind($)
  // The environment the person picked, else this host's own way (an older phone picks none).
  const route = m.environment === undefined ? own : routeOf(m.environment)
  if (!route) return { reason: 'bad-request' }
  const earlier = await claimRequest($, m.requestId)
  if (earlier) return earlier.sessionId ? { ...earlier, sessionId: earlier.sessionId } : undefined
  // Another kind of host starts it: a live session of that kind, never this one in its stead.
  const opened = route === own || needsAccountSettings(m, route)
    ? await startHere($, m, route, own)
    : await delegateStart($, m, route) as Opened | { reason: Refusal }
  await settleRequest($, m.requestId, 'sessionId' in opened ? opened : undefined)
  if ('sessionId' in opened && m.environment !== undefined) await keepLastEnvironment($, route === 'desktop' ? 'desktop' : 'terminal')
  return opened
}

/** Starts the ask in this process, the `route` way, keeping how it went for /afar doctor. */
export async function startHere($: EngineInterface, m: NewSession, route: HostKind, hub?: HostKind): Promise<Opened | { reason: Refusal }> {
  const prompt = firstPrompt(m.prompt)
  if (prompt === false) return { reason: 'bad-request' }
  // The host's kind first, so /afar doctor names the way even when a check refuses the ask.
  const trace = startTrace(route)
  const opened = await startSession($, m, prompt, trace, hub).catch((error: unknown) => {
    trace.detail(error instanceof Error ? error.message : String(error))
    return { reason: 'failed' as const }
  })
  await saveStart($, trace, 'reason' in opened ? opened.reason : undefined)
  return opened
}

/**
 * The Claude Code home a new session starts under and, for a profile other
 * than this one, how to open it there; `configDir` is this session's own, which
 * a macOS window has to be told.
 */
type Under = { where: ClaudeHome; profile?: LaunchProfile; configDir?: string }

function needsAccountSettings(m: NewSession, route: HostKind): boolean {
  return route === 'cli' && (m.permissionMode === 'auto' || m.permissionMode === 'bypassPermissions')
}

/**
 * This session's home, or the profile the phone named by `account`: its own
 * trusted folders count and its settings get the yes, as at Switch on the
 * computer (accounts/open.ts). Undefined when the computer cannot tell.
 */
async function startingHome($: EngineInterface, account: string | undefined): Promise<Under | { reason: 'no-account' } | undefined> {
  if (account === undefined) {
    const where = await claudeHome($)
    return where && { where, ...(where.configDir && { configDir: where.configDir }) }
  }
  const roots = await accountRoots($)
  if (!roots) return undefined
  const profile = (await listProfiles($, roots)).find(p => p.id === account)
  if (!profile) return { reason: 'no-account' }
  const own = roots.current.configDir ? { configDir: roots.current.configDir } : {}
  if (profile.isCurrent) return { where: roots.current, ...own }
  return { where: homeOf(roots, profile), profile: { ...(profile.configDir && { configDir: profile.configDir }), pluginDir: roots.plugins }, ...own }
}

async function startSession($: EngineInterface, m: NewSession, prompt: string | undefined,
  trace: StartTrace, hub?: HostKind): Promise<Opened | { reason: Refusal }> {
  const host = trace.route
  const under = await startingHome($, m.account)
  if (!under) return { reason: 'failed' }
  if ('reason' in under) return under
  const { where, profile } = under
  if (needsAccountSettings(m, host)) {
    // settings.read() describes this process's account and project. Only a terminal there can check the effective policy.
    const folder = m.name === undefined ? m.path : m.path + where.separator + m.name
    const cwd = await Promise.resolve().then(() => $.session.cwd()).catch(() => undefined)
    if (hub === 'desktop' || profile || !cwd || pathKey(cwd, where.isWindows) !== pathKey(folder, where.isWindows)) {
      if (!hub) return { reason: 'bad-setting' }
      // Bind an omitted account to the hub's actual profile before handing the request over.
      let id = m.account ?? DEFAULT_ID
      if (m.account === undefined && where.configDir) {
        const roots = await accountRoots($)
        const current = roots && (await listProfiles($, roots)).find(p => p.isCurrent)
        if (!current) return { reason: 'bad-setting' }
        id = current.id
      }
      return await delegateStart($, { ...m, account: id }, host,
        { id, folder: shortenFolder(folder, where.home), windows: where.isWindows }) as Opened | { reason: Refusal }
    }
  }
  const settings = await launchSettings($, m, host).catch(() => false as const)
  if (settings === false) return { reason: 'bad-setting' }
  // Desktop starts its sessions under its own sign-in: another profile would need the CLI.
  if (host === 'desktop' && profile) return { reason: 'desktop-account' }
  trace.step('folder')
  if (!isPlainAbsolute(m.path, where.isWindows)) return { reason: 'bad-path' }
  const path = normalPath(m.path, where.isWindows)
  const isNew = m.name !== undefined
  // A new project may be made in the home folder; a session there starts with no window.
  const closed = await closedLanding($, path, where)
  if (closed === 'missing' || closed === 'root') return { reason: closed }
  if (!(await isFolder($, path))) return { reason: 'missing' }
  const isHome = closed === 'home-folder' && !isNew
  const headlessHome = isHome && host === 'cli'
  let folder = path
  const created: CreatedPath[] = []
  if (isNew) {
    if (!isFolderName(m.name!)) return { reason: 'bad-name' }
    folder = path + where.separator + m.name
    const there = await existingFolder($, where, folder)
    if (there === 'not-folder') return { reason: 'not-folder' }
    if (there === 'closed') return { reason: 'root' }
    if (there === 'none') {
      if (!(await createFolder($, folder, created))) return { reason: 'failed' }
    } else {
      // The person named a folder that is already there: they want a session in it, as if picked.
      const known = await knownFolder($, where, folder)
      if (!known.isTrusted && m.trust !== true && there !== 'empty') return { reason: 'not-trusted' }
      folder = known.path
    }
  } else if (headlessHome) {
    // A home-folder start uses the current profile and needs fresh consent, also when reached by a link.
    if (profile) return { reason: 'home-folder' }
    if (m.trust !== true) return { reason: 'not-trusted' }
    if (!where.home) return { reason: 'failed' }
    folder = (await knownFolder($, where, where.home)).path
  } else {
    const known = await knownFolder($, where, path)
    // Claude Code would ask in a terminal nobody is at: the phone asks the person first.
    if (!known.isTrusted && m.trust !== true) return { reason: 'not-trusted' }
    folder = known.path
  }
  // Check before writing trust or attachments, also for a session started with no window.
  const there = await afarThere($, where, folder).catch(() => 'on' as const)
  if (there === 'off' || (host === 'desktop' && there !== 'on')) {
    await removeCreated($, created)
    return { reason: 'afar-off' }
  }
  const afar = there === 'on' ? undefined : there.turnOn
  // An empty folder the person just made, or one they trusted (here or on the phone): Claude Code
  // records the yes for the folder itself, under the name it looks it up by. Never for the home
  // folder, whose yes Claude Code keeps for one session only (Desktop asks there itself).
  trace.step('trust')
  if (!isHome && !(await recordTrust($, where, folder).catch(() => false))) {
    await removeCreated($, created)
    return { reason: 'failed' }
  }
  const opened = await startIn($, under, folder, { m, prompt, settings, trace, headlessHome, created, afar })
  if ('reason' in opened) {
    // The process may already be using the files when only its acknowledgement was lost.
    if (!['no-answer', 'desktop-unlinked', 'desktop-unavailable'].includes(opened.reason)) await removeCreated($, created)
  } else if (!headlessHome) {
    // A project from now on, listed with or without a transcript (launch/remembered.ts).
    await rememberPlace($, where, folder)
  }
  return opened
}

/**
 * The first message with the photos and files the device sent as parts before its ask (`mediaIds`, `files`): a line
 * per photo, and the files saved in the new session's folder `folder`, as a prompt names them (mirror/media.ts,
 * files/uploads.ts). `text` itself when none came; false when one is not here whole or could not be saved.
 */
async function attachedText($: EngineInterface, m: NewSession, folder: string, created?: CreatedPath[]): Promise<string | undefined | false> {
  const text = m.prompt
  if (!m.mediaIds?.length && !m.files?.length) return text
  const photos = m.mediaIds?.length ? await photoPaths($, m.mediaIds).catch(() => undefined) : []
  if (!photos) return false
  const files = m.files?.length ? await saveUploadsIn($, () => folderProject($, folder), m.files, { created }).catch(() => 'file-not-saved' as const) : []
  if (typeof files === 'string') return false
  const words = photos.length ? withPhotos(text ?? '', photos) : (text ?? '')
  return files.length ? withFiles(words, files) : words
}

type Start = {
  m: NewSession; prompt: string | undefined; settings: LaunchSettings; trace: StartTrace
  headlessHome: boolean; created: CreatedPath[]; afar?: string
}

/** Opens the session in `folder`, checked and trusted, in Desktop or a terminal, else with no window. */
async function startIn($: EngineInterface, { where, profile, configDir }: Under, folder: string,
  { m, prompt, settings, trace, headlessHome, created, afar }: Start): Promise<Opened | { reason: Refusal }> {
  const host = trace.route
  const text = await attachedText($, m, folder, host === 'cli' ? created : undefined)
  if (text === false) return { reason: 'failed' }
  const hasAttachments = text !== m.prompt
  if (host === 'cli' && hasAttachments) {
    // Only the original text can follow from the phone. Its attachment paths exist on this computer alone.
    prompt = firstPrompt(text) || undefined
    if (!prompt) return { reason: 'prompt-too-long' }
  }
  if (headlessHome) return startAtHome($, folder, prompt, settings, hasAttachments, afar)
  if (host === 'desktop') {
    // Desktop takes the prompt whole; a slash command was refused above.
    return openInDesktop($, folder, desktopPrompt(text), settings, m.requestId, where.isWindows, trace)
  }
  const sessionId = crypto.randomUUID()
  trace.step('start')
  const launched = await openTerminalOrWindowless($, folder, sessionId, configDir,
    { ...(prompt && { prompt }), requirePrompt: hasAttachments, ...(profile && { profile }), settings, ...(afar && { afar }) })
  if (launched === 'opened') return { sessionId, ...(prompt && { hasPrompt: true as const }) }
  // No window could open (a server reached over SSH): it started with none, and took the prompt or leaves it to the phone.
  if (launched === 'prompted') return { sessionId, hasPrompt: true }
  if (launched === 'windowless') return { sessionId }
  return { reason: launched }
}

/**
 * What already has the new folder's name: nothing, a folder (`empty` when it
 * holds nothing, as one Afar made for a start that failed), something else
 * (a file, or a link, never followed), or a root or the home folder by
 * another name.
 */
async function existingFolder($: EngineInterface, where: ClaudeHome, folder: string): Promise<'none' | 'folder' | 'empty' | 'not-folder' | 'closed'> {
  if (!(await $.fs.exists(folder).catch(() => true))) return 'none'
  const own = await $.fs.stat(folder).catch(() => undefined)
  if (!own || own.kind !== 'dir' || own.isLink) return 'not-folder'
  if (await closedLanding($, folder, where)) return 'closed'
  const inside = await $.fs.list(folder).catch(() => undefined)
  if (!inside) return 'not-folder'
  return inside.length === 0 ? 'empty' : 'folder'
}

/**
 * A session in the home folder (by any name or link, it starts in the home
 * folder itself): Claude Code asks about it at every start and keeps no yes,
 * so the person's yes on the phone (`trust`) is asked for each time, recorded
 * nowhere, and the session starts with no window, taking its first prompt at
 * once where it can (else the phone sends it once the session is listed).
 */
async function startAtHome($: EngineInterface, folder: string, prompt: string | undefined,
  settings: LaunchSettings, requirePrompt: boolean, afar?: string): Promise<Opened | { reason: Refusal }> {
  const sessionId = crypto.randomUUID()
  const launched = await openHeadless($, folder, sessionId, { ...(prompt && { prompt }), settings, requirePrompt, afar })
  if (launched === 'prompted') return { sessionId, hasPrompt: true }
  return launched === 'opened' ? { sessionId } : { reason: launched }
}
