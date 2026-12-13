import { expect, test } from 'claude-code/testing'
import { startChild, type ChildDeps, type Chunk, type Stream } from '../src/dashboard/child'
import { KEEP_QUESTION, LEAVE_QUESTION, MOVE_QUESTION, OFF_SETUP, PICK_QUESTION, resetPageSetup, type RelayRunner } from '../src/dashboard/relay'
import {
  ADD_QUESTION, answer, BRING_QUESTION, CONFIRM_MS, createConfirms, createLog, DEVTOOLS_PLACE, LOG_LINES, PAIR_CODE_QUESTION, PAIR_QUESTION,
  CAREFUL_QUESTION, FORGET_QUESTION, MOVE_MOST, MOVE_SESSIONS_QUESTION, OFF_STARTED, PREFER_QUESTION, RELAY_OFF_QUESTION, REMOVE_QUESTION,
  RESTART_QUESTION, REVOKE_QUESTION, SWITCH_QUESTION, type Answer, type DashboardActions, type DashboardConfirms,
} from '../src/dashboard/routes'
import { withoutSecrets } from '../src/log-lines'
import { qrSvg } from '../src/ui/qr'
import { CHOICES, type Ask, type Said } from '../src/own-relay/flow'
import type { SetupFacts } from '../src/setup/status'
import { HOME_NEEDS, QUICK_INSTEAD, WAYS } from '../src/ui/first-pane'
import type { AccountRow, AccountsView, OtherSession, PairView, RelayView } from '../types'
import type { AccountBoard, AccountCard, MovableSession } from '../src/accounts/board'

// The dashboard's bridge (dashboard/child.ts) and API (dashboard/routes.ts)
// with fakes: what each view returns, that each change asks first and goes
// ahead only with the single-use id of that very question, and that the
// page's one-time link goes to the browser opener alone.

const PHONE = { deviceId: 'dev-1', label: 'Pixel', addedAt: 1, lastSeen: 2, isConnected: true as const }
const LINK = 'https://app.example.dev/#t=pairing-secret'
const FACTS: SetupFacts = {
  relay: { relayUrl: 'https://relay.example.dev', appOrigin: 'https://app.example.dev', kind: 'shared', load: 'ok' },
  phones: [PHONE],
  direct: { isOff: false, links: { 'dev-1': 'link-1' } },
  keep: { isOn: true, isRunning: true },
  chrome: { connected: ['Work'], away: [] },
  isHidden: false,
}
const ACCOUNT: AccountRow = { id: 'acc-2', label: 'Personal', folder: '~/.claude-profiles/personal', isDefault: false, isCurrent: false }
const HERE: AccountRow = { id: 'acc-1', label: 'Default', folder: '~/.claude', isDefault: true, isCurrent: true }
const OTHER: OtherSession = { sessionId: 'old-1', accountId: 'acc-2', account: 'Personal', isOrganization: false, title: 'Fix the build',
  folder: '~/code/app', cwd: '/home/someone/code/app', usedAt: 5 }

const card = (id: string, label: string, more: Partial<AccountCard> = {}): AccountCard => ({ id, label, folder: '~/.claude-profiles/' + id,
  email: id + '@example.com', isOrganization: false, isDefault: false, isCurrent: false, isWaiting: false, isPreferred: false, live: [], ...more })
const BOARD: AccountBoard = {
  desktop: { email: 'desk@example.com', live: [{ sessionId: 'm-3', title: 'Plan' }] },
  accounts: [card('default', 'Default', { folder: '~/.claude', isDefault: true, isCurrent: true, isPreferred: true }),
    card('work', 'Work', { organization: 'Northwind Studio', isOrganization: true }), card('personal', 'Personal'),
    card('new', 'New', { email: undefined, isWaiting: true })],
}
const moving = (sessionId: string, from: string, more: Partial<MovableSession> = {}): MovableSession => ({ sessionId, title: 'S ' + sessionId,
  folder: '~/code/app', cwd: '/home/someone/code/app', from, isLive: false, canStop: false, usedAt: 1, ...more })
const MOVABLE = [moving('m-1', 'default', { isLive: true, canStop: true }), moving('m-2', 'work'), moving('m-3', 'desktop', { isLive: true })]

/** A relay setup the test drives: the way it was given, the questions it asks the page, and how it ends. */
function fakeRunner() {
  const ran: { way?: string; ask?: Ask; signal?: AbortSignal } = {}
  const calls: string[] = []
  let finish: (said: Said) => void = () => {}
  const runner: RelayRunner = {
    run: (way, ask, signal) => {
      Object.assign(ran, { way, ask, signal })
      calls.push('run ' + way)
      return new Promise<Said>(resolve => { finish = resolve })
    },
    free: async () => { calls.push('free') },
    quickStart: async () => { calls.push('quickStart') },
  }
  return { runner, ran, calls, finish: (said: Said) => finish(said) }
}

