import { expect, test } from 'claude-code/testing'

import { moveSessions, moveRows, preferAccount, switchAccount } from '../src/accounts/actions'
import { accountBoard, boardOf, movableSessions, preferredAccount, preferredOf, setPreferred, type MovableSession } from '../src/accounts/board'
import type { Resume } from '../src/accounts/open'
import { askToStop, createMoves, moveDeps, moveOne, serveStopAsk, type MoveDeps, type MoveRow } from '../src/accounts/moves'
import { accountsList, listProfiles, type Profile } from '../src/accounts/profiles'
import { accountRoots } from '../src/accounts/roots'
import { OPEN_REFUSALS } from '../src/accounts/actions'
import { DEFAULT, fakeComputer, HOME, NOW, PROFILES, signedIn, transcript } from './accounts-fakes'

// The dashboard's Accounts page at the computer (accounts/board.ts and
// accounts/moves.ts): its cards read only what Claude Code recorded, New
// sessions use feeds the phone's picker, and Move copies each conversation,
// resumes it on the target, three at a time, ending the old one only once the
// new one runs and only when asked.

const VERSION = '2.1.335'
const SHOP = HOME + '/code/shop'
const SITE = HOME + '/code/site'
const PROJECT = '-home-me-code-shop'
const SITE_PROJECT = '-home-me-code-site'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const D = '44444444-4444-4444-8444-444444444444'
const HOUR = 3_600_000

const rows = (cwd: string, prompt: string, entrypoint = 'cli') => transcript(
  { type: 'user', cwd, entrypoint, message: { content: [{ type: 'text', text: prompt }] } },
  { type: 'assistant', cwd, message: { content: [{ type: 'text', text: 'Done.' }] } },
)

type Live = { id: string; surface?: string; account?: string; email?: string; title?: string }
const member = (s: Live) => ({
  owner: 'o-' + s.id, seen: Date.now(), activity: 0, decisionPending: false,
  summary: { sessionId: s.id, title: s.title ?? '', status: 'idle', ...(s.surface && { surface: s.surface }),
    ...(s.account && { account: s.account }), ...(s.email && { email: s.email }) },
})

/**
 * The default profile signed in with A (a terminal's) and D (Desktop's, kept
 * in the default folder), Work signed in to an organization with C, and New
 * just added, waiting for its sign-in. This session runs under the default.
 */
async function computer(live: Live[] = []) {
  const pc = fakeComputer({
    version: VERSION,
    env: { CLAUDE_CODE_PLUGIN_CACHE_DIR: DEFAULT + '/plugins', TMUX: '/tmp/t,1,0' },
    files: {
      [HOME + '/.claude.json']: JSON.stringify({ ...JSON.parse(signedIn('me@example.com')), projects: { [SHOP]: { hasTrustDialogAccepted: true } } }),
      [PROFILES + '/work/.claude.json']: signedIn('me@northwind.example', 'Northwind Studio'),
      [PROFILES + '/new/settings.json']: '{}',
      [`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`]: rows(SHOP, 'Fix the cart'),
      [`${DEFAULT}/projects/${SITE_PROJECT}/${D}.jsonl`]: rows(SITE, 'Plan the release', 'claude-desktop'),
      [`${PROFILES}/work/projects/${PROJECT}/${C}.jsonl`]: rows(SHOP, 'Profile the worker'),
    },
    times: { [`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`]: NOW - HOUR, [`${PROFILES}/work/projects/${PROJECT}/${C}.jsonl`]: NOW - 3 * HOUR },
  })
  pc.folders.add(SITE)
  await pc.$.store.set('accounts.profiles', [
    { id: 'work', label: 'Work', folder: PROFILES + '/work', addedAt: 1 }, { id: 'new', label: 'New', folder: PROFILES + '/new', addedAt: 2 }])
  await pc.$.store.set('mirror.sessions', live.map(member))
  const ran: unknown[] = []
  Object.assign(pc.$, { command: { run: async (input: unknown) => { ran.push(input); return { text: '' } } } })
  const roots = (await accountRoots(pc.$))!
  return { pc, roots, ran, profiles: await listProfiles(pc.$, roots) }
}

