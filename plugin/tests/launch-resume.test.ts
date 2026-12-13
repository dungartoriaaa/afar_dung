import { expect, test } from 'claude-code/testing'

import { conversationsList, projectsList, resumeSession } from '../src/launch'
import { IDLE_MS, POSIX_HEADLESS_RUNNER, POSIX_HEADLESS_START } from '../src/launch/headless'
import { RESUME_HOLD_MS, RUNNING_MS } from '../src/launch/resume'
import { CLOSED_KEEP_MS, registry } from '../src/mirror/registry'
import { POSIX_CLEAN, POSIX_PROMPT_FILE, POSIX_UNSET, PROMPT_MOST, quote, SESSION_VARIABLES } from '../src/launch/terminal'
import { forgetIndexes } from '../src/launch/transcript-index'
import { parseMessage } from '../src/vendor/deps.js'
import { DEFAULT, fakeComputer, HOME, NOW, transcript } from './accounts-fakes'

// A phone picks up a conversation that no session has open, on a POSIX
// computer kept in memory (accounts-fakes): its home, Claude Code folder and
// projects folder are all under the fake home.

const SHOP = HOME + '/code/shop'
const GARDEN = HOME + '/code/garden'
const PROJECTS = DEFAULT + '/projects'
const MIN = 60_000
const id = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12)}`
const CART = id(1), LIVE = id(2), HIDDEN = id(3), GARDENING = id(4), SCRIPT = id(5), AT_HOME = id(6), IN_TEMP = id(7), GONE = id(8)
const NOTHING = id(9)

const rows = (cwd: string, prompt: string, more: object = {}) => transcript(
  { type: 'user', isMeta: true, cwd, ...more, message: { content: '<local-command-caveat>' } },
  { type: 'user', cwd, ...more, message: { content: [{ type: 'text', text: prompt }] } },
  { type: 'assistant', cwd, message: { content: [{ type: 'text', text: 'Done.' }] } },
)
const file = (cwd: string, sessionId: string) => `${PROJECTS}/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${sessionId}.jsonl`
/** A start of Claude Code with no window (launch/headless.ts). */
const isHeadless = (argv: readonly string[]) => argv.includes(POSIX_HEADLESS_START)

/**
 * The newest first: a `-p` run, one open in Afar, one hidden, the cart work, one in
 * the home folder, one in a throwaway folder, one whose folder is gone, the
 * garden work (a folder never trusted), and one with nothing asked in it.
 */
async function computer() {
  forgetIndexes()
  const at = (sessionId: string, cwd: string, minutes: number, text: string) => ({ path: file(cwd, sessionId), minutes, text })
  const kept = [
    at(SCRIPT, SHOP, 1, rows(SHOP, 'Summarize the log', { entrypoint: 'sdk-cli' })),
    at(LIVE, SHOP, 2, rows(SHOP, 'Ship it', { entrypoint: 'cli' })),
    at(HIDDEN, SHOP, 3, rows(SHOP, 'Private work')),
    at(CART, SHOP, 60, rows(SHOP, 'Fix the cart', { entrypoint: 'cli' }) + transcript({ type: 'custom-title', customTitle: 'Cart rounding' })),
    at(AT_HOME, HOME, 70, rows(HOME, 'Tidy my dotfiles')),
    at(IN_TEMP, '/tmp/me/run1', 80, rows('/tmp/me/run1', 'Try a thing')),
    at(GONE, HOME + '/code/old', 90, rows(HOME + '/code/old', 'Old work')),
    at(GARDENING, GARDEN, 120, rows(GARDEN, 'Plant the seeds', { entrypoint: 'claude-desktop' })),
    at(NOTHING, SHOP, 130, transcript({ type: 'user', isMeta: true, cwd: SHOP, message: { content: '<command-name>/model</command-name>' } })),
  ]
  const pc = fakeComputer({
    version: '2.1.335', live: [LIVE], env: { TMUX: '/tmp/t,1,0' },
    files: {
      [HOME + '/.claude.json']: JSON.stringify({ projects: { [SHOP]: { hasTrustDialogAccepted: true }, [GARDEN]: { hasTrustDialogAccepted: false } } }),
      ...Object.fromEntries(kept.map(k => [k.path, k.text])),
    },
    times: Object.fromEntries(kept.map(k => [k.path, NOW - k.minutes * MIN])),
  })
  pc.folders.add(GARDEN)
  pc.folders.add('/tmp/me/run1')
  await pc.$.store.set('mirror.hidden.' + HIDDEN, true)
  return pc
}

test('a phone is offered every conversation, newest first, with its title, folder, path and trust, open ones marked', async () => {
  const pc = await computer()
  const list = await conversationsList(pc.$)
  expect(list).toEqual({ v: 1, type: 'conversations.list', conversations: [
    { sessionId: LIVE, title: 'Ship it', folder: '~/code/shop', path: SHOP, usedAt: NOW - 2 * MIN, isTrusted: true, isOpen: true },
    { sessionId: CART, title: 'Cart rounding', folder: '~/code/shop', path: SHOP, usedAt: NOW - 60 * MIN, isTrusted: true },
    { sessionId: AT_HOME, title: 'Tidy my dotfiles', folder: '~', path: HOME, usedAt: NOW - 70 * MIN, isTrusted: false },
    { sessionId: IN_TEMP, title: 'Try a thing', folder: '/tmp/me/run1', path: '/tmp/me/run1', usedAt: NOW - 80 * MIN, isTrusted: false },
    { sessionId: GONE, title: 'Old work', folder: '~/code/old', path: HOME + '/code/old', usedAt: NOW - 90 * MIN, isTrusted: false },
    { sessionId: GARDENING, title: 'Plant the seeds', folder: '~/code/garden', path: GARDEN, usedAt: NOW - 120 * MIN, isTrusted: false,
      isDesktop: true },
  ] })
  // The phone reads it with the protocol's own reader.
  expect(parseMessage(list)).toEqual({ ok: true, message: list })
})

test('a resume carries the first prompt in a private file the new terminal reads, never in its command', async () => {
  const pc = await computer()
  const prompt = 'Say "hi" to $HOME, `date` and 100% of it\nthen stop'
  expect(await resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART, prompt })).toEqual({ sessionId: CART, hasPrompt: true })
  const promptFile = '/tmp/me/afar-prompt-' + CART
  // Written by a shell from its argument, as a new file only this user can read.
  expect(pc.runs.find(r => r[2] === POSIX_PROMPT_FILE)).toEqual(['sh', '-c', POSIX_PROMPT_FILE, 'sh', promptFile, prompt])
  const launched = pc.launched()!
  expect(launched.startsWith(`afar_prompt=$(cat -- '${promptFile}'); rm -f -- '${promptFile}'; cd -- '${SHOP}' || exit 1; `)).toBe(true)
  expect(launched.endsWith(`exec '/usr/local/bin/claude' --resume ${CART} "$afar_prompt"`)).toBe(true)
  expect(launched.includes('hi')).toBe(false)
})

test('a first prompt that is a slash command is refused, and an open conversation takes it as a message', async () => {
  const pc = await computer()
  const resume = (sessionId: string, prompt: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId, prompt })
  expect(await resume(CART, '/login')).toEqual({ reason: 'bad-request' })
  expect(await resume(CART, '/plugin:skill go')).toEqual({ reason: 'bad-request' })
  expect(await resume(CART, ' /my.skill')).toEqual({ reason: 'bad-request' })
  expect(pc.launched()).toBeUndefined()
  expect(await resume(LIVE, 'Carry on')).toEqual({ sessionId: LIVE, isOpen: true })
  // A blank one is no prompt.
  expect(await resume(CART, '  \n ')).toEqual({ sessionId: CART })
  expect(pc.launched()!.endsWith('--resume ' + CART)).toBe(true)
})

test('a path is a prompt, not a command, and one too long to start with starts the session without it', async () => {
  const pc = await computer()
  const resume = (prompt: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART, prompt })
  // Said to have taken it, so the phone does not send it again.
  expect(await resume('/tmp/x fails')).toEqual({ sessionId: CART, hasPrompt: true })
  expect(pc.runs.find(r => r[2] === POSIX_PROMPT_FILE)?.at(-1)).toBe('/tmp/x fails')
  const other = await computer()
  const long = 'x'.repeat(PROMPT_MOST + 1)
  // Not said to have taken it: the phone sends it once the session is listed.
  expect(await resumeSession(other.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART, prompt: long })).toEqual({ sessionId: CART })
  expect(other.launched()!.endsWith('--resume ' + CART)).toBe(true)
  expect(other.runs.some(r => r[2] === POSIX_PROMPT_FILE)).toBe(false)
})

test('a second resume while the first starts says nothing of its prompt, which the phone then sends itself', async () => {
  const pc = await computer()
  const resume = (prompt: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART, prompt })
  expect(await resume('Fix the rounding')).toEqual({ sessionId: CART, hasPrompt: true })
  expect(await resume('And the tax too')).toEqual({ sessionId: CART })
  expect(pc.runs.filter(r => r[2] === POSIX_PROMPT_FILE).map(r => r.at(-1))).toEqual(['Fix the rounding'])
})

test('a conversation written lately that Afar does not know is resumed only once the person says to go on', async () => {
  const pc = await computer()
  const BUSY = id(0)
  pc.put(file(SHOP, BUSY), rows(SHOP, 'Busy work'), Date.now() - MIN)
  const resume = (anyway?: boolean) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: BUSY,
    ...(anyway !== undefined && { anyway }) })
  expect(await resume()).toEqual({ reason: 'running' })
  expect(await resume(false)).toEqual({ reason: 'running' })
  expect(pc.launched()).toBeUndefined()
  // The refusal held nothing: the person's yes starts it at once.
  expect(await resume(true)).toEqual({ sessionId: BUSY })
  expect(pc.launched()!.endsWith('--resume ' + BUSY)).toBe(true)
  // Written long ago, or by a session Afar saw end, it resumes as any other.
  const other = await computer()
  other.put(file(SHOP, BUSY), rows(SHOP, 'Busy work'), Date.now() - RUNNING_MS - MIN)
  expect(await resumeSession(other.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: BUSY })).toEqual({ sessionId: BUSY })
  const ended = await computer()
  ended.put(file(SHOP, BUSY), rows(SHOP, 'Busy work'), Date.now() - MIN)
  await ended.$.store.set('mirror.sessions', [{ owner: 'gone', summary: { sessionId: BUSY, title: '', status: 'idle' },
    seen: Date.now() - 10 * MIN, activity: 0, decisionPending: false, endedAt: Date.now() - MIN }])
  expect(await resumeSession(ended.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: BUSY })).toEqual({ sessionId: BUSY })
})

test('a conversation a process here names is refused as running, however long ago it was written', async () => {
  const pc = await computer()
  const run = pc.$.process.run.bind(pc.$.process)
  let processes = ''
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) =>
    (argv[0] === 'ps' ? { exitCode: 0, stdout: processes, stderr: '' } : run(argv, init)) })
  const resume = (anyway?: boolean) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART,
    ...(anyway !== undefined && { anyway }) })
  // Written an hour ago and idle since, in a terminal with no Afar.
  processes = ['sh', '/usr/local/bin/claude --resume ' + CART, ''].join('\n')
  expect(await resume()).toEqual({ reason: 'running' })
  expect(pc.launched()).toBeUndefined()
  expect(await resume(true)).toEqual({ sessionId: CART })
  const other = await computer()
  Object.assign(other.$.process, { run: async (argv: string[], init?: object) =>
    (argv[0] === 'ps' ? { exitCode: 0, stdout: 'claude --resume ' + GARDENING, stderr: '' } : run(argv, init)) })
  expect(await resumeSession(other.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART })).toEqual({ sessionId: CART })
})

test('a session Afar closed cleanly a moment ago is neither active on the list nor refused as running', async () => {
  const pc = await computer()
  const DONE = id(0)
  pc.put(file(SHOP, DONE), rows(SHOP, 'Done work'), Date.now() - MIN)
  // Its mirror wrote its row, then took it out on a clean close (mirror/session.ts).
  const book = registry(pc.$)
  await book.write('closing', { sessionId: DONE, title: '', status: 'idle' }, Date.now())
  await book.remove('closing')
  expect((await conversationsList(pc.$)).conversations.find(c => c.sessionId === DONE)?.isActive).toBeUndefined()
  expect(await resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: DONE })).toEqual({ sessionId: DONE })
  // Remembered for a while only: a close past that tells nothing about who runs it now.
  const later = await computer()
  later.put(file(SHOP, DONE), rows(SHOP, 'Done work'), Date.now() - MIN)
  await later.$.store.set('mirror.closed', { [DONE]: Date.now() - CLOSED_KEEP_MS - MIN })
  expect((await registry(later.$).closed()).has(DONE)).toBe(false)
  expect((await conversationsList(later.$)).conversations.find(c => c.sessionId === DONE)?.isActive).toBe(true)
})

test('a conversation resumes under its own id in a new terminal in its folder', async () => {
  const pc = await computer()
  const resume = (sessionId: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId })
  expect(await resume(CART)).toEqual({ sessionId: CART })
  expect(pc.launched()).toBe(`cd -- '${SHOP}' || exit 1; . '/tmp/me/afar-env-${CART}'; rm -f '/tmp/me/afar-env-${CART}'; ` +
    // What this process dropped is dropped from the tmux server's environment too.
    'drop=' + quote(SESSION_VARIABLES) + '; ' + POSIX_UNSET + '; ' +
    `exec '/usr/local/bin/claude' --resume ${CART}`)
})

test('a folder Claude Code would ask about resumes only after the person trusts it on the phone', async () => {
  const pc = await computer()
  const resume = (trust?: boolean) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: GARDENING,
    ...(trust !== undefined && { trust }) })
  expect(await resume()).toEqual({ reason: 'not-trusted' })
  expect(await resume(false)).toEqual({ reason: 'not-trusted' })
  expect(pc.launched()).toBeUndefined()
  expect(await resume(true)).toEqual({ sessionId: GARDENING })
  expect(JSON.parse(pc.text(HOME + '/.claude.json')!).projects[GARDEN]).toEqual({ hasTrustDialogAccepted: true })
  expect(pc.launched()).toMatch(new RegExp(`^cd -- '${GARDEN}' .* --resume ${GARDENING}$`))
})

test('a resume is refused as a new session is, and never runs a second process on an open conversation', async () => {
  const pc = await computer()
  pc.put(file('code/shop', id(0)), rows('code/shop', 'Relative'))
  const resume = (sessionId: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId, trust: true })
  // Only a session id reaches a command line.
  expect(await resume("x'; rm -rf ~")).toEqual({ reason: 'bad-request' })
  expect(await resume('../' + CART)).toEqual({ reason: 'bad-request' })
  // Open in Afar already: the phone is pointed at it, and nothing starts.
  expect(await resume(LIVE)).toEqual({ sessionId: LIVE, isOpen: true })
  // A hidden one is not found from the phone, as one never written or without a prompt.
  expect(await resume(HIDDEN)).toEqual({ reason: 'gone' })
  expect(await resume('abcdef01-2345-4678-8abc-def012345678')).toEqual({ reason: 'gone' })
  expect(await resume(NOTHING)).toEqual({ reason: 'gone' })
  expect(await resume(GONE)).toEqual({ reason: 'missing' })
  expect(await resume(id(0))).toEqual({ reason: 'bad-path' })
  expect(pc.launched()).toBeUndefined()
  expect(Object.keys(JSON.parse(pc.text(HOME + '/.claude.json')!).projects)).toEqual([SHOP, GARDEN])
})

test('a conversation in the home folder resumes with no window, after the person says yes on the phone each time', async () => {
  const pc = await computer()
  const resume = (trust?: boolean, prompt?: string) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r',
    sessionId: AT_HOME, ...(trust !== undefined && { trust }), ...(prompt && { prompt }) })
  // Claude Code asks about the home folder at every start: so does the phone.
  expect(await resume()).toEqual({ reason: 'not-trusted' })
  expect(await resume(false)).toEqual({ reason: 'not-trusted' })
  expect(pc.runs.some(isHeadless)).toBe(false)
  // Its prompt is taken at the start, as Claude Code's first input line from a private file the runner reads.
  expect(await resume(true, 'Tidy the rest')).toEqual({ sessionId: AT_HOME, hasPrompt: true })
  const started = pc.runs.filter(isHeadless)
  const input = '/tmp/me/afar-input-' + AT_HOME
  expect(started).toEqual([['sh', '-c', POSIX_CLEAN, 'sh', SESSION_VARIABLES, 'sh', '-c', POSIX_HEADLESS_START, 'sh', POSIX_HEADLESS_RUNNER,
    String(IDLE_MS / 1000), input, HOME, '/tmp/me/afar-start-' + AT_HOME, '/usr/local/bin/claude', '-p', '--resume', AT_HOME, '--input-format', 'stream-json',
    '--output-format', 'stream-json', '--verbose']])
  // No terminal, no prompt in any command line (only in the file, written by itself), and the yes recorded nowhere.
  expect(pc.launched()).toBeUndefined()
  expect(pc.runs.filter(r => r.some(a => a.includes('Tidy the rest'))).map(r => r.slice(2, 5))).toEqual([[POSIX_PROMPT_FILE, 'sh', input]])
  expect(Object.keys(JSON.parse(pc.text(HOME + '/.claude.json')!).projects)).toEqual([SHOP, GARDEN])
  expect(await resume()).toEqual({ reason: 'not-trusted' })
  // Marked as a person's: its -p rows never hide it as a script.
  expect(pc.store.has('launch.headless.' + AT_HOME)).toBe(true)
})

test('a home folder conversation written lately outside Afar asks before a second Claude Code starts on it', async () => {
  const pc = await computer()
  const BUSY = id(0)
  pc.put(file(HOME, BUSY), rows(HOME, 'Busy at home'), Date.now() - MIN)
  const resume = (anyway?: boolean) => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: BUSY, trust: true,
    ...(anyway !== undefined && { anyway }) })
  expect(await resume()).toEqual({ reason: 'running' })
  expect(pc.runs.some(isHeadless)).toBe(false)
  expect(await resume(true)).toEqual({ sessionId: BUSY })
  expect(pc.runs.filter(isHeadless).length).toBe(1)
})

test('a home resume checks local plugin settings and enables a project-only install for its windowless process', async () => {
  const pc = await computer()
  Object.assign(pc.$, { plugin: { root: DEFAULT + '/plugins/cache/afar/afar/1.0' } })
  const file = DEFAULT + '/settings.local.json'
  const resume = () => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: AT_HOME, trust: true })
  pc.put(file, JSON.stringify({ enabledPlugins: { 'afar@afar': false } }))
  expect(await resume()).toEqual({ reason: 'afar-off' })
  expect(pc.runs.some(isHeadless)).toBe(false)
  pc.put(file, '{}')
  expect(await resume()).toEqual({ sessionId: AT_HOME })
  expect(pc.runs.find(isHeadless)).toContain('{"enabledPlugins":{"afar@afar":true}}')
})

test('a conversation a Claude Code without Afar may run now is listed as active, and no other', async () => {
  const pc = await computer()
  const [BUSY, ENDED, OLD] = [id(0), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']
  pc.put(file(SHOP, BUSY), rows(SHOP, 'Busy work'), Date.now() - MIN)
  pc.put(file(SHOP, ENDED), rows(SHOP, 'Ended work'), Date.now() - MIN)
  pc.put(file(SHOP, OLD), rows(SHOP, 'Old work'), Date.now() - RUNNING_MS - MIN)
  // One Afar saw end runs nowhere.
  const book = pc.store.get('mirror.sessions')!
  pc.store.set('mirror.sessions', { value: [...book.value as object[], { owner: 'gone', summary: { sessionId: ENDED, title: '', status: 'idle' },
    seen: Date.now() - 10 * MIN, activity: 0, decisionPending: false, endedAt: Date.now() - MIN }], version: book.version + 1 })
  const list = (await conversationsList(pc.$)).conversations
  const marks = (sessionId: string) => { const c = list.find(x => x.sessionId === sessionId)!; return [c.isOpen, c.isActive] }
  expect([marks(BUSY), marks(ENDED), marks(OLD), marks(LIVE), marks(CART)]).toEqual([
    [undefined, true], [undefined, undefined], [undefined, undefined], [true, undefined], [undefined, undefined]])
  expect(parseMessage({ v: 1, type: 'conversations.list', conversations: list })).toEqual({ ok: true,
    message: { v: 1, type: 'conversations.list', conversations: list } })
})

test('the projects list names the home folder, which it never lists, as a place a session opens with no window', async () => {
  const pc = await computer()
  const list = await projectsList(pc.$)
  // With the one conversation Claude Code keeps for it, for the phone's project filter.
  expect(list.home).toEqual({ path: HOME, folder: '~', name: 'me', canOpen: true, sessions: 1 })
  expect(list.projects.some(p => p.path === HOME)).toBe(false)
  expect(parseMessage(list)).toEqual({ ok: true, message: list })
})

test('two taps on one conversation start one terminal, and a start that failed can be tried again at once', async () => {
  const pc = await computer()
  const isLaunch = (argv: readonly unknown[]) => argv.includes('new-session') || argv.some(a => typeof a === 'string' && a.includes('exec tmux'))
  const launches = () => pc.runs.filter(isLaunch).length
  const resume = () => resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART })
  // An idle computer reads both in one poll, before the new process is in the registry: one terminal, both answered as opened.
  expect(await Promise.all([resume(), resume()])).toEqual([{ sessionId: CART }, { sessionId: CART }])
  expect(launches()).toBe(1)
  expect(await resume()).toEqual({ sessionId: CART })
  expect(launches()).toBe(1)
  // The hold is short: once over, a process that never joined does not stand in the way.
  pc.store.set('launch.resuming', { value: { [CART]: Date.now() - 1, [GARDENING]: Date.now() + RESUME_HOLD_MS }, version: 7 })
  expect(await resume()).toEqual({ sessionId: CART })
  expect(launches()).toBe(2)
  expect(Object.keys(pc.store.get('launch.resuming')!.value as object)).toEqual([GARDENING, CART])

  const other = await computer()
  const run = other.$.process.run.bind(other.$.process)
  let isBroken = true
  Object.assign(other.$.process, { run: async (argv: string[], init?: object) => {
    const ran = await run(argv, init)
    return isBroken && isLaunch(argv) ? { ...ran, exitCode: 1 } : ran
  } })
  const again = () => resumeSession(other.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: CART })
  expect(await again()).toEqual({ reason: 'failed' })
  isBroken = false
  expect(await again()).toEqual({ sessionId: CART })
  expect(other.runs.filter(isLaunch).length).toBe(2)
})