function fakeActions(pair: PairView = { step: 'scan', url: LINK, expiresAt: 9, computer: 'DEV', fingerprint: 'AB' }, relayRow: RelayView = {
  kind: 'shared', host: 'relay.example.dev', level: 'ok' }) {
  const calls: string[] = []
  const setup = fakeRunner()
  const actions: DashboardActions = {
    facts: async () => FACTS,
    sessions: async () => [{ sessionId: 's1', title: 'Fix tests', status: 'working' }, { sessionId: 's2', title: 'Old', status: 'ended' }],
    accounts: async () => [ACCOUNT],
    pairView: async () => pair,
    startPairing: async () => { calls.push('startPairing') },
    submitCode: async code => { calls.push('code ' + code) },
    revoke: async phone => { calls.push('revoke ' + phone.deviceId); return `${phone.label} removed.` },
    relayRow: async () => relayRow,
    relayWays: async () => [CHOICES.home, CHOICES.keep, CHOICES.cloudflare, CHOICES.address],
    relay: setup.runner,
    relayOff: async () => { calls.push('relayOff'); return { text: 'The relay on this computer is off.' } },
    switchAccount: async name => { calls.push('switch ' + name); return { text: `Opened a session under ${name}.`, isError: false } },
    addAccount: async label => { calls.push('add ' + label); return { text: `${label} added.`, isError: false } },
    otherSessions: async () => [OTHER],
    bring: async (session, mode) => {
      calls.push(`${mode} ${session.sessionId}`)
      return { step: 'restart', session, note: `Copied to Default. ${session.account} keeps it too.`, fork: false }
    },
    restart: async view => { calls.push('restart ' + view.session.sessionId); return { ...view, note: 'Resumed on Default in a new terminal.', isOpened: true } },
    board: async () => BOARD,
    movable: async () => MOVABLE,
    moves: async () => ({ rows: [{ sessionId: 'm-1', title: 'Fix tests', target: 'Work', step: 'copying' }], isBusy: true }),
    prefer: async id => { calls.push('prefer ' + id); return { text: 'New sessions from your phones start on Work.', isError: false } },
    forget: async id => { calls.push('forget ' + id); return { text: 'Personal removed from Afar.', isError: false } },
    move: async (sessions, id, stopOld) => {
      calls.push(`move ${sessions.map(s => s.sessionId).join(',')} to ${id}${stopOld ? ', stopping' : ''}`)
      return { text: `Moving ${sessions.length} sessions to Work.`, isError: false }
    },
    chromeProfiles: async () => [{ id: 'work-1', name: 'Work', isConnected: true, devtools: true }, { id: 'personal-1', name: 'Personal', isConnected: false }],
    chromeCareful: async (id, on) => { calls.push(`careful ${id} ${on}`); return `Careful mode is ${on ? 'on' : 'off'} in Chrome profile Work.` },
    chromeForget: async (id, entry) => { calls.push(`forget ${id} ${JSON.stringify(entry)}`); return 'Forgot.' },
  }
  actions.accounts = async () => [HERE, ACCOUNT]
  return { actions, calls, setup }
}

const INFO = { helperVersion: '0.1.0' }
const get = (op: string, actions: DashboardActions, log = createLog()) => answer({ method: 'GET', op, body: null }, actions, INFO, log, createConfirms())
const post = (op: string, body: unknown, actions: DashboardActions, confirms = createConfirms(), log = createLog()) =>
  answer({ method: 'POST', op, body }, actions, INFO, log, confirms)

/** The question a change asks and the id that goes ahead with it. */
function asked(shown: Answer): { question: string; confirmId: string } {
  expect(shown.status).toBe(409)
  const body = shown.body as { confirm: string; confirmId: string }
  expect(body.confirmId).toMatch(/^[\w-]{16,}$/)
  return { question: body.confirm, confirmId: body.confirmId }
}

/** Asks, checks the question, then sends the same request back with its id. */
async function confirmed(op: string, body: Record<string, unknown>, question: string, actions: DashboardActions,
  confirms = createConfirms(), log = createLog()): Promise<Answer> {
  const first = asked(await post(op, body, actions, confirms, log))
  expect(first.question).toBe(question)
  return post(op, { ...body, confirmId: first.confirmId }, actions, confirms, log)
}

test('the overview reads what afar_status reads, with the helper version and the live sessions', async () => {
  const { actions } = fakeActions()
  const shown = await get('overview', actions)
  expect(shown.status).toBe(200)
  expect(shown.body).toMatchObject({ link: 'direct', phones: 1, connected: 1, keep: { isOn: true }, helperVersion: '0.1.0', sessions: 1,
    relay: { kind: 'shared', load: 'ok' }, chrome: { connected: ['Work'] } })
})

