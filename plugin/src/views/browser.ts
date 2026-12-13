import { BROWSER_TOOLS, TOOL_PREFIX, type ToolName } from '../browser/tools'

// The browser tools' rows on the phone, worded the way Claude Code words its
// own tools: "Opened example.com", "Clicked “Sign in”", "Took a screenshot".
// A row says what was done, never what the page answered.

type Status = 'running' | 'done' | 'failed'

const NAMES = new Set<string>(BROWSER_TOOLS.map(tool => tool.name))

/**
 * Typed text a finished row shows. The row is also the session's one line on
 * the phone's home list, so a search or a short field reads whole while a
 * long body or a pasted key is cut. A running or refused step shows none: the
 * text appears only once the field passed the password, code and card check.
 */
const TYPED_ROW_CHARS = 40
const PAGE_CHARS = 80
const LABEL_CHARS = 60

/**
 * What a step acted on that its input does not name: the element behind a
 * ref, the profile the person picked. Noted by the browser while it serves the
 * call, read by the row when the call ends; kept while this process runs.
 */
const subjects = new Map<string, string>()
const SUBJECTS_MAX = 200

export function noteSubject(stepId: unknown, subject: string | undefined): void {
  if (typeof stepId !== 'string' || !stepId || !subject?.trim()) return
  subjects.delete(stepId)
  subjects.set(stepId, subject)
  if (subjects.size > SUBJECTS_MAX) subjects.delete(subjects.keys().next().value!)
}

/**
 * Typing steps whose field passed the password, code and card check before
 * Claude Code asked to allow them (browser/serve.ts), by what they type
 * where: the phone's question shows the text only for these. The permission
 * request carries the call's input but not its id, so the input is the key.
 */
const checkedTyping = new Set<string>()

function typingKey(input: Record<string, unknown>): string {
  return JSON.stringify([input.tabId, input.ref, input.x, input.y, input.text])
}

export function noteTypingChecked(input: Record<string, unknown>): void {
  const key = typingKey(input)
  checkedTyping.delete(key)
  checkedTyping.add(key)
  if (checkedTyping.size > SUBJECTS_MAX) checkedTyping.delete(checkedTyping.values().next().value!)
}

export function isTypingChecked(input: Record<string, unknown>): boolean {
  return checkedTyping.has(typingKey(input))
}

/** The browser tool a tool name stands for, or undefined for any other tool. */
export function browserTool(tool: string): ToolName | undefined {
  const name = tool.startsWith(TOOL_PREFIX) ? tool.slice(TOOL_PREFIX.length) : ''
  return NAMES.has(name) ? name as ToolName : undefined
}

/** One line, spaces folded, cut with an ellipsis. */
function clip(value: string, max: number): string {
  const flat = value.split(/[\r\n]/, 1)[0]!.replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat
}

const quoted = (value: string, max = LABEL_CHARS) => `“${clip(value, max)}”`

/** `https://www.example.com/pricing/?plan=pro#faq` reads `www.example.com/pricing`: a query may carry tokens. */
export function pageOf(address: unknown): string {
  if (typeof address !== 'string' || !address.trim()) return ''
  try {
    const url = new URL(address.trim())
    return clip(url.host + url.pathname.replace(/\/+$/, ''), PAGE_CHARS)
  } catch {
    return clip(address, PAGE_CHARS)
  }
}

/**
 * A browser step's row text. `typedChars` is how much typed text shows: by
 * default TYPED_ROW_CHARS once done and none before; a decision asking to type
 * passes its own, since the person is asked to allow exactly that text.
 */
