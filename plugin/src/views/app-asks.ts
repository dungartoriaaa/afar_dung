import type { Message } from '../vendor/deps.js'

// Questions the Claude app draws itself. Claude Desktop runs some tools in its
// own process (computer use, its browser pane, its session tools) and asks the
// person on a card of its own while the call runs. Claude Code sees only a call
// under way: no PermissionRequest hook, no `waiting` state. A phone then read
// "Working" for as long as nobody was at the computer. This file names those
// calls and says what each asks, in the words a phone shows.
//
// Only the app can allow them: it keeps the consent on its side (`_consent`,
// "set by the app"), which no mod may write. So a phone is never offered a Yes
// here, only a No, which refuses the call and lets Claude go on.

type Fields = Record<string, unknown>
type Choice = Extract<Message, { type: 'decision.request' }>['choices'][number]
/** `subject` ends the card's title ("Use File Explorer?"); `wants` is its first line and the notification's. */
type Wants = { subject: string; wants: string; reason?: string }

export type AppAsk = {
  subject: string
  text: string
  choices: Choice[]
  /** How long the call runs before phones hear of it: a question already allowed answers at once. */
  afterMs: number
  /** Only the app can allow it, so a person away from the computer can say not to wait on any such question. */
  isOnlyThere?: true
}

/** A call known to ask: long enough for one that needs no answer to return first. */
export const ASKS_AFTER_MS = 2_500
/** Any other call to the app's own tools: past what they take, the app is most likely asking something. */
export const SILENT_AFTER_MS = 45_000

/**
 * The tools of the servers the Claude app runs itself, any of which may show a card of the app's, but for its
 * bookkeeping (the plan list, panes, sidebar), which asks nothing however long a busy app takes over it.
 */
export const APP_TOOL = /^mcp__(computer-use|Claude_Browser|claude-in-chrome|terminal|scheduled-tasks|ccd_(?!turn__|view__|window__|sidebar__)[a-z_]+?)__(.+)$/

const SUBJECT_CHARS = 80
const LINE_CHARS = 300
const ONLY_THERE = 'The question is open in the Claude app on the computer, and only there can it be allowed. ' +
  'Answer No here and Claude goes on without it.'
/** What Claude reads for a question nobody can allow while the person is away: the one they answered so, and each after it. */
export const AWAY = 'The person answered on their phone: they are away from the computer, so nobody can allow this until their next ' +
  'message. Do not ask for it again before that. Do everything that does not need it, another way where there is one, and end with ' +
  'what is left for them to allow at the computer.'

const line = (value: unknown, most = LINE_CHARS) => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  return text.length > most ? text.slice(0, most - 1) + '…' : text
}
const lines = (value: unknown) => (Array.isArray(value) ? value.map(item => line(item)).filter(Boolean) : [])

/** The calls that ask by what they are, by server and tool. None from an entry: this call of it asks nothing. */
const ASKS: Record<string, (input: Fields) => Wants | undefined> = {
  'computer-use/request_access': input => {
    const apps = lines(input.apps).join(', ') || 'apps'
    const more = [input.clipboardRead === true && 'read the clipboard', input.clipboardWrite === true && 'write to the clipboard',
      input.systemKeyCombos === true && 'press system shortcuts'].filter(Boolean)
    return { subject: apps, wants: `Claude asks to control ${apps}${more.length ? ', and to ' + more.join(' and ') : ''}`,
      reason: line(input.reason) }
  },
  'computer-use/request_full_control': () => ({ subject: 'the whole screen', wants: 'Claude asks to take over the screen, mouse and keyboard' }),
  'Claude_Browser/request_access': input => {
    const site = line(input.url) || 'a site'
    return { subject: site, wants: `Claude asks to use ${site} in its browser` }
  },
  'ccd_directory/request_directory': input => {
    const path = line(input.path)
    return path ? { subject: path, wants: `Claude asks for access to ${path}` }
      : { subject: 'another folder', wants: 'Claude asks you to pick a folder' }
  },
  'ccd_session/start_session': input => (input.initiation === 'offer'
    ? { subject: 'a new session', wants: `Start "${line(input.title) || 'this task'}" in a new session, or do it here?` } : undefined),
  'ccd_session_mgmt/delete_session': input => {
    const count = Array.isArray(input.session_ids) ? input.session_ids.length : 1
    return { subject: 'Delete session', wants: `Claude asks to delete ${count === 1 ? 'a session' : count + ' sessions'} for good`,
      reason: line(input.reason) }
  },
  'ccd_session_mgmt/set_session_permission_mode': input =>
    ({ subject: `${line(input.mode) || 'another'} mode`, wants: `Claude asks to switch the permission mode to ${line(input.mode) || 'another one'}` }),
  'ccd_session_mgmt/set_remote_control': () =>
    ({ subject: 'Remote Control', wants: "Claude asks to change this session's Remote Control" }),
  'ccd_host/clean_up_worktrees': () => ({ subject: 'Clean up worktrees', wants: 'Claude asks to remove old worktrees' }),
}

const NO: Choice = { choiceId: 'deny', label: 'No, and tell Claude what to do differently', asksForText: true }
/** For a person who will be away a while: no later question of this kind holds the session up (mirror/session.ts). */
const SKIP: Choice = { choiceId: 'skip', label: "No, and don't wait on questions like this until my next message" }
/** The app's own second button on an offered session, which a refusal in those words stands for. */
const HERE: Choice = { choiceId: 'here', label: 'Do it here' }
const STOP: Choice = { choiceId: 'deny', label: 'Stop waiting for it, and tell Claude what to do differently', asksForText: true }

/** What a call to one of the Claude app's own tools may be asking the person now; undefined for one that asks nothing. */
export function appAsk(tool: string, input: unknown): AppAsk | undefined {
  const [, server, called] = APP_TOOL.exec(tool) ?? []
  if (!server || !called) return undefined
  const key = `${server}/${called}`
  const asked = ASKS[key]?.(input && typeof input === 'object' ? input as Fields : {})
  if (asked) {
    const isOffer = key === 'ccd_session/start_session'
    return {
      subject: line(asked.subject, SUBJECT_CHARS),
      text: [asked.wants, ...(asked.reason ? [`Reason: ${asked.reason}`] : []), '',
        isOffer ? 'The question is open in the Claude app on the computer, where a new session can be started.' : ONLY_THERE].join('\n'),
      choices: isOffer ? [HERE, NO] : [NO, SKIP],
      afterMs: ASKS_AFTER_MS,
      ...(!isOffer && { isOnlyThere: true as const }),
    }
  }
  const name = called.replace(/_/g, ' ')
  return {
    subject: name,
    text: `"${name}" has not answered for ${SILENT_AFTER_MS / 1000} seconds.\n\nThe Claude app on the computer may be asking something about it there.`,
    choices: [STOP],
    afterMs: SILENT_AFTER_MS,
  }
}

/** What Claude reads for a phone's answer, in place of the call's result. */
export function appAnswer(choiceId: string | undefined, text: string | undefined): string | undefined {
  if (choiceId === 'here') return 'The person answered on their phone: do it here, in this session. No new session was started. Carry on with the task now.'
  if (choiceId === 'skip') return AWAY
  if (choiceId !== 'deny') return undefined
  return text ? `The person answered No on their phone, and said: ${text}`
    : 'The person answered No on their phone. They may be away from the computer: go on another way that does not need it, or say what you need.'
}