test('each view answers from the same functions as the pane', async () => {
  const { actions } = fakeActions()
  expect((await get('phones', actions)).body).toEqual({ phones: [PHONE] })
  expect((await get('accounts', actions)).body).toEqual({ accounts: [HERE, ACCOUNT] })
  expect(((await get('sessions', actions)).body as { sessions: unknown[] }).sessions).toHaveLength(2)
  expect((await get('chrome', actions)).body).toEqual({ chrome: FACTS.chrome, devtoolsPlace: DEVTOOLS_PLACE,
    profiles: [{ id: 'work-1', name: 'Work', isConnected: true, devtools: true }, { id: 'personal-1', name: 'Personal', isConnected: false }] })
  resetPageSetup()
  expect((await get('relay', actions)).body).toEqual({ relay: FACTS.relay })
  expect((await get('nothing', actions)).status).toBe(404)
})

test('pairing asks first, then carries the QR as SVG and its own link, the same ticket, for a laptop that cannot scan', async () => {
  const { actions, calls } = fakeActions()
  asked(await post('pair.start', {}, actions))
  expect(calls).toEqual([])
  const shown = await confirmed('pair.start', {}, PAIR_QUESTION, actions)
  expect(calls).toEqual(['startPairing'])
  const body = shown.body as { step: string; qr: string; url: string }
  expect(body.step).toBe('scan')
  expect(body.qr).toContain('<svg')
  expect(body.qr).toBe(qrSvg(LINK))
  expect(body.url).toBe(LINK)
  expect((await post('pair.code', { code: '12a' }, actions)).status).toBe(400)
  expect((await post('pair.code', { code: '123456' }, actions)).body).toMatchObject({ step: 'scan' })
  expect(calls).toEqual(['startPairing'])
})

test('a phone\'s code is sent only after the page confirms that phone by name', async () => {
  const { actions, calls } = fakeActions({ step: 'code', phone: 'iPhone', expiresAt: 9, isWrong: false, triesLeft: 3 })
  asked(await post('pair.code', { code: '123456' }, actions))
  expect(calls).toEqual([])
  await confirmed('pair.code', { code: '123456' }, PAIR_CODE_QUESTION('iPhone'), actions)
  expect(calls).toEqual(['code 123456'])
})

test('removing a phone asks first in the dashboard, and a body flag alone confirms nothing', async () => {
  const { actions, calls } = fakeActions()
  const log = createLog()
  const confirms = createConfirms()
  expect(asked(await post('devices.revoke', { deviceId: 'dev-1' }, actions, confirms, log)).question).toBe(REVOKE_QUESTION('Pixel'))
  asked(await post('devices.revoke', { deviceId: 'dev-1', confirm: true }, actions, confirms, log))
  asked(await post('devices.revoke', { deviceId: 'dev-1', confirmId: 'made-up-id-0123456' }, actions, confirms, log))
  expect(calls).toEqual([])
  const done = await confirmed('devices.revoke', { deviceId: 'dev-1' }, REVOKE_QUESTION('Pixel'), actions, confirms, log)
  expect(done).toEqual({ status: 200, body: { text: 'Pixel removed.' } })
  expect(calls).toEqual(['revoke dev-1'])
  expect(log.read().map(l => l.text)).toEqual(['Pixel removed.'])
  expect((await post('devices.revoke', { deviceId: 'nobody' }, actions)).status).toBe(404)
})

test('Careful mode is switched and an Always allow forgotten from the dashboard, only after it asks, for a connected profile', async () => {
  const { actions, calls } = fakeActions()
  asked(await post('chrome.careful', { id: 'work-1', on: true }, actions))
  expect(calls).toEqual([])
  const on = await confirmed('chrome.careful', { id: 'work-1', on: true }, CAREFUL_QUESTION('Work', true), actions)
  expect(on).toEqual({ status: 200, body: { text: 'Careful mode is on in Chrome profile Work.' } })
  await confirmed('chrome.forget', { id: 'work-1', kind: 'send', host: 'mail.example.com' }, FORGET_QUESTION('Work', 'send on mail.example.com'), actions)
  expect(calls).toEqual(['careful work-1 true', 'forget work-1 {"kind":"send","host":"mail.example.com"}'])
  expect((await post('chrome.careful', { id: 'personal-1', on: false }, actions)).status).toBe(404)
  expect((await post('chrome.forget', { id: 'work-1' }, actions)).status).toBe(400)
})

test('the relay is turned off only after the dashboard asks', async () => {
  const { actions, calls } = fakeActions()
  asked(await post('relay.off', { confirm: true }, actions))
  expect(calls).toEqual([])
  await confirmed('relay.off', {}, RELAY_OFF_QUESTION, actions)
  expect(calls).toEqual(['relayOff'])
})

