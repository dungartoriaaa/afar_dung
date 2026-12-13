import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { resumeSession } from '../src/launch'
import { serveDelegated, type Start } from '../src/launch/delegate'
import { WAKE_WAIT_MS, wakeDesktopSession } from '../src/launch/desktop-wake'
import { claudeHome } from '../src/launch/projects'
import { desktopLink, entriesIn, matchDesktopEntry } from '../src/manage/desktop-tools'
import { fakeComputer, HOME } from './accounts-fakes'

// A Claude Desktop session with no process is woken from the phone by
// Desktop's own link to it (launch/desktop-wake.ts), then used as any live
// session: no Desktop message tool, no CLI standing in, no second process.

const SHOP = HOME + '/code/shop'
const S = '11111111-1111-4111-8111-111111111111'
const DESK = '55555555-5555-4555-8555-555555555555'
const TERM = '66666666-6666-4666-8666-666666666666'
const DESKTOP_ID = 'local_22222222-2222-4222-8222-222222222222'
const OTHER_ID = 'local_33333333-3333-4333-8333-333333333333'
const LINK = 'claude://claude.ai/epitaxy/' + DESKTOP_ID
const TRANSCRIPT = HOME + '/.claude/projects/-home-me-code-shop/' + S + '.jsonl'

type Call = { server: string; tool: string; args?: Record<string, unknown> }
type Listed = { sessionId: string; cwd: string; title: string; link?: string; live?: boolean }

function member(owner: string, sessionId: string, surface: string) {
  return { owner, summary: { sessionId, title: '', status: 'idle', surface }, seen: Date.now(), activity: 0, decisionPending: false }
}

const resume = (prompt?: string, requestId = 'r') =>
  ({ v: 1 as const, type: 'session.resume' as const, requestId, sessionId: S, ...(prompt && { prompt }) })

/**
 * A computer whose sessions Claude Desktop runs, on `os`: S is a Desktop
 * conversation with no process; Desktop lists `listed`; opening S's link makes
 * its Claude Code join the registry unless `joins` is false.
 */
async function desktopHost(os: 'windows' | 'mac', options: { listed?: Listed[]; joins?: boolean; hubIsDesktop?: boolean } = {}) {
  const pc = fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_ENTRYPOINT: options.hubIsDesktop === false ? 'cli' : 'claude-desktop',
    SystemRoot: 'C:\\Windows' }, files: { [HOME + '/.claude.json']: '{}' } })
  pc.put(TRANSCRIPT, [
    { type: 'user', cwd: SHOP, sessionId: S, entrypoint: 'claude-desktop', timestamp: new Date(Date.now() - 3_600_000).toISOString(),
      message: { role: 'user', content: 'Fix the cart' } },
    { type: 'assistant', cwd: SHOP, sessionId: S, entrypoint: 'claude-desktop', timestamp: new Date(Date.now() - 3_590_000).toISOString(),
      message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } },
  ].map(row => JSON.stringify(row)).join('\n') + '\n', Date.now() - 3_590_000)
  const listed = options.listed ?? [{ sessionId: DESKTOP_ID, cwd: SHOP, title: 'Fix the cart', link: LINK, live: false }]
  const calls: Call[] = []
  const opened: string[][] = []
  Object.assign(pc.$, {
    mcp: {
      call: async (server: string, tool: string, args?: Record<string, unknown>) => {
        calls.push({ server, tool, ...(args && { args }) })
        // A bare array pretty-printed over many lines, as Claude Desktop answers (2026-12).
        if (tool === 'list_sessions') return { content: [{ type: 'text', text: JSON.stringify(listed, null, 2) }] }
        return { content: [{ type: 'text', text: '' }], isError: true }
      },
    },
  })
  Object.assign(pc.$.session, { machine: async () => ({ sysname: os === 'mac' ? 'Darwin' : 'Windows_NT', machine: 'x86_64' }) })
  // The hub's registry: S joins once Desktop opened its link.
  await pc.$.store.set('mirror.sessions', [member('o-hub', DESK, options.hubIsDesktop === false ? 'cli' : 'desktop')])
  // Short waits (the registry's polls) pass at once; a call's time limit never runs out.
  Object.assign(pc.$.clock, { sleep: (ms: number) => (ms >= 5000 ? new Promise<void>(() => {}) : Promise.resolve()) })
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, {
    run: async (argv: string[], init?: object) => {
      if (argv.some(a => a.startsWith('claude://'))) {
        opened.push(argv)
        if (options.joins !== false) {
          const now = await pc.$.store.get('mirror.sessions') as ReturnType<typeof member>[]
          await pc.$.store.set('mirror.sessions', [...now, member('o-' + S, S, 'desktop')])
        }
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      return run(argv, init)
    },
  })
  return { ...pc, calls, opened }
}

/** A command that would start Claude Code itself, which a wake never does. */
const startedClaude = (runs: string[][]) => runs.some(argv => /claude(\.exe)?$/.test(argv[0] ?? '') ||
  argv.some(a => a.includes('--resume') || a.includes('--session-id')))

