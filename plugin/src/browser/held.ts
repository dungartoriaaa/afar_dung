import type { EngineInterface } from 'claude-code'
import { askAnywhere, type PhoneMay } from '../mirror/asks'
import { call, Refusal } from './link'
import { siteOf } from './sites'
import type { BrowserState } from './state'

// Held requests in Careful mode (docs/chrome-link.md). The extension holds
// what the page sends right after a step of Claude's: after an ordinary step
// only a form, an upload or a download, after a risky press everything that
// could change something (extension/src/background/guard.ts). This asks the
// person about it, once per step, on the computer or a paired phone, and
// answers the extension.
// Nothing held goes on without a yes: no, nobody there, or no answer in
// ASK_MS fails it, and Claude is told why.

/** How long a decision waits for the person; the extension fails a held request by itself a little later. */
export const ASK_MS = 115_000
/** The most `fetch.held` waits for the window after a risky step to close: the page quiet for 3 s, at most 10 s after the step (guard.ts). */
const HELD_WAIT_MS = 11_000
/**
 * After an ordinary step only a form, an upload or a download is held, and a
 * page starts those at once: a short settle, not the quiet window. One held
 * later is asked about with Claude's next step.
 */
export const ORDINARY_WAIT_MS = 300
const LET_GO = 'Let it go'
const BLOCK = 'Block it'
const SHOWN_MAX = 3
const PATH_CHARS = 60

/** A request the extension holds, as `fetch.held` gives it. */
export type Held = { holdId: string; method: string; url: string; kind: 'request' | 'form' | 'upload' | 'download' }

/** What a step of Claude's was, for the question: "clicked “Place order”". */
export type Doing = { what: string; host?: string }

/** The answer to one of these questions, or that none came in time. */
export const TIMED_OUT: unique symbol = Symbol('timed out')

/**
 * Asks with the decision's time limit; dismissed or nobody there rejects, as askAnywhere does. Its time up, the
 * question is withdrawn: the computer's dialog and every phone's card close (mirror/asks.ts).
 */
export async function askInTime($: EngineInterface, question: string, options: string[], header: string, phone: PhoneMay): Promise<string | typeof TIMED_OUT> {
  const withdraw = new AbortController()
  const late = $.clock.sleep(ASK_MS).then((): typeof TIMED_OUT => TIMED_OUT)
  const asked = Promise.race([askAnywhere($, question, { options, header, phone, signal: withdraw.signal }), late])
  // After the race heard the time is up, so it settles on TIMED_OUT, not on the withdrawn ask's rejection.
  void late.then(() => withdraw.abort())
  return asked
}

/**
 * After a step on a tab: what the page sent in its window is asked about and
 * answered; the line Claude reads, or a Refusal when the person did not let it
 * go. Requests to `approvedSite` go without asking when the person already
 * said yes to the step itself (a press they allowed, an upload they named).
 */
export async function settleHeld($: EngineInterface, state: BrowserState, tabId: number, doing: Doing, approvedSite?: string,
  waitMs = HELD_WAIT_MS): Promise<string> {
  const got = await call($, state, 'fetch.held', { tabId, waitMs }) as { held?: Held[] } | undefined
  const held = (got?.held ?? []).filter(isHeld)
  if (!held.length) return ''
  const approved = held.filter(h => approvedSite !== undefined && siteOf(h.url)?.site === approvedSite)
  const asked = held.filter(h => !approved.includes(h))
  const lines: string[] = []
  if (approved.length) lines.push(await letGo($, state, approved, 'with the step the person allowed'))
  if (!asked.length) return lines.join(' ')
  const question = `After Claude ${doing.what}${doing.host ? ` on ${doing.host}` : ''}, the page wants to ${summary(asked)}. Let it go?`
  let answer: string | typeof TIMED_OUT
  try {
    answer = await askInTime($, question, [LET_GO, BLOCK], 'Browser', 'answer')
  } catch {
    await decide($, state, asked, false)
    throw new Refusal(`The person was not there to answer, so Afar blocked what the page wanted to send after Claude ${doing.what}: ${listed(asked)}. ` +
      'The page may show an error. Ask the person before trying it again.')
  }
  if (answer === LET_GO) {
    lines.push(await letGo($, state, asked, 'after the person let it go'))
    return lines.join(' ')
  }
  await decide($, state, asked, false)
  const said = answer === TIMED_OUT ? 'Nobody answered within two minutes, so Afar blocked'
    : answer === BLOCK ? 'The person blocked' : `The person blocked it and said: ${JSON.stringify(answer)}. Afar blocked`
  throw new Refusal(`${said} what the page wanted to send after Claude ${doing.what}: ${listed(asked)}. ` +
    'Afar failed the request, so the page may show an error. Ask the person what to do instead.')
}

/** Sends them on; one the extension had already let go of (timed out, the tab taken back) is named. */
async function letGo($: EngineInterface, state: BrowserState, held: Held[], why: string): Promise<string> {
  const outcomes = await decide($, state, held, true)
  const sent = held.filter(h => outcomes[h.holdId] === 'sent')
  const lost = held.filter(h => outcomes[h.holdId] !== 'sent')
  const parts: string[] = []
  if (sent.length) parts.push(`The page sent ${listed(sent)} ${why}.`)
  const failed = lost.filter(h => outcomes[h.holdId] === 'timed-out' || outcomes[h.holdId] === 'let-go')
  const dropped = lost.filter(h => !failed.includes(h))
  if (failed.length) parts.push(`${listed(failed)} did not go: Afar had already failed it (no answer in time, or the person took the tab back).`)
  if (dropped.length) parts.push(`${listed(dropped)} did not go: the page had already dropped it.`)
  return parts.join(' ')
}

async function decide($: EngineInterface, state: BrowserState, held: Held[], allow: boolean): Promise<Record<string, string>> {
  const got = await call($, state, 'fetch.decide', { holdIds: held.map(h => h.holdId), allow }).catch(() => undefined) as
    { outcomes?: Record<string, string> } | undefined
  return got?.outcomes ?? {}
}

/** "send POST shop.example/order", "download a file from …", or "send 3 requests: …". */
function summary(held: Held[]): string {
  if (held.length === 1) {
    const h = held[0]!
    if (h.kind === 'download') return `download a file from ${where(h.url)}`
    if (h.kind === 'upload') return `send form data that may carry files: ${h.method} ${where(h.url)}`
    if (h.kind === 'form') return `submit a form: ${h.method} ${where(h.url)}`
    return `send ${h.method} ${where(h.url)}`
  }
  return `send ${held.length} requests: ${listed(held)}`
}

function listed(held: Held[]): string {
  const shown = held.slice(0, SHOWN_MAX).map(h => (h.kind === 'download' ? `a download from ${where(h.url)}` : `${h.method} ${where(h.url)}`))
  return held.length > SHOWN_MAX ? `${shown.join(', ')} and ${held.length - SHOWN_MAX} more` : shown.join(', ')
}

/** Host and path, never the query (it may carry what the page typed), cut short. */
function where(url: string): string {
  try {
    const parsed = new URL(url)
    const shown = parsed.host + (parsed.pathname === '/' ? '' : parsed.pathname)
    return shown.length > PATH_CHARS ? shown.slice(0, PATH_CHARS - 1) + '…' : shown
  } catch {
    return 'an address Afar cannot read'
  }
}

function isHeld(value: unknown): value is Held {
  const h = value as Held
  return !!h && typeof h.holdId === 'string' && typeof h.method === 'string' && typeof h.url === 'string'
}