test('the page lists the pane\'s ways in its order and words, the first recommended, and going back once another relay is in use', async () => {
  const { actions } = fakeActions()
  const { ways } = (await get('relay.ways', actions)).body as { ways: { way: string; label: string; line: string; isRecommended: boolean }[] }
  expect(ways.map(w => w.way)).toEqual([CHOICES.home, CHOICES.keep, CHOICES.cloudflare, CHOICES.address])
  expect(ways.map(w => w.isRecommended)).toEqual([true, false, false, false])
  expect(ways[0]).toMatchObject({ label: WAYS[CHOICES.home]!.label, line: WAYS[CHOICES.home]!.line })
  expect(ways[3]).toMatchObject({ isAddress: true, line: WAYS[CHOICES.address]!.line })
  const own = { ...actions, facts: async () => ({ ...FACTS, relay: { ...FACTS.relay, kind: 'own' as const } }),
    relayWays: async () => [CHOICES.keep, CHOICES.home] }
  const back = ((await get('relay.ways', own)).body as { ways: { way: string; line: string }[] }).ways
  expect(back.map(w => w.way)).toEqual([CHOICES.back, CHOICES.home])
  expect(back[1]!.line).toBe(HOME_NEEDS)
})

test('a way picked in the page runs the pane\'s setup after a question, its questions answered once in the page with their id', async () => {
  resetPageSetup()
  const { actions, setup } = fakeActions(undefined, { kind: 'shared', host: 'relay.example.dev', level: 'ok', isAsking: true,
    progress: 'Sign in to Tailscale.', link: 'https://login.example.dev/a/sign-in-token' })
  expect((await post('relay.pick', { way: 'Something else' }, actions)).status).toBe(400)
  asked(await post('relay.pick', { way: CHOICES.home }, actions))
  expect(setup.calls).toEqual([])
  const home = WAYS[CHOICES.home]!
  await confirmed('relay.pick', { way: CHOICES.home }, PICK_QUESTION(home.label, home.line), actions)
  expect(setup.calls).toEqual(['run ' + CHOICES.home])
  // One setup at a time.
  expect((await post('relay.pick', { way: CHOICES.cloudflare }, actions)).status).toBe(409)
  const asking = setup.ran.ask!('Go ahead?', ['No', 'Yes, run it'])
  const shown = (await get('relay', actions)).body as { setup: Record<string, unknown> & { question: { confirmId: string; options: string[] } } }
  expect(shown.setup).toMatchObject({ way: CHOICES.home, isDone: false, step: 'Sign in to Tailscale.', escape: QUICK_INSTEAD,
    link: 'https://login.example.dev/a/sign-in-token', question: { text: 'Go ahead?', options: ['No', 'Yes, run it'] } })
  expect(String(shown.setup.qr)).toContain('<svg')
  expect((await post('relay.answer', { answer: 'Yes, run it', confirmId: 'made-up-id-0123456' }, actions)).status).toBe(409)
  const id = shown.setup.question.confirmId
  expect((await post('relay.answer', { answer: 'Yes, run it', confirmId: id }, actions)).status).toBe(200)
  expect(await asking).toBe('Yes, run it')
  expect((await post('relay.answer', { answer: 'No', confirmId: id }, actions)).status).toBe(409)
  setup.finish({ text: 'Afar now uses https://home.example.dev.', isMoved: true })
  await settle()
  expect(((await get('relay', actions)).body as { setup: unknown }).setup).toMatchObject({ isDone: true, isError: false,
    text: 'Afar now uses https://home.example.dev.' })
})

test('an address picked in the page is a server\'s, asked about by its base; keeping the shared relay asks too', async () => {
  resetPageSetup()
  const { actions, setup } = fakeActions()
  expect((await post('relay.pick', { way: 'http://relay.example.dev' }, actions)).status).toBe(400)
  await confirmed('relay.pick', { way: 'https://relay.example.dev/' }, MOVE_QUESTION('https://relay.example.dev'), actions)
  expect(setup.calls).toEqual(['run https://relay.example.dev'])
  setup.finish({ text: 'Afar already uses https://relay.example.dev.' })
  await settle()
  await confirmed('relay.pick', { way: CHOICES.keep }, KEEP_QUESTION, actions)
  expect(setup.calls).toEqual(['run https://relay.example.dev', 'run ' + CHOICES.keep])
})