test('each card reads the email and organization Claude Code recorded and the sessions live on it; Desktop only what its engine says', async () => {
  const { pc } = await computer([
    { id: A, title: 'Fix the cart' }, { id: C, account: 'work', title: 'Profile the worker' },
    { id: D, surface: 'desktop', email: 'desk@example.com', title: 'Plan the release' },
  ])
  const board = await accountBoard(pc.$)
  expect(board.desktop).toEqual({ email: 'desk@example.com', live: [{ sessionId: D, title: 'Plan the release' }] })
  expect(board.accounts.map(a => [a.id, a.email, a.organization, a.isWaiting, a.isPreferred, a.live.map(l => l.sessionId)])).toEqual([
    ['default', 'me@example.com', undefined, false, true, [A]],
    ['work', 'me@northwind.example', 'Northwind Studio', false, false, [C]],
    ['new', undefined, undefined, true, false, []],
  ])
  expect(board.accounts[1]).toMatchObject({ folder: '~/.claude-profiles/work', isOrganization: true, isDefault: false })
  // Nothing but the recorded account was read: no credentials file, no keychain.
  expect(pc.touched.some(t => /credentials/i.test(t.path))).toBe(false)
})

test('Desktop shows without an email when its engine does not say, and not at all where it never ran', async () => {
  const profiles = [{ id: 'default', label: 'Default', config: DEFAULT, settingsFile: '', isDefault: true, isCurrent: true, isOrganization: false } as Profile]
  const quiet = boardOf(profiles, [member({ id: D, surface: 'desktop' }) as never], 'default', false, HOME)
  expect(quiet.desktop).toEqual({ live: [{ sessionId: D, title: '' }] })
  expect(boardOf(profiles, [], 'default', true, HOME).desktop).toEqual({ live: [] })
  expect(boardOf(profiles, [], 'default', false, HOME).desktop).toBeUndefined()
})

test('New sessions use takes a signed-in account only, marks it for the phone and preselects the terminal; it falls back once gone', async () => {
  const { pc, profiles } = await computer()
  expect(await preferredAccount(pc.$, profiles)).toBe('default')
  expect(await setPreferred(pc.$, profiles, 'new')).toBeUndefined()
  expect((await preferAccount(pc.$, 'new')).isError).toBe(true)
  expect(await preferAccount(pc.$, 'work')).toEqual({ text: 'New sessions from your phones start on Work.', isError: false })
  expect(await preferredAccount(pc.$, profiles)).toBe('work')
  expect(pc.store.get('launch.lastEnvironment')?.value).toBe('terminal')
  expect(accountsList(profiles, 'work').accounts.map(a => [a.accountId, a.isPreferred === true])).toEqual([['default', false], ['work', true], ['new', false]])
  expect(preferredOf(profiles.filter(p => p.id !== 'work'), 'work')).toBe('default')
})

test('the Move list has every account conversation, Desktop by how it started, live ones marked and stoppable only in a terminal', async () => {
  const { pc, roots, profiles } = await computer([{ id: A, surface: 'cli' }, { id: D, surface: 'desktop' }])
  const list = await movableSessions(pc.$, roots, profiles)
  expect(list.map(s => [s.sessionId, s.from, s.folder, s.isLive, s.canStop, s.title])).toEqual([
    [D, 'desktop', '~/code/site', true, false, 'Plan the release'],
    [A, 'default', '~/code/shop', true, true, 'Fix the cart'],
    [C, 'work', '~/code/shop', false, false, 'Profile the worker'],
  ])
})

