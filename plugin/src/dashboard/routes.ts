import type { AccountRow, AccountsView, OtherSession, PairedPhone, PairView, RelayView } from '../../types'
import type { AccountBoard, MovableSession } from '../accounts/board'
import type { MoveRow } from '../accounts/moves'
import type { AfarLog } from '../log-lines'
import type { SetupFacts } from '../setup/status'
import { qrSvg } from '../ui/qr'
import { b64urlEncode } from '../vendor/deps.js'
import type { Ask, Said } from '../own-relay/flow'
import {
  answerQuestion, leaveSetup, LEAVE_QUESTION, OFF_SETUP, pickOf, runningSetup, setupShown, startSetup, wayRows, type RelayRunner,
} from './relay'

// The dashboard's API, answered by the mod: afar-core hands each browser
// request over (core/README.md, "Dashboard"), and every view and action here
// calls what the Afar pane and the commands call, bound to the session in
// register.tsx, so the browser and the pane never disagree. Every change
// answers 409 with a question and a single-use confirm id bound to the op and
// its arguments; only the same request carrying that id goes ahead. The id
// reaches only the page that asked, so a request forged blind (a body flag,
// another port's page) can never confirm anything.

export type Request = { method: 'GET' | 'POST'; op: string; body: unknown }
export type Answer = { status: number; body: unknown }

/** A session row as the phones see it (mirror/registry.ts). */
export type SessionRow = { sessionId: string; title: string; status: string; folder?: string }

/** What the dashboard can read and do, each one the pane's or a command's own function. */
export type DashboardActions = {
  facts(): Promise<SetupFacts>
  sessions(): Promise<SessionRow[]>
  accounts(): Promise<AccountRow[]>
  pairView(): Promise<PairView>
  startPairing(): Promise<void>
  submitCode(code: string): Promise<void>
  revoke(phone: PairedPhone): Promise<string>
  /** The pane's Relay row: the setup under way, its step and the page it needs. */
  relayRow(): Promise<RelayView>
  /** The ways the pane's first question offers here, best first (own-relay/first.ts, firstChoice). */
  relayWays(): Promise<string[]>
  /** The pane's relay setup, for a way the page picked (dashboard/relay.ts). */
  relay: RelayRunner
  /** `/afar relay off` as a setup the page started, its question put to `ask`; why not when the phones still use it. */
  relayOff(ask: Ask, signal: AbortSignal): Promise<Said>
  switchAccount(name: string): Promise<{ text: string; isError: boolean }>
  addAccount(label: string): Promise<{ text: string; isError: boolean }>
  /** The sessions other accounts hold, as the pane lists them (accounts/actions.ts, otherSessions). */
  otherSessions(): Promise<OtherSession[]>
  /** The pane's Copy or Move into this session's account, the question already answered (accounts/actions.ts, bringHere). */
  bring(session: OtherSession, mode: 'copy' | 'move'): Promise<AccountsView>
  /** The pane's Restart here (accounts/actions.ts, restartHere). */
  restart(view: Extract<AccountsView, { step: 'restart' }>): Promise<AccountsView>
  /** The Accounts page: a card per sign-in with its live sessions (accounts/board.ts). */
  board(): Promise<AccountBoard>
  /** The conversations the Accounts page can move, live and recent closed. */
  movable(): Promise<MovableSession[]>
  /** The moves this dashboard started, each row's progress. */
  moves(): Promise<{ rows: MoveRow[]; isBusy: boolean }>
  /** New sessions from phones start on this account. */
  prefer(accountId: string): Promise<{ text: string; isError: boolean }>
  /** Afar forgets an added account; its folder stays (accounts/actions.ts, forgetAccount). */
  forget(accountId: string): Promise<{ text: string; isError: boolean }>
  /** Each session copied to the account and resumed there, at most three at once (accounts/moves.ts). */
  move(sessions: MovableSession[], accountId: string, stopOld: boolean): Promise<{ text: string; isError: boolean }>
  /** Each Chrome profile with a live link file: connected now, its Full DevTools access switch and Careful mode as its extension reports them. */
  chromeProfiles(): Promise<ChromeProfile[]>
  /** `/afar chrome careful on|off` for one connected profile, by id: the line it says. */
  chromeCareful(id: string, on: boolean): Promise<string>
  /** `/afar chrome forget` for one connected profile: a site, or a kind of click on a host. */
  chromeForget(id: string, entry: { site: string } | { kind: string; host: string }): Promise<string>
}