test('leaving a setup asks, aborts it, frees the Relay row, drops its question and takes the quick start', async () => {
  resetPageSetup()
  const { actions, setup } = fakeActions()
  expect((await post('relay.leave', {}, actions)).status).toBe(409)
  await confirmed('relay.pick', { way: CHOICES.cloudflare }, PICK_QUESTION(WAYS[CHOICES.cloudflare]!.label, WAYS[CHOICES.cloudflare]!.line), actions)
  const asking = setup.ran.ask!('Go ahead?', ['No', 'Yes, set it up']).catch(() => 'not answered')
  const done = await confirmed('relay.leave', {}, LEAVE_QUESTION(WAYS[CHOICES.cloudflare]!.label, true), actions)
  expect(done.status).toBe(200)
  expect(setup.ran.signal!.aborted).toBe(true)
  expect(await asking).toBe('not answered')
  expect(setup.calls).toEqual(['run ' + CHOICES.cloudflare, 'free', 'quickStart'])
  // What the left setup says later is no longer the page's.
  setup.finish({ text: 'Afar now uses https://late.example.dev.', isMoved: true })
  await settle()
  expect(((await get('relay', actions)).body as { setup?: unknown }).setup).toBeUndefined()
})

test('accounts: add and switch after a question each', async () => {
  const { actions, calls } = fakeActions()
  expect((await post('accounts.add', { label: '' }, actions)).status).toBe(400)
  asked(await post('accounts.add', { label: 'Work' }, actions))
  expect(calls).toEqual([])
  expect((await confirmed('accounts.add', { label: 'Work' }, ADD_QUESTION('Work'), actions)).body).toEqual({ text: 'Work added.' })
  await confirmed('accounts.switch', { accountId: 'acc-2' }, SWITCH_QUESTION('Personal'), actions)
  expect(calls).toEqual(['add Work', 'switch Personal'])
})

test('a session from another account is copied or moved here after a question naming both, then restarted after another', async () => {
  const { actions, calls } = fakeActions()
  const others = (await get('accounts.others', actions)).body as { sessions: Record<string, unknown>[] }
  expect(others.sessions).toEqual([{ sessionId: 'old-1', accountId: 'acc-2', account: 'Personal', isOrganization: false,
    title: 'Fix the build', folder: '~/code/app', usedAt: 5 }])
  const which = { sessionId: 'old-1', accountId: 'acc-2' }
  expect((await post('accounts.bring', { ...which, mode: 'steal' }, actions)).status).toBe(400)
  expect((await post('accounts.bring', { sessionId: 'old-1', accountId: 'acc-9', mode: 'copy' }, actions)).status).toBe(404)
  expect((await post('accounts.restart', { sessionId: 'old-1' }, actions)).status).toBe(404)
  const moved = await confirmed('accounts.bring', { ...which, mode: 'move' }, BRING_QUESTION(OTHER, 'move', 'Default'), actions)
  expect(moved.body).toMatchObject({ canRestart: true, sessionId: 'old-1' })
  expect(calls).toEqual(['move old-1'])
  const restarted = await confirmed('accounts.restart', { sessionId: 'old-1' }, RESTART_QUESTION('Fix the build', 'Default'), actions)
  expect(restarted).toEqual({ status: 200, body: { text: 'Resumed on Default in a new terminal.' } })
  expect(calls).toEqual(['move old-1', 'restart old-1'])
  expect((await post('accounts.restart', { sessionId: 'old-1' }, actions)).status).toBe(404)
  const org = { ...OTHER, isOrganization: true, organization: 'Example Org' }
  expect(BRING_QUESTION(org, 'copy', 'Default')).toBe('This conversation belongs to Example Org. ' +
    'Copy "Fix the build" from Personal to Default? Personal keeps it too.')
})

test('the Accounts page reads its cards, the sessions it can move without their full folders, and the moves under way', async () => {
  const { actions } = fakeActions()
  expect((await get('accounts.board', actions)).body).toEqual(BOARD)
  const movable = (await get('accounts.movable', actions)).body as { sessions: Record<string, unknown>[] }
  expect(movable.sessions.map(s => s.sessionId)).toEqual(['m-1', 'm-2', 'm-3'])
  expect(movable.sessions.some(s => 'cwd' in s)).toBe(false)
  expect((await get('accounts.moves', actions)).body).toEqual({ rows: [{ sessionId: 'm-1', title: 'Fix tests', target: 'Work', step: 'copying' }], isBusy: true })
})