test('on Windows Desktop a sleeping Desktop session is woken by its link, then listed, with its prompt left for the phone', async () => {
  const pc = await desktopHost('windows')
  // A Windows Claude home, so the opener is Windows' own.
  const where = (await claudeHome(pc.$))!
  expect(await wakeDesktopSession(pc.$, S, { ...where, isWindows: true })).toBe('woken')
  expect(pc.opened).toEqual([['C:\\Windows\\System32\\rundll32.exe', 'url.dll,FileProtocolHandler', LINK]])
  // Desktop's id is kept for the next wake, a rename or a delete.
  expect(await pc.$.store.get('manage.desktop.' + S)).toBe(DESKTOP_ID)
  // Only Desktop's list was asked: never its message tool, which would wrap the prompt.
  expect(pc.calls.map(c => c.tool)).toEqual(['list_sessions'])
  expect(startedClaude(pc.runs)).toBe(false)
})

test('on a Mac Desktop host the resume opens the link, waits until listed, and answers without the prompt taken', async () => {
  const pc = await desktopHost('mac')
  expect(await resumeSession(pc.$, resume('Carry on with the tax'))).toEqual({ sessionId: S })
  expect(pc.opened).toEqual([['/usr/bin/open', LINK]])
  expect(pc.calls.some(c => c.tool === 'send_message' || c.tool === 'start_session')).toBe(false)
  expect(startedClaude(pc.runs)).toBe(false)
  // Live now: the next ask is answered as open, and its prompt goes to the session as a message.
  expect(await resumeSession(pc.$, resume('And the receipts', 'r2'))).toEqual({ sessionId: S, isOpen: true })
  expect(pc.opened.length).toBe(1)
})

test('a session Desktop does not list as one entry is refused plainly, and nothing opens', async () => {
  const listed: Listed[] = []
  const none = await desktopHost('mac', { listed })
  expect(await resumeSession(none.$, resume('hi'))).toEqual({ reason: 'desktop-unknown' })
  // Two entries alike in folder and title, neither near in time: which one is it, nobody can say.
  const twins = await desktopHost('mac', { listed: [
    { sessionId: DESKTOP_ID, cwd: SHOP, title: 'Fix the cart' }, { sessionId: OTHER_ID, cwd: SHOP, title: 'Fix the cart' }] })
  expect(await resumeSession(twins.$, resume('hi'))).toEqual({ reason: 'desktop-unknown' })
  for (const pc of [none, twins]) {
    expect(pc.opened).toEqual([])
    expect(startedClaude(pc.runs)).toBe(false)
  }
  // The hold is let go: once Desktop lists it, the next ask wakes it.
  listed.push({ sessionId: DESKTOP_ID, cwd: SHOP, title: 'Fix the cart', link: LINK })
  expect(await resumeSession(none.$, resume('hi', 'r2'))).toEqual({ sessionId: S })
  expect(none.opened.length).toBe(1)
})

test("Desktop's entry under the conversation's own id wakes it though Desktop shows another title", async () => {
  const own = 'local_' + S
  const pc = await desktopHost('mac', { listed: [{ sessionId: DESKTOP_ID, cwd: SHOP, title: 'Fix the cart' },
    { sessionId: own, cwd: SHOP, title: 'Renamed in Desktop', link: 'claude://claude.ai/epitaxy/' + own }] })
  expect(await resumeSession(pc.$, resume())).toEqual({ sessionId: S })
  expect(pc.opened).toEqual([['/usr/bin/open', 'claude://claude.ai/epitaxy/' + own]])
  expect(await pc.$.store.get('manage.desktop.' + S)).toBe(own)
})

test("Desktop's list is read however its answer is laid out: pretty-printed, on one line, or beside a structured copy", () => {
  const entry = { sessionId: DESKTOP_ID, cwd: SHOP, title: 'Fix the cart' }
  for (const text of [JSON.stringify([entry], null, 2), JSON.stringify({ sessions: [entry] }, null, 2), JSON.stringify([entry]),
    'Sessions:\n' + JSON.stringify([entry], null, 2) + '\n' + JSON.stringify({ sessions: [entry] })]) {
    expect(entriesIn(text)).toEqual([entry])
  }
  expect(entriesIn('No sessions.')).toEqual([])
  expect(entriesIn('[\n  {"sessionId": "local_1"')).toEqual([])
})

test('a kept Desktop id wakes the session though its title changed, with the link made from the id when Desktop gives none', async () => {
  const pc = await desktopHost('mac', { listed: [{ sessionId: DESKTOP_ID, cwd: SHOP, title: 'Renamed in Desktop' }] })
  await pc.$.store.set('manage.desktop.' + S, DESKTOP_ID)
  expect(await resumeSession(pc.$, resume())).toEqual({ sessionId: S })
  expect(pc.opened).toEqual([['/usr/bin/open', LINK]])
  // Only Desktop's own links are opened: anything else in its answer gives way to the one made from the id.
  expect(desktopLink(DESKTOP_ID, 'https://example.com/' + DESKTOP_ID)).toBe(LINK)
  expect(desktopLink(DESKTOP_ID, 'claude://claude.ai/epitaxy/' + OTHER_ID)).toBe(LINK)
  expect(desktopLink(DESKTOP_ID, LINK)).toBe(LINK)
})