export function browserText(name: ToolName, status: Status, input: Record<string, unknown>, stepId: string,
  typedChars = status === 'done' ? TYPED_ROW_CHARS : 0): string {
  const isDone = status === 'done'
  const said = (running: string, done: string) => (isDone ? done : running)
  const subject = subjects.get(stepId)
  switch (name) {
    case 'browser_choose_profile':
      return isDone && subject ? `Chose Chrome profile ${quoted(subject)}` : said('Choose a Chrome profile', 'Chose a Chrome profile')
    case 'browser_tabs':
      return said('List the tabs', 'Listed the tabs')
    case 'browser_open': {
      const page = pageOf(input.url)
      return said('Open ', 'Opened ') + (page || 'a page')
    }
    case 'browser_navigate': {
      const page = pageOf(input.url)
      return said('Go to ', 'Went to ') + (page || 'another page')
    }
    case 'browser_read':
      return 'Read the page'
    case 'browser_find': {
      const query = typeof input.query === 'string' && input.query.trim() ? ' for ' + quoted(input.query) : ''
      return said('Search the page', 'Searched the page') + query
    }
    case 'browser_act':
      return actText(input, isDone, subject, typedChars)
    case 'browser_fill': {
      const count = Array.isArray(input.fields) ? input.fields.length : 0
      return said('Fill in ', 'Filled in ') + (count === 1 ? 'a field' : count ? `${count} fields` : 'a form')
    }
    case 'browser_upload': {
      // The file's name alone: its folders may say more than the row should.
      const file = typeof input.path === 'string' ? input.path.split(/[\\/]/).filter(Boolean).at(-1) : undefined
      return said('Upload ', 'Uploaded ') + (file ? quoted(file) : 'a file')
    }
    case 'browser_batch': {
      const count = Array.isArray(input.steps) ? input.steps.length : 0
      return said('Run ', 'Ran ') + (count === 1 ? 'a step' : `${count || 'several'} steps`) + ' on the page'
    }
    case 'browser_text':
      return "Read the page's text"
    case 'browser_screenshot':
      return said('Take a screenshot', 'Took a screenshot')
    case 'browser_keep_tab':
      return said('Keep the tab open', 'Kept the tab open')
    case 'browser_close_tab':
      return said('Close a tab', 'Closed a tab')
    case 'browser_focus_tab':
      return said('Bring a tab to the front', 'Brought a tab to the front')
    case 'browser_status':
      return said('Check the Chrome connection', 'Checked the Chrome connection')
    case 'browser_console':
      return "Read the page's console"
    case 'browser_network':
      return typeof input.requestId === 'string' && input.requestId.trim()
        ? said('Look at a network request', 'Looked at a network request')
        : said('Look at network requests', 'Looked at network requests')
    case 'browser_eval':
      return said('Run a script on the page', 'Ran a script on the page')
    case 'browser_cdp': {
      const method = typeof input.method === 'string' && input.method.trim() ? clip(input.method, LABEL_CHARS) : 'a DevTools command'
      return said('Send ', 'Sent ') + method
    }
  }
}

/** Code a decision shows whole, as a command is shown: the person allows exactly this script or DevTools command. */
const CODE_CHARS = 4_000

/** A script or DevTools command to allow, as the phone's decision shows it; undefined for other browser steps. */
export function browserCode(name: ToolName, input: Record<string, unknown>): string | undefined {
  if (name === 'browser_eval' && typeof input.expression === 'string') return cutCode(input.expression)
  if (name === 'browser_cdp' && typeof input.method === 'string') {
    const params = input.params && typeof input.params === 'object' ? ' ' + JSON.stringify(input.params) : ''
    return cutCode(input.method.trim() + params)
  }
  return undefined
}

function cutCode(code: string): string {
  return code.length > CODE_CHARS ? code.slice(0, CODE_CHARS - 1) + '…' : code
}

function actText(input: Record<string, unknown>, isDone: boolean, subject: string | undefined, typedChars: number): string {
  const said = (running: string, done: string) => (isDone ? done : running)
  const target = subject ? quoted(subject) : undefined
  switch (input.action) {
    case 'click':
      return said('Click ', 'Clicked ') + (target ?? 'on the page')
    case 'hover':
      return said('Hover over ', 'Hovered over ') + (target ?? 'the page')
    case 'type': {
      const text = typeof input.text === 'string' && typedChars > 0 && input.text.trim() ? input.text : ''
      const verb = said('Type', 'Typed')
      if (text) return `${verb} ${quoted(text, typedChars)}` + (target ? ` into ${target}` : '')
      return verb + (target ? ` into ${target}` : ' on the page')
    }
    case 'key': {
      const key = typeof input.key === 'string' && input.key.trim() ? clip(input.key, 24) : 'a key'
      return said('Press ', 'Pressed ') + key
    }
    case 'scroll': {
      const direction = ['up', 'down', 'left', 'right'].includes(String(input.direction)) ? String(input.direction) : 'down'
      return said('Scroll ', 'Scrolled ') + direction + (target ? ` in ${target}` : '')
    }
  }
  return said('Act on the page', 'Acted on the page')
}