test('New sessions use and Remove ask first, naming the account; a waiting, the default or this session\'s account is refused', async () => {
  const { actions, calls } = fakeActions()
  expect((await confirmed('accounts.prefer', { accountId: 'work' }, PREFER_QUESTION('Work'), actions)).body).toEqual({ text: 'New sessions from your phones start on Work.' })
  expect((await post('accounts.prefer', { accountId: 'new' }, actions)).status).toBe(400)
  expect((await post('accounts.prefer', { accountId: 'gone' }, actions)).status).toBe(404)
  expect(PREFER_QUESTION('Work')).toBe('Start new sessions from your phones on Work? Sessions running now stay where they are.')
  const removed = await confirmed('accounts.remove', { accountId: 'personal' }, REMOVE_QUESTION('Personal', '~/.claude-profiles/personal'), actions)
  expect(removed.body).toEqual({ text: 'Personal removed from Afar.' })
  expect(REMOVE_QUESTION('Personal', '~/p')).toBe('Remove Personal from Afar? Afar stops listing it; its folder and sign-in stay in ~/p.')
  expect((await post('accounts.remove', { accountId: 'default' }, actions)).status).toBe(400)
  expect(calls).toEqual(['prefer work', 'forget personal'])
})

test('Move asks once for the sessions picked, names an organization they leave, and goes ahead only with those very choices', async () => {
  const { actions, calls } = fakeActions()
  const body = { sessionIds: ['m-1', 'm-2', 'm-3'], accountId: 'personal', stopOld: true }
  const question = MOVE_SESSIONS_QUESTION(3, 'Personal', true, ['Northwind Studio'])
  expect(question).toBe('These conversations include ones from Northwind Studio. Move 3 sessions to Personal? Each is copied there and resumed ' +
    'in a new terminal; the original stays where it is, and a live one ends once its copy runs.')
  const confirms = createConfirms()
  const first = asked(await post('accounts.move', body, actions, confirms))
  expect(first.question).toBe(question)
  // The id was for stopping the old sessions: without that, it does not go ahead.
  expect((await post('accounts.move', { ...body, stopOld: false, confirmId: first.confirmId }, actions, confirms)).status).toBe(409)
  expect(calls).toEqual([])
  expect((await confirmed('accounts.move', body, question, actions)).body).toEqual({ text: 'Moving 3 sessions to Work.' })
  expect(calls).toEqual(['move m-1,m-2,m-3 to personal, stopping'])
  // One already on the target is left out; the question counts the rest.
  expect(asked(await post('accounts.move', { sessionIds: ['m-1', 'm-2'], accountId: 'work', stopOld: false }, actions)).question)
    .toBe(MOVE_SESSIONS_QUESTION(1, 'Work', false, []))
})

test('Move refuses no session, too many, one gone, every one on the target already, and an account not signed in', async () => {
  const { actions, calls } = fakeActions()
  const tried = async (body: object) => post('accounts.move', body, actions)
  expect((await tried({ sessionIds: [], accountId: 'work' })).status).toBe(400)
  expect((await tried({ sessionIds: Array.from({ length: MOVE_MOST + 1 }, (_, i) => 'x' + i), accountId: 'work' })).status).toBe(400)
  expect((await tried({ sessionIds: ['m-1', 'gone'], accountId: 'work' })).status).toBe(404)
  expect((await tried({ sessionIds: ['m-2'], accountId: 'work' })).body).toEqual({ error: 'Those sessions are already on Work.' })
  expect((await tried({ sessionIds: ['m-1'], accountId: 'new' })).body).toEqual({ error: 'New is not signed in yet.' })
  expect((await tried({ sessionIds: ['m-1'], accountId: 'nobody' })).status).toBe(404)
  expect(calls).toEqual([])
})

test('a bring that fails answers its note and offers no restart', async () => {
  const { actions } = fakeActions()
  const failing = { ...actions, bring: async (): Promise<AccountsView> => ({ step: 'sessions', isLoading: false, note: 'That session is still running.', isError: true }) }
  const done = await confirmed('accounts.bring', { sessionId: 'old-1', accountId: 'acc-2', mode: 'move' }, BRING_QUESTION(OTHER, 'move', 'Default'), failing)
  expect(done).toEqual({ status: 400, body: { error: 'That session is still running.' } })
})

test('a confirm id works once, for its own op and arguments, within its time, in its own dashboard', async () => {
  let now = 1_000
  const { actions, calls } = fakeActions()
  const confirms = createConfirms(() => now)
  const again = (op: string, body: Record<string, unknown>, confirmId: string, store: DashboardConfirms = confirms) =>
    post(op, { ...body, confirmId }, actions, store)
  const work = asked(await post('accounts.add', { label: 'Work' }, actions, confirms))
  asked(await again('accounts.add', { label: 'Home' }, work.confirmId))
  asked(await again('accounts.add', { label: 'Work' }, work.confirmId))
  expect(calls).toEqual([])
  const off = asked(await post('relay.off', {}, actions, confirms))
  asked(await again('pair.start', {}, off.confirmId))
  expect(calls).toEqual([])
  const late = asked(await post('relay.off', {}, actions, confirms))
  now += CONFIRM_MS + 1
  asked(await again('relay.off', {}, late.confirmId))
  const other = asked(await post('relay.off', {}, actions, confirms))
  asked(await again('relay.off', {}, other.confirmId, createConfirms(() => now)))
  expect(calls).toEqual([])
  const fresh = asked(await post('relay.off', {}, actions, confirms))
  expect((await again('relay.off', {}, fresh.confirmId)).status).toBe(200)
  asked(await again('relay.off', {}, fresh.confirmId))
  expect(calls).toEqual(['relayOff'])
})