test('two asks at once wake the session once: the second is answered as opened and its prompt follows from the phone', async () => {
  const pc = await desktopHost('mac')
  const [first, second] = await Promise.all([resumeSession(pc.$, resume('one', 'a')), resumeSession(pc.$, resume('two', 'b'))])
  expect([first, second]).toEqual([{ sessionId: S }, { sessionId: S }])
  expect(pc.opened.length).toBe(1)
})

test('a woken session that never joins times out with its reason, and the next ask tries again', async () => {
  const pc = await desktopHost('mac', { joins: false })
  let slept = 0
  Object.assign(pc.$.clock, { sleep: (ms: number) => (ms >= 5000 ? new Promise<void>(() => {}) : Promise.resolve().then(() => { slept += ms })) })
  expect(await resumeSession(pc.$, resume('hi'))).toEqual({ reason: 'desktop-late' })
  expect(slept >= WAKE_WAIT_MS && slept <= WAKE_WAIT_MS + 1_000).toBe(true)
  expect(await pc.$.store.get('manage.desktop.' + S)).toBe(undefined)
  expect(await resumeSession(pc.$, resume('hi', 'r2'))).toEqual({ reason: 'desktop-late' })
  expect(pc.opened.length).toBe(2)
  expect(startedClaude(pc.runs)).toBe(false)
})

test('a terminal hub hands a Desktop conversation to the live Desktop session, which wakes it there', async () => {
  const pc = await desktopHost('mac', { hubIsDesktop: false })
  await pc.$.store.set('mirror.sessions', [member('o-desk', DESK, 'desktop'), member('o-term', TERM, 'cli')])
  const desktop = { ...pc.$, env: { get: async (name: string) => (name === 'CLAUDE_CODE_ENTRYPOINT' ? 'claude-desktop' : pc.env[name]) } } as
    unknown as EngineInterface
  let served: Promise<void> | undefined
  Object.assign(pc.$.clock, { sleep: async (ms: number) => {
    if (ms >= 5000) return new Promise<void>(() => {})
    served ??= serveDelegated(desktop, 'desktop', 'o-desk', (m: Start) => resumeSession(desktop, m as Extract<Start, { type: 'session.resume' }>))
    await served
  } })
  expect(await resumeSession(pc.$, resume('hi'))).toEqual({ sessionId: S })
  expect(pc.opened).toEqual([['/usr/bin/open', LINK]])
  expect(startedClaude(pc.runs)).toBe(false)
})

test('with no Desktop session live, the keep-on host wakes a Desktop session by its kept id, and resumes as before without one', async () => {
  const pc = await desktopHost('mac', { hubIsDesktop: false })
  await pc.$.store.set('mirror.sessions', [member('o-host', TERM, 'background')])
  // No id kept: the terminal resume it always had, Desktop's tools never asked from outside Desktop.
  const before = await resumeSession(pc.$, resume('hi'))
  expect(pc.opened).toEqual([])
  expect('reason' in before && before.reason === 'desktop-unknown').toBe(false)
  expect(pc.calls).toEqual([])
  const kept = await desktopHost('mac', { hubIsDesktop: false })
  await kept.$.store.set('mirror.sessions', [member('o-host', TERM, 'background')])
  await kept.$.store.set('manage.desktop.' + S, DESKTOP_ID)
  expect(await resumeSession(kept.$, resume('hi'))).toEqual({ sessionId: S })
  expect(kept.opened).toEqual([['/usr/bin/open', LINK]])
  expect(kept.calls).toEqual([])
  expect(startedClaude(kept.runs)).toBe(false)
})

test('a title Afar cut short still finds the one Desktop entry it starts', () => {
  const long = 'Make the checkout page show every tax line the store charges, rounded the way the receipts are, in each currency'
  const read = long.slice(0, 79) + '…'
  const list = JSON.stringify({ sessions: [{ sessionId: DESKTOP_ID, cwd: SHOP, title: long }, { sessionId: OTHER_ID, cwd: SHOP, title: 'Other' }] })
  expect(matchDesktopEntry(list, { cwd: SHOP, title: read, lastAt: 0, isWindows: false })).toBe(DESKTOP_ID)
  expect(matchDesktopEntry(list, { cwd: SHOP, title: 'Make the checkout…', lastAt: 0, isWindows: false })).toBe(DESKTOP_ID)
  expect(matchDesktopEntry(list, { cwd: SHOP, title: 'Make the checkout', lastAt: 0, isWindows: false })).toBe(undefined)
})