export type ChromeProfile = {
  id: string
  name: string
  isConnected: boolean
  devtools?: boolean
  careful?: { on: boolean; sites: string[]; actions: { kind: string; host: string }[] }
}

export type DashboardInfo = { helperVersion: string }

/** The Log: this session's Afar lines (log-lines.ts), what the dashboard did among them; never a link, a token or a code. */
export { createLog, LOG_LINES, type LogLine } from '../log-lines'
export type DashboardLog = AfarLog

export const PAIR_QUESTION = 'Pair a new phone with this computer? A QR code shows here for the phone to scan.'
export const PAIR_CODE_QUESTION = (phone: string) => `Pair ${phone} with this computer? Confirm only if it is your own phone.`
export const REVOKE_QUESTION = (label: string) => `Remove ${label}? It stops reaching this computer and must be paired again.`
export const OFF_STARTED = 'Afar is turning off the relay on this computer; this page says when it is done.'
const BUSY = 'A relay setup is already under way here. Stop it first.'
export const RELAY_OFF_QUESTION = 'Turn off the relay on this computer? Nothing starts it at login, and Tailscale Funnel stops publishing it.'
export const SWITCH_QUESTION = (label: string) => `Open a new Claude Code session under ${label}? This session stays as it is.`
export const ADD_QUESTION = (label: string) => `Add an account called ${label}? A new Claude Code terminal opens for it to sign in.`
export const BRING_QUESTION = (session: OtherSession, mode: 'copy' | 'move', here: string) =>
  (session.isOrganization ? `This conversation belongs to ${session.organization ?? session.account}. ` : '') +
  (mode === 'copy'
    ? `Copy "${session.title}" from ${session.account} to ${here}? ${session.account} keeps it too.`
    : `Move "${session.title}" from ${session.account} to ${here}? Afar removes it there once the copy is checked, and keeps a backup.`)
export const PREFER_QUESTION = (label: string) => `Start new sessions from your phones on ${label}? Sessions running now stay where they are.`
export const REMOVE_QUESTION = (label: string, folder: string) =>
  `Remove ${label} from Afar? Afar stops listing it; its folder and sign-in stay in ${folder}.`
export const MOVE_SESSIONS_QUESTION = (count: number, label: string, stopOld: boolean, organizations: readonly string[]) =>
  (organizations.length ? `These conversations include ones from ${organizations.join(' and ')}. ` : '') +
  `Move ${count === 1 ? 'this session' : count + ' sessions'} to ${label}? Each is copied there and resumed in a new terminal; ` +
  'the original stays where it is' + (stopOld ? ', and a live one ends once its copy runs.' : '.')
/** The most sessions one Move takes. */
export const MOVE_MOST = 50
export const RESTART_QUESTION = (title: string, here: string) => `Resume "${title}" on ${here} in a new terminal?`
export const DEVTOOLS_PLACE = 'Change it in the Afar Browser Link toolbar popup in Chrome ("Full DevTools access"). Only that switch changes it.'
export const CAREFUL_QUESTION = (name: string, on: boolean) => on
  ? `Turn on Careful mode in Chrome profile ${name}? Afar then asks before Claude uses a new site or clicks something that pays, sends, deletes or submits.`
  : `Turn off Careful mode in Chrome profile ${name}? Claude then decides on its own, with no questions from Afar.`
export const FORGET_QUESTION = (name: string, what: string) => `Forget "Always allow ${what}" in Chrome profile ${name}?`