test('at most 16 questions wait at once; the oldest goes first', async () => {
  const { actions, calls } = fakeActions()
  const confirms = createConfirms()
  const ids = []
  for (let i = 0; i < 17; i++) ids.push(asked(await post('relay.off', {}, actions, confirms)).confirmId)
  expect((await post('relay.off', { confirmId: ids[1] }, actions, confirms)).status).toBe(200)
  asked(await post('relay.off', { confirmId: ids[0] }, actions, confirms))
  expect(calls).toEqual(['relayOff'])
})

test('a failing action answers a plain line, and the log keeps the last 200 lines', async () => {
  const { actions } = fakeActions()
  const broken = { ...actions, facts: async () => { throw new Error('C:\\secret\\path') } }
  const failed = await get('overview', broken)
  expect(failed.status).toBe(500)
  expect(JSON.stringify(failed.body)).not.toContain('secret')
  const log = createLog()
  for (let i = 0; i < LOG_LINES + 5; i++) log.add('line ' + i)
  expect(log.read()).toHaveLength(LOG_LINES)
  expect(log.read()[0]!.text).toBe('line 5')
})

test('the log keeps no link past its origin, no token and no code, and a step said again is one line', () => {
  expect(withoutSecrets('Sign in at https://login.example.dev/a/1f2e3d4c5b, then pair at https://app.example.dev/#t=abc'))
    .toBe('Sign in at https://login.example.dev/…, then pair at https://app.example.dev/…')
  expect(withoutSecrets('Afar now uses https://relay.example.dev.')).toBe('Afar now uses https://relay.example.dev.')
  expect(withoutSecrets('token abcdefghijklmnopqrstuvwxyz0123 and code 482913 on port 8787, afar-core 0.1.0'))
    .toBe('token [hidden] and code [code] on port 8787, afar-core 0.1.0')
  const log = createLog()
  log.add('Waiting for Tailscale…')
  log.add('Waiting for Tailscale…')
  log.add('   ')
  expect(log.read().map(l => l.text)).toEqual(['Waiting for Tailscale…'])
})

/** Lets the fake helper's promises settle; the mod runtime has no timers to wait on here. */
async function settle(rounds = 50) {
  for (let i = 0; i < rounds; i++) await Promise.resolve()
}

/** A helper process made of lines written by the test. */
function fakeHelper(lines: string[]) {
  let push: (chunk: Chunk | undefined) => void = () => {}
  const queue: (Chunk | undefined)[] = lines.map(text => ({ stream: 'stdout', text: text + '\n' }))
  let isEnded = false
  const stream: Stream = {
    [Symbol.asyncIterator]() {
      return {
        next: async () => {
          const chunk = queue.length ? queue.shift() : await new Promise<Chunk | undefined>(resolve => { push = resolve })
          return chunk && !isEnded ? { value: chunk, done: false } : { value: undefined as never, done: true }
        },
      }
    },
    return: async () => { isEnded = true; push(undefined); return undefined },
  }
  return { stream, write: (text: string) => { if (queue.length || isEnded) queue.push({ stream: 'stdout', text: text + '\n' }); else push({ stream: 'stdout', text: text + '\n' }) }, end: () => stream.return() }
}

const READY = JSON.stringify({ type: 'ready', dashboard: 2, port: 4321, token: 'control-token', open: 'one-time-open-token-0123', helperVersion: '0.1.0' })

function childDeps(helper: ReturnType<typeof fakeHelper>, opened: boolean | 'throw' = true) {
  const posts: { path: string; body?: unknown; token: string }[] = []
  const urls: string[] = []
  const notes: string[] = []
  const deps: ChildDeps = {
    spawn: argv => { expect(argv.slice(1)).toEqual(['dashboard', '--parent-pid', '42']); return helper.stream },
    post: async (_port, token, path, body) => {
      posts.push({ path, body, token })
      if (path === '/v1/shutdown') void helper.end()
      return 204
    },
    every: () => ({ cancel() {} }),
    after: () => ({ cancel() {} }),
    open: async url => { if (opened === 'throw') throw new Error('no'); urls.push(url); return opened },
    answer: async request => ({ status: 200, body: { echoed: request.op } }),
    note: text => notes.push(text),
  }
  return { deps, posts, urls, notes }
}