/** Fake work for the queue: each step waits on the test, so how many run at once can be seen. */
function fakeDeps(options: { neverStarts?: string[]; failCarry?: string[]; liveOld?: Set<string> } = {}) {
  const log: string[] = []
  const started = new Set<string>()
  const live = options.liveOld ?? new Set<string>()
  let running = 0
  let most = 0
  const deps: MoveDeps = {
    async carry(session, target) {
      running++
      most = Math.max(most, running)
      for (let i = 0; i < 3; i++) await Promise.resolve()
      running--
      log.push(`carry ${session.sessionId} to ${target.id}`)
      if (options.failCarry?.includes(session.sessionId)) return { text: `${target.label} already has this conversation.` }
      return { cwd: SHOP, resume: { sessionId: session.sessionId, fork: true } }
    },
    async open(target, _cwd, resume) {
      log.push(`open ${resume.sessionId} under ${target.id}`)
      const id = 'new-' + resume.sessionId
      if (!options.neverStarts?.includes(resume.sessionId)) started.add(id)
      return { sessionId: id }
    },
    isLive: async id => started.has(id) || live.has(id),
    async askToStop(id) {
      log.push(`stop ${id}`)
      live.delete(id)
    },
    sleep: async () => {},
  }
  return { deps, log, most: () => most }
}

const session = (id: string, more: Partial<MovableSession> = {}): MovableSession =>
  ({ sessionId: id, title: 'T ' + id, folder: '~/code/shop', cwd: SHOP, from: 'default', isLive: false, canStop: false, usedAt: 1, ...more })
const WORK = { id: 'work', label: 'Work' } as Profile

test('the old live session is asked to end only after the new one runs, and only when the person ticked it', async () => {
  const live = new Set([A, B])
  const { deps, log } = fakeDeps({ liveOld: live })
  const steps: Partial<MoveRow>[] = []
  await moveOne(session(A, { isLive: true, canStop: true }), WORK, true, deps, change => steps.push(change))
  expect(steps.map(s => s.step)).toEqual(['copying', 'opening', 'starting', 'stopping', 'done'])
  expect(steps.at(-1)!.text).toBe('Running on Work. The old session ended.')
  expect(log).toEqual([`carry ${A} to work`, `open ${A} under work`, `stop ${A}`])
  // Not ticked: it keeps running.
  const kept: Partial<MoveRow>[] = []
  await moveOne(session(B, { isLive: true, canStop: true }), WORK, false, deps, change => kept.push(change))
  expect(kept.at(-1)).toEqual({ step: 'done', text: 'Running on Work.' })
  expect(live.has(B)).toBe(true)
})

test('a new session Afar never sees start leaves the old one running; Desktop is ended by the person; a failed copy says why', async () => {
  const live = new Set([A, D])
  const { deps, log } = fakeDeps({ neverStarts: [A], failCarry: [C], liveOld: live })
  const last = async (s: MovableSession) => {
    let row: Partial<MoveRow> = {}
    await moveOne(s, WORK, true, deps, change => { row = { ...row, ...change } })
    return row
  }
  expect(await last(session(A, { isLive: true, canStop: true }))).toMatchObject({ step: 'done', isWarning: true,
    text: 'Opened on Work, but Afar has not seen it start yet, so the old session keeps running.' })
  expect(await last(session(D, { from: 'desktop', isLive: true }))).toMatchObject({ step: 'done', text: 'Running on Work. End the old one where it runs.' })
  expect(await last(session(C))).toMatchObject({ step: 'failed', text: 'Work already has this conversation.' })
  expect(log.some(line => line.startsWith('stop'))).toBe(false)
  expect([...live]).toEqual([A, D])
})

test('the queue runs three moves at once, each row with its own progress, and a session already moving is not queued twice', async () => {
  const { deps, most } = fakeDeps()
  const moves = createMoves()
  const five = [A, B, C, D, '55555555-5555-4555-8555-555555555555'].map(id => session(id))
  expect(moves.start(five, WORK, false, deps)).toBe(5)
  expect(moves.rows().map(r => r.step).filter(s => s === 'queued').length).toBe(2)
  expect(moves.start([five[0]!], WORK, false, deps)).toBe(0)
  expect(moves.isBusy()).toBe(true)
  for (let i = 0; i < 2000 && moves.isBusy(); i++) await Promise.resolve()
  expect(most()).toBe(3)
  expect(moves.rows().map(r => [r.step, r.target])).toEqual(five.map(() => ['done', 'Work']))
})

