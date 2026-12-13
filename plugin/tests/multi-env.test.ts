import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { sessionEmail } from '../src/accounts/index'
import { SEPARATE_PROFILE_TEXT, separateProfile } from '../src/accounts/roots'
import { canAsk } from '../src/browser/index'
import { createIdentity, profileComputerName } from '../src/identity/index'
import { openSession, resumeSession, startHere } from '../src/launch'
import { serveDelegated, startsBy, type Start } from '../src/launch/delegate'
import { keepLastEnvironment, noteEnvironment, startChoices } from '../src/launch/environments'
import { linkDesktopStart } from '../src/launch/desktop'
import { lastStart } from '../src/launch/last-start'
import { keepOn, notHere } from '../src/launch/keep-reachable'
import { sessionEnvironment, type HostKind } from '../src/launch/route'
import { surfaceOf } from '../src/mirror/index'
import { DEFAULT, fakeComputer, HOME, PROFILES } from './accounts-fakes'

// Claude Desktop, terminals and VS Code on one computer at once
// (docs/environments.md): a new session starts in the environment the phone
// picked, by a live session of that kind whichever session is the hub; each
// session says where it runs and on which account; a profile with Afar data
// of its own is a computer apart that never takes the default's services.

const SHOP = HOME + '/code/shop'
const DESKTOP_ID = 'local_22222222-2222-4222-8222-222222222222'
const NEW_DESKTOP = '44444444-4444-4444-8444-444444444444'
const DESK = '55555555-5555-4555-8555-555555555555'
const TERM = '66666666-6666-4666-8666-666666666666'
const ACCOUNT_UUID = 'a1b2c3d4-0000-4000-8000-000000000001'

type Call = { server: string; tool: string }

function member(owner: string, sessionId: string, surface: string) {
  return { owner, summary: { sessionId, title: '', status: 'idle', surface }, seen: Date.now(), activity: 0, decisionPending: false }
}

/** One computer: the default profile signed in (its email recorded), a terminal in tmux, and the sessions `live` lists. */
async function computer(live: ReturnType<typeof member>[], env: Record<string, string> = {}) {
  const pc = fakeComputer({
    version: '2.1.335', env: { TMUX: '/tmp/tmux,1,0', ...env },
    files: { [HOME + '/.claude.json']: JSON.stringify({ oauthAccount: { emailAddress: 'cli@example.com', accountUuid: ACCOUNT_UUID } }) },
  })
  await pc.$.store.set('mirror.sessions', live)
  return pc
}

/** A process Claude Desktop runs on the same computer and store: Desktop's start tool answers, and the new session links itself. */
function desktopProcess(pc: Awaited<ReturnType<typeof computer>>) {
  const calls: Call[] = []
  const env = { get: async (name: string) => (name === 'CLAUDE_CODE_ENTRYPOINT' ? 'claude-desktop' : pc.env[name]) }
  const started = { ...pc.$, env, session: { ...pc.$.session, cwd: async () => SHOP, id: async () => NEW_DESKTOP },
    mcp: { call: async () => ({ content: [{ type: 'text', text: JSON.stringify({ sessionId: DESKTOP_ID }) }] }) },
  } as unknown as EngineInterface
  const $ = {
    ...pc.$, env,
    // Short waits pass at once; a call's time limit never runs out.
    clock: { ...pc.$.clock, sleep: (ms: number) => (ms >= 5000 ? new Promise<void>(() => {}) : Promise.resolve()) },
    mcp: {
      call: async (server: string, tool: string) => {
        calls.push({ server, tool })
        if (tool === 'start_session') await linkDesktopStart(started)
        return { content: [{ type: 'text', text: JSON.stringify({ sessionId: DESKTOP_ID }) }] }
      },
    },
  } as unknown as EngineInterface
  return { $, calls }
}

/** How a live session takes a handed-on ask, as its tick does (mirror/commands.ts serveStarts). */
const takes = ($: EngineInterface, route: HostKind) => (m: Start) => (m.type === 'session.new' ? startHere($, m, route) : resumeSession($, m))