test('the helper starts, its page opens with the one-time link, and that link is never returned or logged', async () => {
  const helper = fakeHelper([READY])
  const { deps, urls, notes } = childDeps(helper)
  const running = await startChild('afar-core', '42', deps)
  expect('problem' in running).toBe(false)
  expect(urls).toEqual(['http://127.0.0.1:4321/#t=one-time-open-token-0123'])
  expect(JSON.stringify(running)).not.toContain('one-time-open-token')
  expect(notes.join(' ')).not.toContain('one-time-open-token')
  if ('problem' in running) return
  await running.stop()
  expect(notes).toContain('The dashboard stopped.')
})

test('each browser request on stdout is answered through the control API with the bearer token', async () => {
  const helper = fakeHelper([READY])
  const { deps, posts } = childDeps(helper)
  const running = await startChild('afar-core', '42', deps)
  helper.write(JSON.stringify({ type: 'request', id: 7, method: 'GET', op: 'overview', body: null }))
  helper.write(JSON.stringify({ type: 'request', id: 'x', method: 'GET', op: 'overview' }))
  await settle()
  expect(posts.filter(p => p.path === '/v1/reply')).toEqual([{ path: '/v1/reply', token: 'control-token', body: { id: 7, status: 200, body: { echoed: 'overview' } } }])
  if (!('problem' in running)) await running.stop()
})

test('a helper that never says ready, or a browser that will not open, stops it with one line', async () => {
  const silent = fakeHelper([])
  const quiet = childDeps(silent)
  quiet.deps.after = (_ms, fn) => { fn(); return { cancel() {} } }
  expect(await startChild('afar-core', '42', quiet.deps)).toEqual({ problem: 'Afar could not start its helper for the dashboard.' })
  const older = fakeHelper([READY.replace('"dashboard":2', '"dashboard":1')])
  const cookies = childDeps(older)
  cookies.deps.after = (_ms, fn) => { void Promise.resolve().then(fn); return { cancel() {} } }
  expect(await startChild('afar-core', '42', cookies.deps)).toEqual({ problem: 'Afar could not start its helper for the dashboard.' })
  expect(cookies.urls).toEqual([])
  const helper = fakeHelper([READY])
  const closed = childDeps(helper, false)
  expect(await startChild('afar-core', '42', closed.deps)).toEqual({ problem: 'Afar could not open the dashboard in your default browser.' })
})

test('the stop reason the helper gives is what the log says', async () => {
  const helper = fakeHelper([READY])
  const { deps, notes } = childDeps(helper)
  const running = await startChild('afar-core', '42', deps)
  helper.write(JSON.stringify({ type: 'stopped', reason: 'idle' }))
  await settle()
  await helper.end()
  if (!('problem' in running)) expect(await running.done).toBe('idle')
  await settle()
  expect(notes).toContain('The dashboard stopped after 15 idle minutes.')
})

test('a link used twice, or never, says why the dashboard stopped', async () => {
  for (const [reason, said] of [['reused', 'used twice'], ['unused', 'not opened within a minute']] as const) {
    const helper = fakeHelper([READY])
    const { deps, notes } = childDeps(helper)
    const running = await startChild('afar-core', '42', deps)
    helper.write(JSON.stringify({ type: 'stopped', reason }))
    await settle()
    await helper.end()
    if (!('problem' in running)) expect(await running.done).toBe(reason)
    await settle()
    expect(notes.join(' ')).toContain(said)
  }
})

test('turning the relay off from the page asks its sign-out question in the page, as a setup the page started', async () => {
  resetPageSetup()
  const { actions } = fakeActions()
  const off: DashboardActions = { ...actions, relayOff: async ask => ({ text: 'Off. ' + await ask('Sign it out too?', ['Keep it', 'Sign out'], 'show') }) }
  expect(await confirmed('relay.off', {}, RELAY_OFF_QUESTION, off)).toEqual({ status: 200, body: { text: OFF_STARTED } })
  const shown = (await get('relay', off)).body as { setup: { question: { confirmId: string } } }
  expect(shown.setup).toMatchObject({ way: OFF_SETUP.way, label: OFF_SETUP.label, isDone: false,
    question: { text: 'Sign it out too?', options: ['Keep it', 'Sign out'] } })
  // One setup at a time: nothing else starts, and no question is asked for it.
  expect(await post('relay.off', {}, off)).toEqual({ status: 409, body: { error: 'A relay setup is already under way here. Stop it first.' } })
  expect((await post('relay.answer', { answer: 'Sign out', confirmId: shown.setup.question.confirmId }, off)).status).toBe(200)
  await settle()
  expect(((await get('relay', off)).body as { setup: unknown }).setup).toMatchObject({ isDone: true, text: 'Off. Sign out' })
})