/** What the pane offers after a session was brought over: Restart here, by session id; the last few only. */
const MOST_RESTARTS = 8
const restarts = new Map<string, Extract<AccountsView, { step: 'restart' }>>()

/** How long a question stays answerable, and how many wait at once. */
export const CONFIRM_MS = 2 * 60_000
const MAX_CONFIRMS = 16

/** The dashboard's open questions, one store per dashboard helper. */
export function createConfirms(now: () => number = Date.now, newId = () => b64urlEncode(crypto.getRandomValues(new Uint8Array(16)))) {
  const pending = new Map<string, { op: string; args: string; until: number }>()
  return {
    /** 409 with the question and a fresh id bound to this op and these arguments. */
    ask(op: string, args: object, question: string): Answer {
      const id = newId()
      pending.set(id, { op, args: JSON.stringify(args), until: now() + CONFIRM_MS })
      for (const oldest of pending.keys()) {
        if (pending.size <= MAX_CONFIRMS) break
        pending.delete(oldest)
      }
      return { status: 409, body: { confirm: question, confirmId: id } }
    },
    /** Whether the body brings back a live id of exactly this op and these arguments; any id it names is spent. */
    take(op: string, args: object, body: unknown): boolean {
      const id = field(body, 'confirmId')
      if (typeof id !== 'string') return false
      const asked = pending.get(id)
      pending.delete(id)
      return asked !== undefined && asked.op === op && asked.args === JSON.stringify(args) && now() <= asked.until
    },
  }
}
export type DashboardConfirms = ReturnType<typeof createConfirms>

const ok = (body: unknown): Answer => ({ status: 200, body })
const fail = (status: number, error: string): Answer => ({ status, body: { error } })

function field(body: unknown, name: string): unknown {
  return body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined
}
const text = (body: unknown, name: string, max = 200) => {
  const value = field(body, name)
  return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : undefined
}

/** Answers one request; a failure answers 500 with a plain line and never a stack or a secret. */
export async function answer(request: Request, actions: DashboardActions, info: DashboardInfo, log: DashboardLog,
  confirms: DashboardConfirms): Promise<Answer> {
  try {
    return request.method === 'GET'
      ? await view(request.op, actions, info, log)
      : await act(request.op, request.body, actions, log, confirms)
  } catch {
    return fail(500, 'Afar could not do that. Try again, or check /afar status in Claude Code.')
  }
}

async function view(op: string, actions: DashboardActions, info: DashboardInfo, log: DashboardLog): Promise<Answer> {
  switch (op) {
    case 'overview': {
      const [facts, sessions] = await Promise.all([actions.facts(), actions.sessions().catch(() => [])])
      return ok({ ...overview(facts), helperVersion: info.helperVersion, sessions: sessions.filter(s => s.status !== 'ended').length })
    }
    case 'phones': return ok({ phones: (await actions.facts()).phones })
    case 'pair': return ok(pairShown(await actions.pairView()))
    case 'relay': {
      const [facts, row] = await Promise.all([actions.facts(), actions.relayRow()])
      const setup = setupShown(row, isShared(facts))
      return ok({ relay: facts.relay, ...(setup && { setup }) })
    }
    case 'relay.ways': {
      const [facts, ways] = await Promise.all([actions.facts(), actions.relayWays()])
      return ok({ ways: wayRows(ways, isShared(facts)) })
    }
    case 'accounts.others': return ok({ sessions: (await actions.otherSessions()).map(({ cwd: _cwd, ...shown }) => shown) })
    case 'accounts': return ok({ accounts: await actions.accounts() })
    case 'accounts.board': return ok(await actions.board())
    case 'accounts.movable': return ok({ sessions: (await actions.movable()).map(({ cwd: _cwd, ...shown }) => shown) })
    case 'accounts.moves': return ok(await actions.moves())
    case 'sessions': return ok({ sessions: await actions.sessions() })
    case 'chrome': {
      const [facts, profiles] = await Promise.all([actions.facts(), actions.chromeProfiles().catch(() => [])])
      return ok({ chrome: facts.chrome, profiles, devtoolsPlace: DEVTOOLS_PLACE })
    }
    case 'log': return ok({ lines: log.read() })
    default: return fail(404, 'No such view.')
  }
}