/** The hub's waits let `serve` run once, as a live session's tick would meanwhile. */
function hubWaitsFor(hub: EngineInterface, serve: () => Promise<void>) {
  let served: Promise<void> | undefined
  Object.assign(hub, { clock: { ...hub.clock, sleep: async () => { served ??= serve(); await served } } })
}

const ask = (requestId: string, fields: { environment?: string; prompt?: string; account?: string } = {}) =>
  ({ v: 1 as const, type: 'session.new' as const, requestId, path: SHOP, trust: true, ...fields })

const startedClaude = (runs: string[][]) => runs.some(argv => argv.some(a => a.includes('--session-id')))

test('a CLI hub hands a Desktop start to the live Desktop session, which starts it in Desktop', async () => {
  const pc = await computer([member('o-desk', DESK, 'desktop'), member('o-term', TERM, 'cli')])
  const desktop = desktopProcess(pc)
  hubWaitsFor(pc.$, () => serveDelegated(desktop.$, 'desktop', 'o-desk', takes(desktop.$, 'desktop')))
  const opened = await openSession(pc.$, ask('a', { environment: 'desktop', prompt: 'hi' }))
  expect(opened).toEqual({ sessionId: NEW_DESKTOP, hasPrompt: true })
  expect(desktop.calls.map(c => c.tool)).toEqual(['start_session', 'detach_session'])
  // The terminal hub started nothing itself, and the queue is left empty.
  expect(startedClaude(pc.runs)).toBe(false)
  expect(await pc.$.store.get('launch.delegated')).toEqual([])
  expect((await lastStart(pc.$))?.route).toBe('desktop')
  // Picked once, preselected next time.
  expect((await startChoices(pc.$)).find(c => c.isDefault)?.id).toBe('desktop')
})

test('a Desktop hub hands a terminal start to the live terminal session, never Desktop', async () => {
  const pc = await computer([member('o-desk', DESK, 'desktop'), member('o-term', TERM, 'cli')])
  const desktop = desktopProcess(pc)
  hubWaitsFor(desktop.$, () => serveDelegated(pc.$, 'cli', 'o-term', takes(pc.$, 'cli')))
  const opened = await openSession(desktop.$, ask('b', { environment: 'terminal', prompt: 'hi' }))
  expect(opened && 'sessionId' in opened).toBe(true)
  expect(pc.launched()).toMatch(/exec '\/usr\/local\/bin\/claude' --session-id [0-9a-f-]{36} "\$afar_prompt"$/)
  expect(desktop.calls).toEqual([])
})

test('a Desktop hub hands a resume to the live terminal session, which resumes it there under its own id', async () => {
  const pc = await computer([member('o-desk', DESK, 'desktop'), member('o-term', TERM, 'cli')])
  const PAST = '77777777-7777-4777-8777-777777777777'
  pc.put(HOME + '/.claude/projects/-home-me-code-shop/' + PAST + '.jsonl',
    JSON.stringify({ type: 'user', cwd: SHOP, sessionId: PAST, message: { role: 'user', content: 'Fix the cart' } }) + '\n')
  const desktop = desktopProcess(pc)
  hubWaitsFor(desktop.$, () => serveDelegated(pc.$, 'cli', 'o-term', takes(pc.$, 'cli')))
  const resumed = await resumeSession(desktop.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: PAST, trust: true })
  expect(resumed).toEqual({ sessionId: PAST })
  expect(pc.launched()).toMatch(new RegExp(`--resume ${PAST}$`))
  expect(desktop.calls).toEqual([])
})