test('Move copies the conversation to the target and resumes it there forked, keeping the original; Desktop resumes in place', async () => {
  const { pc, roots, profiles } = await computer([{ id: D, surface: 'desktop' }])
  const work = profiles.find(p => p.id === 'work')!
  const home = profiles.find(p => p.id === 'default')!
  const deps = moveDeps(pc.$, roots, profiles, OPEN_REFUSALS)
  const carried = await deps.carry(session(A), work)
  expect(carried).toEqual({ cwd: SHOP, resume: { sessionId: A, fork: true, trustFrom: home } })
  expect(pc.text(`${PROFILES}/work/projects/${PROJECT}/${A}.jsonl`)).toBe(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`))
  expect(pc.files.has(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBe(true)
  const opened = await deps.open(work, SHOP, (carried as { resume: Resume }).resume)
  expect('sessionId' in opened).toBe(true)
  expect(pc.launched()).toMatch(new RegExp(`'CLAUDE_CONFIG_DIR=${PROFILES}/work' .* --resume ${A} --fork-session --session-id `))
  // Desktop's conversation is in the default profile already: no copy, resumed forked while Desktop still runs it.
  const desktop = await deps.carry(session(D, { from: 'desktop', cwd: SITE, folder: '~/code/site' }), home)
  expect(desktop).toEqual({ cwd: SITE, resume: { sessionId: D, fork: true, trustFrom: home } })
  // A second move to Work finds it there already.
  expect(await deps.carry(session(A), work)).toEqual({ text: 'Work already has this conversation.' })
})

test('Move from the page runs only to a signed-in account and says how many it queued', async () => {
  const { pc } = await computer()
  expect(await moveSessions(pc.$, [session(A)], 'new', false)).toEqual({ text: 'That account is not signed in yet.', isError: true })
  const said = await moveSessions(pc.$, [session(A)], 'work', false)
  expect(said).toEqual({ text: 'Moving one session to Work.', isError: false })
  expect(moveRows().rows.some(r => r.sessionId === A && r.target === 'Work')).toBe(true)
})

test('a stop ask is taken by the session it names alone, once, as /exit typed at its prompt', async () => {
  const { pc, ran } = await computer()
  await askToStop(pc.$, A)
  expect(await serveStopAsk(pc.$, B)).toBe(false)
  expect(ran).toEqual([])
  expect(await serveStopAsk(pc.$, A)).toBe(true)
  expect(ran).toEqual([{ command: 'exit' }])
  expect(await serveStopAsk(pc.$, A)).toBe(false)
  expect(ran.length).toBe(1)
})

test('Switch at a terminal carries this conversation to a signed-in account, resumed there, and this session ends once it runs', async () => {
  // A conversation of its own: the queue is this process's, and an earlier test's move of A may still be under way.
  const E = '55555555-5555-4555-8555-555555555555'
  const { pc } = await computer([{ id: E, surface: 'cli' }])
  pc.files.set(`${DEFAULT}/projects/${PROJECT}/${E}.jsonl`, { text: rows(SHOP, 'Tidy the cart'), mtimeMs: NOW })
  Object.assign(pc.$.session, { id: async () => E })
  expect(await switchAccount(pc.$, 'work')).toEqual({
    text: 'Moving this conversation to Work: it resumes in a new terminal, and this one ends.', isError: false })
  expect(moveRows().rows.some(r => r.sessionId === E && r.target === 'Work')).toBe(true)
  // An account still waiting for its sign-in opens for /login instead, and this session keeps running.
  expect(await switchAccount(pc.$, 'new')).toEqual({
    text: 'Opened New in a new terminal. Sign in there with /login, then Switch again to bring this conversation.', isError: false })
})