async function act(op: string, body: unknown, actions: DashboardActions, log: DashboardLog, confirms: DashboardConfirms): Promise<Answer> {
  // The question, unless the body brings back the id of this very question.
  const ask = (args: object, question: string) => confirms.take(op, args, body) ? undefined : confirms.ask(op, args, question)
  switch (op) {
    case 'pair.start': {
      const asked = ask({}, PAIR_QUESTION)
      if (asked) return asked
      await actions.startPairing()
      log.add('Started pairing a phone from the dashboard.')
      return ok(pairShown(await actions.pairView()))
    }
    case 'pair.code': {
      const code = text(body, 'code', 6)
      if (!code || !/^\d{6}$/.test(code)) return fail(400, 'Type the 6 digits the phone shows.')
      const shown = await actions.pairView()
      if (shown.step !== 'code') return ok(pairShown(shown))
      const asked = ask({ code }, PAIR_CODE_QUESTION(shown.phone))
      if (asked) return asked
      await actions.submitCode(code)
      return ok(pairShown(await actions.pairView()))
    }
    case 'chrome.careful': {
      const id = text(body, 'id')
      const on = field(body, 'on')
      const profile = id ? (await actions.chromeProfiles()).find(p => p.id === id && p.isConnected) : undefined
      if (!id || !profile || typeof on !== 'boolean') return fail(404, 'That Chrome profile is not connected now.')
      const asked = ask({ id, on }, CAREFUL_QUESTION(profile.name, on))
      if (asked) return asked
      const said = await actions.chromeCareful(id, on)
      log.add(said)
      return ok({ text: said })
    }
    case 'chrome.forget': {
      const id = text(body, 'id')
      const site = text(body, 'site')
      const kind = text(body, 'kind')
      const host = text(body, 'host')
      const profile = id ? (await actions.chromeProfiles()).find(p => p.id === id && p.isConnected) : undefined
      if (!id || !profile) return fail(404, 'That Chrome profile is not connected now.')
      const entry = site ? { site } : kind && host ? { kind, host } : undefined
      if (!entry) return fail(400, 'Name a site, or a kind of click and a host.')
      const asked = ask({ id, ...entry }, FORGET_QUESTION(profile.name, site ?? `${kind} on ${host}`))
      if (asked) return asked
      const said = await actions.chromeForget(id, entry)
      log.add(said)
      return ok({ text: said })
    }
    case 'devices.revoke': {
      const id = text(body, 'deviceId')
      const phone = id && (await actions.facts()).phones.find(p => p.deviceId === id)
      if (!phone) return fail(404, 'That phone is not paired with this computer.')
      const asked = ask({ deviceId: phone.deviceId }, REVOKE_QUESTION(phone.label))
      if (asked) return asked
      const said = await actions.revoke(phone)
      log.add(said)
      return ok({ text: said })
    }
    case 'relay.pick': {
      const pick = pickOf(text(body, 'way', 300) ?? '')
      if (!pick) return fail(400, 'Pick one of the ways, or type an https address.')
      if (runningSetup()) return fail(409, BUSY)
      const asked = ask({ way: pick.way }, pick.question)
      if (asked) return asked
      if (!startSetup(pick, (page, signal) => actions.relay.run(pick.way, page, signal))) return fail(409, BUSY)
      log.add(`Started setting up ${pick.label} from the dashboard.`)
      return ok({ text: `Setting up ${pick.label}.` })
    }
    case 'relay.answer': {
      const id = text(body, 'confirmId')
      const said = text(body, 'answer', 300)
      if (!id || !said) return fail(400, 'Pick an answer.')
      if (!answerQuestion(id, said)) return fail(409, 'That question is no longer open.')
      return ok({ text: 'Answered.' })
    }
    case 'relay.leave': {
      const running = runningSetup()
      if (!running) return fail(409, 'No relay setup is under way here.')
      const asked = ask({}, LEAVE_QUESTION(running.label, isShared(await actions.facts())))
      if (asked) return asked
      await leaveSetup(actions.relay)
      log.add(`Stopped setting up ${running.label} from the dashboard.`)
      return ok({ text: 'The setup stopped. Anything it already started stays.' })
    }
    case 'relay.off': {
      if (runningSetup()) return fail(409, BUSY)
      const asked = ask({}, RELAY_OFF_QUESTION)
      if (asked) return asked
      // Its question, whether the built-in Tailscale node signs out too, is asked in the page like a setup's.
      if (!startSetup(OFF_SETUP, (page, signal) => actions.relayOff(page, signal))) return fail(409, BUSY)
      log.add(OFF_STARTED)
      return ok({ text: OFF_STARTED })
    }
    case 'accounts.add': {
      const label = text(body, 'label', 40)
      if (!label) return fail(400, 'Name the account, for example Work.')
      const asked = ask({ label }, ADD_QUESTION(label))
      if (asked) return asked
      const said = await actions.addAccount(label)
      log.add(said.text)
      return said.isError ? fail(400, said.text) : ok({ text: said.text })
    }
    case 'accounts.switch': {
      const id = text(body, 'accountId')
      const row = id && (await actions.accounts()).find(a => a.id === id)
      if (!row) return fail(404, 'That account is not set up in Afar.')
      const asked = ask({ accountId: row.id }, SWITCH_QUESTION(row.label))
      if (asked) return asked
      const said = await actions.switchAccount(row.label)
      log.add(said.text)
      return said.isError ? fail(400, said.text) : ok({ text: said.text })
    }
    case 'accounts.prefer': {
      const id = text(body, 'accountId')
      const card = id && (await actions.board()).accounts.find(a => a.id === id)
      if (!card) return fail(404, 'That account is not set up in Afar.')
      if (card.isWaiting) return fail(400, `${card.label} is not signed in yet.`)
      const asked = ask({ accountId: card.id }, PREFER_QUESTION(card.label))
      if (asked) return asked
      const said = await actions.prefer(card.id)
      log.add(said.text)
      return said.isError ? fail(400, said.text) : ok({ text: said.text })
    }
    case 'accounts.remove': {
      const id = text(body, 'accountId')
      const card = id && (await actions.board()).accounts.find(a => a.id === id)
      if (!card) return fail(404, 'That account is not set up in Afar.')
      if (card.isDefault || card.isCurrent) return fail(400, "That account can't be removed here.")
      const asked = ask({ accountId: card.id }, REMOVE_QUESTION(card.label, card.folder))
      if (asked) return asked
      const said = await actions.forget(card.id)
      log.add(said.text)
      return said.isError ? fail(400, said.text) : ok({ text: said.text })
    }
    case 'accounts.move': {
      const ids = field(body, 'sessionIds')
      const id = text(body, 'accountId')
      const stopOld = field(body, 'stopOld') === true
      if (!Array.isArray(ids) || !ids.length || ids.length > MOVE_MOST || !ids.every(s => typeof s === 'string')) {
        return fail(400, 'Pick the sessions to move.')
      }
      const [board, movable] = await Promise.all([actions.board(), actions.movable()])
      const target = id ? board.accounts.find(a => a.id === id) : undefined
      if (!target) return fail(404, 'That account is not set up in Afar.')
      if (target.isWaiting) return fail(400, `${target.label} is not signed in yet.`)
      const picked = (ids as string[]).map(sessionId => movable.find(s => s.sessionId === sessionId))
      if (picked.some(s => !s)) return fail(404, 'Some of those sessions are gone. Look again.')
      const moving = (picked as MovableSession[]).filter(s => s.from !== target.id)
      if (!moving.length) return fail(400, `Those sessions are already on ${target.label}.`)
      // Out of an organization's account only after the question named it, as a phone's hand-off.
      const organizations = [...new Set(board.accounts.filter(a => a.isOrganization && moving.some(s => s.from === a.id))
        .map(a => a.organization ?? a.email ?? a.label))]
      const asked = ask({ sessionIds: ids, accountId: target.id, stopOld }, MOVE_SESSIONS_QUESTION(moving.length, target.label, stopOld, organizations))
      if (asked) return asked
      const said = await actions.move(moving, target.id, stopOld)
      log.add(said.text)
      return said.isError ? fail(400, said.text) : ok({ text: said.text })
    }
    case 'accounts.bring': {
      const mode = field(body, 'mode')
      const id = text(body, 'sessionId')
      const from = text(body, 'accountId')
      if (mode !== 'copy' && mode !== 'move') return fail(400, 'Choose Copy or Move.')
      const session = id && from && (await actions.otherSessions()).find(s => s.sessionId === id && s.accountId === from)
      if (!session) return fail(404, 'That session is no longer in your other accounts.')
      const here = (await actions.accounts()).find(a => a.isCurrent)?.label ?? 'this account'
      const asked = ask({ sessionId: session.sessionId, accountId: session.accountId, mode }, BRING_QUESTION(session, mode, here))
      if (asked) return asked
      const done = await actions.bring(session, mode)
      if (done.step !== 'restart') return fail(400, 'note' in done && done.note ? done.note : "Afar couldn't bring the conversation over.")
      restarts.delete(session.sessionId)
      restarts.set(session.sessionId, done)
      for (const oldest of restarts.keys()) if (restarts.size > MOST_RESTARTS) restarts.delete(oldest)
      log.add(done.note)
      return ok({ text: done.note, isError: done.isError === true, canRestart: Boolean(done.session.cwd), sessionId: session.sessionId })
    }
    case 'accounts.restart': {
      const id = text(body, 'sessionId')
      const brought = id ? restarts.get(id) : undefined
      if (!brought) return fail(404, 'Bring that session over first.')
      const here = (await actions.accounts()).find(a => a.isCurrent)?.label ?? 'this account'
      const asked = ask({ sessionId: brought.session.sessionId }, RESTART_QUESTION(brought.session.title, here))
      if (asked) return asked
      restarts.delete(brought.session.sessionId)
      const done = await actions.restart(brought)
      log.add(done.step === 'restart' ? done.note : 'Restarted a session.')
      return done.step === 'restart' && !done.isError ? ok({ text: done.note }) : fail(400, 'note' in done && done.note ? done.note : "Afar couldn't open a new terminal.")
    }
    default: return fail(404, 'No such action.')
  }
}