test('with no live session of the picked kind the start is refused plainly, and nothing starts elsewhere', async () => {
  const cliOnly = await computer([member('o-term', TERM, 'cli')])
  expect(await openSession(cliOnly.$, ask('c', { environment: 'desktop', prompt: 'hi' }))).toEqual({ reason: 'no-desktop' })
  expect(startedClaude(cliOnly.runs)).toBe(false)
  const deskOnly = await computer([member('o-desk', DESK, 'desktop')])
  const desktop = desktopProcess(deskOnly)
  expect(await openSession(desktop.$, ask('d', { environment: 'terminal', prompt: 'hi' }))).toEqual({ reason: 'no-cli' })
  expect(desktop.calls).toEqual([])
  expect(startedClaude(deskOnly.runs)).toBe(false)
  // A VS Code session is no Desktop: it does not count for a Desktop start, but it can open a terminal.
  expect(startsBy('vscode', 'desktop')).toBe(false)
  expect(startsBy('vscode', 'cli')).toBe(true)
  expect(await openSession(cliOnly.$, ask('e', { environment: 'cloud' }))).toEqual({ reason: 'bad-request' })
})

test('a start the hub can make itself, or one with no environment, starts here as before', async () => {
  const pc = await computer([member('o-desk', DESK, 'desktop')])
  const opened = await openSession(pc.$, ask('f', { environment: 'terminal' }))
  expect(opened && 'sessionId' in opened).toBe(true)
  expect(pc.launched()).toMatch(/exec '\/usr\/local\/bin\/claude' --session-id /)
  const older = await openSession(pc.$, ask('g'))
  expect(older && 'sessionId' in older).toBe(true)
  expect(await pc.$.store.get('launch.delegated')).toBe(undefined)
})

test('the phone is offered each environment, with why one cannot start and the one last used first', async () => {
  const pc = await computer([member('o-term', TERM, 'cli')])
  expect(await startChoices(pc.$)).toEqual([{ id: 'terminal', canStart: true, isDefault: true }])
  // Desktop and VS Code once seen here, listed with no session of theirs open.
  await noteEnvironment(pc.$, 'desktop')
  await noteEnvironment(pc.$, 'vscode')
  expect(await startChoices(pc.$)).toEqual([
    { id: 'desktop', canStart: false, reason: 'no-desktop' },
    { id: 'terminal', canStart: true, isDefault: true },
    { id: 'vscode', canStart: false, reason: 'vscode' },
  ])
  // On a Desktop computer, Desktop first, until a terminal was picked last.
  await pc.$.store.set('mirror.sessions', [member('o-term', TERM, 'cli'), member('o-desk', DESK, 'desktop')])
  expect((await startChoices(pc.$)).find(c => c.isDefault)?.id).toBe('desktop')
  await keepLastEnvironment(pc.$, 'terminal')
  expect((await startChoices(pc.$)).find(c => c.isDefault)?.id).toBe('terminal')
  // A Desktop hub with no terminal open: the terminal is listed, not startable.
  const deskOnly = await computer([member('o-desk', DESK, 'desktop')])
  expect(await startChoices(desktopProcess(deskOnly).$)).toEqual([
    { id: 'desktop', canStart: true, isDefault: true }, { id: 'terminal', canStart: false, reason: 'no-cli' },
  ])
  // The keep-on host is a terminal Claude Code that takes terminal starts.
  await deskOnly.$.store.set('host.lease', { owner: 'afar-host:x', until: Date.now() + 60_000 })
  expect((await startChoices(desktopProcess(deskOnly).$)).find(c => c.id === 'terminal')?.canStart).toBe(true)
})

test('each session says where it runs: Desktop, VS Code, a terminal, or no window', async () => {
  const pc = await computer([])
  expect(await sessionEnvironment(pc.$)).toBe('cli')
  pc.env.CLAUDE_CODE_ENTRYPOINT = 'claude-vscode'
  expect(await sessionEnvironment(pc.$)).toBe('vscode')
  expect(surfaceOf(null, undefined, 'vscode')).toBe('vscode')
  expect(surfaceOf('terminal', undefined, 'cli')).toBe('cli')
  expect(surfaceOf('desktop', undefined, 'desktop')).toBe('desktop')
  expect(surfaceOf(null, '1', 'vscode')).toBe('background')
  // VS Code has a person in it, so its sessions get the browser tools.
  expect(await canAsk(pc.$, false)).toBe(true)
  pc.env.CLAUDE_CODE_ENTRYPOINT = 'sdk-cli'
  expect(await canAsk(pc.$, false)).toBe(false)
})

