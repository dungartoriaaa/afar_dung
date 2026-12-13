import type { Message } from '../vendor/deps.js'

// A turn that ended on an API error or a refusal, as Claude Code shows it: a
// line in the thread with what the engine said, and the push's words. The
// error's kind and details come from `classic.StopFailure` (`error`,
// `error_details` on 2.1.335), the refusal's category and explanation from
// `turn.complete` (`reason: 'refusal'`). The engine reports no retry count, so
// none is named. Text from the API is untrusted: one plain line, cut short.

type Note = Extract<Message, { type: 'turn.note' }>

/** The API error that ended a turn: its kind in Claude Code's word (`overloaded`, ...), and the engine's details. */
export type TurnFailure = { error: string; details: string }
/** What the API said of a refusal: its category and explanation, empty when it sent none. */
export type TurnRefusal = { category: string; explanation: string }

/** Longest text of the API a phone is sent. */
const TEXT_MAX = 600
/** Longest push line. */
const PUSH_MAX = 200
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]+/g
const KIND = /^[a-z][a-z0-9_]{0,39}$/

/** Text from the API on one plain line, cut short; anything but a string reads as none. */
export function plainLine(value: unknown, max = TEXT_MAX): string {
  if (typeof value !== 'string') return ''
  const line = value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()
  return line.length > max ? line.slice(0, max - 1) + '…' : line
}

export function failureOf(error: unknown, details: unknown): TurnFailure {
  return { error: typeof error === 'string' && KIND.test(error) ? error : 'unknown', details: plainLine(details) }
}

/** The refusal `turn.complete` carries; empty fields where the API sent none or an older build carries none. */
export function refusalOf(refusal: unknown): TurnRefusal {
  const r = (refusal && typeof refusal === 'object' ? refusal : {}) as { category?: unknown; explanation?: unknown }
  return { category: plainLine(r.category, 60), explanation: plainLine(r.explanation) }
}

/** The thread's line for a turn an API error ended: `detail` its kind (none when the engine did not say), `text` its details. */
export function failureNote(sessionId: string, turnId: string, failure?: TurnFailure): Note {
  return { v: 1, type: 'turn.note', sessionId, rowId: turnId + ':error', kind: 'error', text: failure?.details ?? '',
    ...(failure && { detail: failure.error }) }
}

/** The thread's line for a refused turn: `text` the API's explanation, `detail` its category. */
export function refusalNote(sessionId: string, turnId: string, refusal: TurnRefusal): Note {
  return { v: 1, type: 'turn.note', sessionId, rowId: turnId + ':refusal', kind: 'refusal', text: refusal.explanation,
    ...(refusal.category && { detail: refusal.category }) }
}

/** The push's words, in Claude Code's English: "API Error: …"; none when nothing is known (the phone's own line shows). */
export function failureLine(failure?: TurnFailure): string {
  return failure ? plainLine('API Error: ' + (failure.details || failure.error.replace(/_/g, ' ')), PUSH_MAX) : ''
}

export function refusalLine(refusal: TurnRefusal): string {
  return plainLine('Claude Code is unable to respond to this request.' + (refusal.explanation && ' ' + refusal.explanation), PUSH_MAX)
}