const isShared = (facts: SetupFacts) => facts.relay.kind === 'shared'

/** The overview: what afar_status reads, as fields. */
function overview(facts: SetupFacts) {
  const linked = facts.direct && !facts.direct.isOff ? Object.keys(facts.direct.links) : []
  return {
    relay: facts.relay,
    link: facts.direct?.isOff ? 'relay' : linked.length ? 'direct' : 'relay',
    directOff: facts.direct?.isOff ?? false,
    phones: facts.phones.length,
    connected: facts.phones.filter(p => p.isConnected).length,
    keep: facts.keep,
    chrome: facts.chrome,
    isHidden: facts.isHidden,
  }
}

/**
 * The pairing step for the browser: the QR as SVG for a scan and its own link,
 * the same one-time ticket, to open on a laptop; never the code the phone shows,
 * which the person types here.
 */
function pairShown(view: PairView) {
  if (view.step === 'scan') {
    return { step: 'scan', qr: qrSvg(view.url), url: view.url, expiresAt: view.expiresAt, computer: view.computer, fingerprint: view.fingerprint }
  }
  if (view.step === 'code') return { step: 'code', phone: view.phone, isWrong: view.isWrong, triesLeft: view.triesLeft }
  if (view.step === 'done') return { step: 'done', phone: view.phone }
  if (view.step === 'failed') return { step: 'failed', reason: view.reason }
  return { step: view.step }
}