test('the account email is the profile\'s in a terminal, and in Desktop only what the engine says of its own sign-in', async () => {
  const pc = await computer([])
  expect(await sessionEmail(pc.$, false)).toBe('cli@example.com')
  // Desktop signs in by itself: the CLI's recorded email is never taken for it.
  expect(await sessionEmail(pc.$, true)).toBe(undefined)
  const withIdentity = (answer: object) => ({ ...pc.$, session: { ...pc.$.session, identity: async () => answer } }) as unknown as EngineInterface
  expect(await sessionEmail(withIdentity({ deny: 'privacy' }), true)).toBe(undefined)
  expect(await sessionEmail(withIdentity({ kind: 'oauth-token', isVerified: false, email: 'desk@example.com' }), true)).toBe('desk@example.com')
  // The same account as a profile's recorded sign-in: that profile's email.
  expect(await sessionEmail(withIdentity({ kind: 'oauth-token', isVerified: true, accountId: ACCOUNT_UUID }), true)).toBe('cli@example.com')
  expect(await sessionEmail(withIdentity({ kind: 'oauth-token', isVerified: true, accountId: 'another-account' }), true)).toBe(undefined)
  // Nothing of the sign-in but `.claude.json` was read.
  expect(pc.touched.filter(t => t.op === 'read' && !t.path.endsWith('.claude.json'))).toEqual([])
})

test('a profile started by hand with its own Afar data is a computer apart that never takes the default\'s services', async () => {
  const work = PROFILES + '/work'
  const separate = await computer([], { CLAUDE_CONFIG_DIR: work })
  const shared = await computer([], { CLAUDE_CONFIG_DIR: work, CLAUDE_CODE_PLUGIN_CACHE_DIR: DEFAULT + '/plugins' })
  const plain = await computer([])
  const named = await computer([], { CLAUDE_CONFIG_DIR: DEFAULT })
  expect(await separateProfile(separate.$)).toBe('work')
  expect(await separateProfile(shared.$)).toBe(undefined)
  expect(await separateProfile(plain.$)).toBe(undefined)
  expect(await separateProfile(named.$)).toBe(undefined)
  const ran: string[][] = []
  for (const pc of [separate, plain]) {
    Object.assign(pc.$.process, { run: async (argv: string[]) => {
      ran.push(argv)
      return argv[0] === 'hostname' ? { exitCode: 0, stdout: 'devbox\n', stderr: '' } : { exitCode: 1, stdout: '', stderr: '' }
    } })
  }
  expect(await createIdentity(separate.$).computerName()).toBe('DEVBOX (work)')
  // A long host name is cut, so the pairing link, and its QR code, grow no larger than a plain host name's.
  expect(profileComputerName('EXAMPLE-VIRTUAL-MACHINE', 'profile-x')).toBe('EXAMPLE (profile-x)')
  for (const [host, profile] of [['A'.repeat(24), 'w'], ['A'.repeat(24), 'a-very-long-profile-name']]) {
    expect(new URLSearchParams({ cn: profileComputerName(host!, profile!) }).toString().length <= 3 + 24).toBe(true)
  }
  expect(await createIdentity(plain.$).computerName()).toBe('DEVBOX')
  // Two stores, two machine keys: two rooms on the relay, never one shared.
  const [a, b] = await Promise.all([createIdentity(separate.$).machineKeys(), createIdentity(plain.$).machineKeys()])
  expect(a.publicKey === b.publicKey).toBe(false)
  // The login item is one per user: refused before anything is written.
  const before = ran.length
  expect(await keepOn(separate.$)).toEqual({ isOn: false, text: SEPARATE_PROFILE_TEXT })
  // Said before the question: nothing is asked of the person that cannot happen here.
  expect(await notHere(separate.$)).toBe(SEPARATE_PROFILE_TEXT)
  expect(await notHere(plain.$)).toBe(undefined)
  expect(ran.length).toBe(before)
  expect(await separate.$.store.get('host.keep')).toBe(undefined)
})
