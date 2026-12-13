import type { EngineInterface } from 'claude-code'
import { privateFolder, removeFile } from '../compat/files'
import { host } from '../compat/host'
import { b64urlEncode } from '../vendor/deps.js'
import type { Send } from './act'
import { HostError } from './client'
import { dataFolder } from './folders'
import { allowSite, call, carefulOf, profileOf, Refusal, sender, usableTab, type HostTab } from './link'
import { isSecretField, refuseSecretFocus, SECRET_TEXT, SecretField } from './secret-fields'
import type { BrowserState } from './state'

// The DevTools tools (docs/chrome-link.md, "Full DevTools access"): the
// console and network log the extension keeps for a tab, page script, and any
// CDP method the extension lets through with the person's switch on. Each
// passes the same gates as the other tab tools (a tab Claude may use, its site
// allowed); the extension alone decides what full access allows. In Careful
// mode a script or command that would type or write into a password, code or
// card field is refused (secret-fields.ts); page script can still do more than
// Afar can check, as docs/chrome-link.md says.

type Input = Record<string, unknown>

/** Text a DevTools answer gives Claude at once; more goes to a file. */
export const DEVTOOLS_TEXT_MAX = 20_000
/** What a saved file starts with, quoted in the answer. */
const PREVIEW_CHARS = 2_000
/** One `$.fs.write` takes about 4 MiB; a saved answer is cut there. */
const FILE_CHARS_MAX = 4_000_000
const KEPT_MAX = 30
const KEPT_MS = 24 * 60 * 60 * 1000
const SAVED_NAME = /^(?:cdp|body)-\d+-[A-Za-z0-9_-]+\.(?:json|txt)$/
export const EVAL_TIMEOUT_MS = 10_000
const EVAL_TIMEOUT_MAX_MS = 30_000
/** Time on top of a script's own for the link to answer. */
const LINK_SLACK_MS = 5_000
/** Page objects are released by this group once a script's value has been read. */
const OBJECT_GROUP = 'afar-eval'
const CDP_METHOD = /^[A-Z][A-Za-z]*\.[a-z][A-Za-z]*$/

type ConsoleEntry = { level: string; source: string; text: string; url?: string; line?: number; column?: number; time: number }
type NetworkEntry = {
  requestId: string; method: string; url: string; type?: string; status?: number; statusText?: string; mimeType?: string
  failed?: string; fromCache?: boolean; start: number; duration?: number; transferred?: number; size?: number; done: boolean
  requestHeaders?: Record<string, string>; responseHeaders?: Record<string, string>
}
type Body = { text?: string; size?: number; isCut?: boolean; binary?: boolean; unavailable?: string }

export async function serveConsole($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const level = input.level === undefined ? undefined : oneOf(input.level, ['error', 'warning', 'info', 'debug'], 'level')
  const got = await devtoolsCall($, state, tab, 'devtools.console', { ...(level && { level }), ...limitOf(input) }) as
    { entries?: ConsoleEntry[]; total?: number }
  const entries = got.entries ?? []
  const head = `Console of tab ${tab.tabId}${tab.url ? ` (${tab.url})` : ''}`
  if (!entries.length) {
    return `${head}: no ${level && level !== 'debug' ? `${level} or more severe ` : ''}messages since this page loaded.`
  }
  const lines = [`${head}: ${countText(entries.length, got.total, 'entry', 'entries')}, oldest first.`]
  for (const entry of entries) lines.push(consoleLine(entry))
  return capped(lines.join('\n'))
}

export async function serveNetwork($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  if (input.requestId !== undefined) return requestDetail($, state, tab, text(input.requestId, 'requestId'))
  const url = input.url === undefined ? undefined : text(input.url, 'url')
  const status = input.status === undefined ? undefined : statusOf(input.status)
  const got = await devtoolsCall($, state, tab, 'devtools.network', { ...(url && { url }), ...(status && { status }), ...limitOf(input) }) as
    { requests?: NetworkEntry[]; total?: number; isFresh?: boolean }
  const requests = got.requests ?? []
  const head = `Requests of tab ${tab.tabId}${tab.url ? ` (${tab.url})` : ''}`
  const lines: string[] = []
  if (!requests.length) {
    lines.push(`${head}: none${url || status ? ' match' : ' recorded'}.`)
  } else {
    lines.push(`${head}: ${countText(requests.length, got.total, 'request', 'requests')}, oldest first.`)
    for (const request of requests) lines.push(requestLine(request))
  }
  if (got.isFresh) {
    lines.push('Afar started recording this tab just now, so earlier requests are not here. To see a page load, reload it ' +
      '(browser_navigate to the same URL) and call browser_network again.')
  } else if (requests.length) {
    lines.push("Give requestId for one request's headers and response body.")
  }
  return capped(lines.join('\n'))
}

async function requestDetail($: EngineInterface, state: BrowserState, tab: HostTab, requestId: string): Promise<string> {
  const got = await devtoolsCall($, state, tab, 'devtools.request', { requestId }) as { request?: NetworkEntry; body?: Body }
  const request = got.request
  if (!request) throw new Error('Chrome sent no request.')
  const lines = [`Request ${request.requestId} of tab ${tab.tabId}`, `${request.method} ${request.url}`, `Status: ${statusText(request)}`]
  lines.push(...headerLines('Request headers', request.requestHeaders), ...headerLines('Response headers', request.responseHeaders))
  const body = got.body ?? {}
  if (body.unavailable) {
    lines.push(`Response body: not available (${body.unavailable}). Chrome keeps bodies only while Claude stays attached to the tab; ` +
      'reload the page and ask again soon after.')
    return lines.join('\n')
  }
  if (body.binary) {
    lines.push(`Response body: binary, ${bytes(body.size ?? 0)}${request.mimeType ? ` of ${request.mimeType}` : ''}, not shown.`)
    return lines.join('\n')
  }
  const content = body.text ?? ''
  const cut = body.isCut ? ` (Chrome's link gave the first ${content.length} of ${body.size} characters)` : ''
  const said = lines.join('\n')
  if (content.length <= DEVTOOLS_TEXT_MAX) return `${said}\nResponse body, ${content.length} characters${cut}:\n${content}`
  return `${said}\n${await savedText($, 'body', 'txt', content, `Response body, ${content.length} characters${cut}`)}`
}

export async function serveEval($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const expression = typeof input.expression === 'string' && input.expression.trim() ? input.expression : ''
  if (!expression) throw new Refusal('Give the JavaScript to run as expression.')
  const timeoutMs = Math.min(Math.max(typeof input.timeoutMs === 'number' ? Math.round(input.timeoutMs) : EVAL_TIMEOUT_MS, 100), EVAL_TIMEOUT_MAX_MS)
  const send = sender($, state, tab.tabId, timeoutMs + LINK_SLACK_MS)
  if ((await carefulOf($, state, profileOf(state, tab))).on) await refuseSecretScript(send, expression)
  let answer: Record<string, unknown>
  try {
    answer = await send('Runtime.evaluate', {
      expression, replMode: true, awaitPromise: true, returnByValue: false, userGesture: true, objectGroup: OBJECT_GROUP, timeout: timeoutMs,
    })
  } catch (error) {
    if (error instanceof HostError && error.code === 'timeout') {
      throw new Refusal(`The script did not finish within ${timeoutMs} ms. Give a larger timeoutMs (at most ${EVAL_TIMEOUT_MAX_MS}) or a quicker script.`)
    }
    throw error
  }
  try {
    const thrown = answer.exceptionDetails as { text?: string; lineNumber?: number; columnNumber?: number; exception?: { description?: string } } | undefined
    if (thrown) {
      const where = typeof thrown.lineNumber === 'number' ? ` (line ${thrown.lineNumber + 1}, column ${(thrown.columnNumber ?? 0) + 1})` : ''
      return `The script threw${where}:\n${capped(thrown.exception?.description ?? thrown.text ?? 'an error')}`
    }
    return `Result of the script in tab ${tab.tabId}:\n${await valueText(send, answer.result as RemoteObject | undefined)}`
  } finally {
    await send('Runtime.releaseObjectGroup', { objectGroup: OBJECT_GROUP }).catch(() => {})
  }
}

type RemoteObject = { type?: string; subtype?: string; value?: unknown; unserializableValue?: string; description?: string; objectId?: string }

/**
 * Turns a page value into JSON inside the page: nodes described, cycles,
 * depth and length cut, getters that throw marked. Runs as the value's own
 * method (Runtime.callFunctionOn), so nothing outside the page is touched.
 */
const SERIALIZE = `function (maxChars) {
  const seen = new WeakSet();
  const flat = (text, max) => String(text).replace(/\\s+/g, " ").trim().slice(0, max);
  const node = (n) => {
    if (n.nodeType === 1) {
      let tag = "<" + n.tagName.toLowerCase() + (n.id ? "#" + n.id : "");
      if (typeof n.className === "string" && n.className.trim()) tag += "." + n.className.trim().split(/\\s+/).join(".");
      const inner = flat(n.innerText || n.textContent || "", 80);
      return tag + ">" + (inner ? " " + JSON.stringify(inner) : "");
    }
    if (n.nodeType === 3) return "#text " + JSON.stringify(flat(n.textContent || "", 80));
    if (n.nodeType === 9) return "#document " + (n.URL || "");
    return n.nodeName;
  };
  const walk = (v, depth) => {
    if (v === undefined) return "(undefined)";
    if (v === null || typeof v === "boolean" || typeof v === "string") return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
    if (typeof v === "bigint") return v + "n";
    if (typeof v === "symbol") return v.toString();
    if (typeof v === "function") return "[function " + (v.name || "anonymous") + "]";
    if (typeof Node !== "undefined" && v instanceof Node) return node(v);
    if (seen.has(v)) return "[circular]";
    if (depth >= 6) return Array.isArray(v) ? "[array]" : "[object]";
    seen.add(v);
    if (v instanceof Error) return { name: v.name, message: v.message, stack: String(v.stack || "").split("\\n").slice(0, 6).join("\\n") };
    if (v instanceof Date) return isNaN(v.getTime()) ? "Invalid Date" : v.toISOString();
    if (v instanceof RegExp) return String(v);
    if (v instanceof Map) return walk(Object.fromEntries([...v.entries()].slice(0, 100).map(([k, x]) => [String(k), x])), depth);
    if (v instanceof Set) v = [...v];
    if (Array.isArray(v) || ArrayBuffer.isView(v) || (typeof v.length === "number" && typeof v.item === "function")) {
      const items = Array.from(v).slice(0, 100).map((x) => walk(x, depth + 1));
      if (v.length > 100) items.push("(" + (v.length - 100) + " more)");
      return items;
    }
    const out = {};
    let count = 0;
    for (const key in v) {
      if (count++ >= 100) { out["(more keys)"] = true; break; }
      try { out[key] = walk(v[key], depth + 1); } catch (e) { out[key] = "[unreadable]"; }
    }
    return out;
  };
  let json;
  try { json = JSON.stringify(walk(this, 0)); } catch (e) { json = JSON.stringify("[could not serialize: " + e + "]"); }
  return { json: json.slice(0, maxChars), length: json.length };
}`

/** A script's value as JSON text, cut at DEVTOOLS_TEXT_MAX. */
async function valueText(send: Send, result: RemoteObject | undefined): Promise<string> {
  if (!result || result.type === 'undefined') return 'undefined'
  if (result.unserializableValue !== undefined) return result.unserializableValue
  if (!result.objectId) return JSON.stringify(result.value ?? null)
  const got = await send('Runtime.callFunctionOn', {
    objectId: result.objectId, functionDeclaration: SERIALIZE, arguments: [{ value: DEVTOOLS_TEXT_MAX }], returnByValue: true, silent: true,
  })
  const value = (got.result as RemoteObject | undefined)?.value as { json?: unknown; length?: unknown } | undefined
  if (typeof value?.json !== 'string') return result.description ?? result.type ?? 'object'
  const length = typeof value.length === 'number' ? value.length : value.json.length
  return length > value.json.length ? `${value.json}\n(Cut at ${value.json.length} of ${length} characters.)` : value.json
}

export async function serveCdp($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const method = typeof input.method === 'string' ? input.method.trim() : ''
  if (!CDP_METHOD.test(method)) throw new Refusal('Give method as Domain.method, such as Performance.getMetrics.')
  const params = input.params ?? {}
  if (typeof params !== 'object' || params === null || Array.isArray(params)) throw new Refusal('params must be an object.')
  const p = params as Record<string, unknown>
  const send = sender($, state, tab.tabId)
  if (method === 'Page.navigate') {
    // A new page is a new site question, as browser_navigate asks it.
    if (typeof p.url === 'string') await allowSite($, state, p.url, undefined, profileOf(state, tab))
    state.snapshots.delete(tab.tabId)
  }
  if ((await carefulOf($, state, profileOf(state, tab))).on) await refuseSecretCdp(send, method, p)
  const result = await send(method, p)
  const json = JSON.stringify(result ?? {})
  const head = `Result of ${method} on tab ${tab.tabId}`
  if (json.length <= DEVTOOLS_TEXT_MAX) return `${head}:\n${json}`
  return savedText($, 'cdp', 'json', json, head)
}

/** Text a CDP command types into the focused field. */
function isTyping(method: string, p: Record<string, unknown>): boolean {
  if (method === 'Input.insertText' || method === 'Input.imeSetComposition') return true
  return method === 'Input.dispatchKeyEvent' && typeof p.text === 'string' && p.text !== ''
}

/** Script that writes a field's value: an assignment, the value attribute or property, or the editing commands. */
const WRITES_VALUE = /\.value\s*=(?!=)|['"`]value['"`]|insertText|execCommand|setRangeText/
/** Script that names a password, code or card field. */
const SECRET_WORDS = /password|passwd|one-?time|\botp\b|totp|2fa|\bmfa\b|verification|security.?code|cc-|card|cvc|cvv|\bcsc\b/i
/** Fields a page marks as secret, as a selector (the page's own document; shadow roots are found by focus). */
const SECRET_SELECTOR = 'input[type=password i], [autocomplete~="one-time-code" i], [autocomplete^="cc-" i], ' +
  '[autocomplete~="current-password" i], [autocomplete~="new-password" i]'
/** Methods whose params carry script. */
const SCRIPT_PARAMS = ['expression', 'functionDeclaration', 'source', 'scriptSource']
/** DOM methods that change an element's attributes, its value among them. */
const ATTRIBUTE_METHODS = new Set(['DOM.setAttributeValue', 'DOM.setAttributesAsText', 'DOM.removeAttribute'])

/**
 * In Careful mode, a command that would type into a secret field, change one's
 * attributes, run script that writes a value there, or turn off the focus
 * emulation the focus check relies on.
 */
async function refuseSecretCdp(send: Send, method: string, p: Record<string, unknown>): Promise<void> {
  if (isTyping(method, p)) return refuseSecretFocus(send)
  if (method === 'Emulation.setFocusEmulationEnabled' && p.enabled === false) {
    throw new Refusal('Careful mode is on in this Chrome profile, so Afar keeps focus emulation on: it tells which field keys land in.')
  }
  if (ATTRIBUTE_METHODS.has(method) && typeof p.nodeId === 'number') {
    const { node } = await send('DOM.describeNode', { nodeId: p.nodeId }) as { node?: { backendNodeId?: unknown } }
    if (typeof node?.backendNodeId === 'number' && await isSecretField(send, node.backendNodeId)) throw new SecretField(SECRET_TEXT)
    return
  }
  const script = SCRIPT_PARAMS.map(key => p[key]).filter(value => typeof value === 'string').join('\n')
  if (script) await refuseSecretScript(send, script)
}

/**
 * Script that writes a value is refused in Careful mode when it names a
 * secret field, when one has focus, or when the page has one: a script that
 * writes values elsewhere goes through browser_act or browser_fill instead.
 */
async function refuseSecretScript(send: Send, script: string): Promise<void> {
  if (!WRITES_VALUE.test(script)) return
  if (SECRET_WORDS.test(script)) throw new SecretField(SECRET_TEXT)
  await refuseSecretFocus(send)
  const { root } = await send('DOM.getDocument', { depth: 0 }) as { root?: { nodeId?: number } }
  if (typeof root?.nodeId !== 'number') return
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: SECRET_SELECTOR }) as { nodeId?: number }
  if (nodeId) throw new SecretField(SECRET_TEXT)
}

/** One of the extension's DevTools methods on a usable tab; an extension without them says so (link.ts, call). */
async function devtoolsCall($: EngineInterface, state: BrowserState, tab: HostTab, method: string, params: Record<string, unknown>): Promise<unknown> {
  state.attached.add(tab.tabId)
  try {
    return await call($, state, method, { tabId: tab.tabId, sessionId: await $.session.id(), ...params })
  } catch (error) {
    if (error instanceof HostError && error.code === 'not-allowed' && /using this tab/.test(error.message)) {
      state.paused.add(tab.tabId)
      throw new Refusal(`The person is using tab ${tab.tabId} themselves. Wait until they hand it back with "Let Claude use this tab".`)
    }
    throw error
  }
}

/**
 * Saves a long answer under the plugin's data folder and says where, with its
 * start; the newest few are kept for a day, like screenshots. Where nothing
 * can be saved, the answer is cut instead.
 */
async function savedText($: EngineInterface, kind: 'cdp' | 'body', extension: 'json' | 'txt', content: string, head: string): Promise<string> {
  const path = await saveFile($, kind, extension, content.slice(0, FILE_CHARS_MAX))
  if (!path) return capped(`${head}:\n${content}`)
  const cut = content.length > FILE_CHARS_MAX ? ` (cut at ${FILE_CHARS_MAX} characters)` : ''
  return `${head} is ${content.length} characters, saved to ${path}${cut}. Open it with the Read tool, or search it with Grep. It starts:\n` +
    content.slice(0, PREVIEW_CHARS)
}

async function saveFile($: EngineInterface, kind: string, extension: string, content: string): Promise<string | undefined> {
  const data = await dataFolder($)
  if (!data) return undefined
  const { separator } = await host($)
  const folder = data + separator + 'devtools'
  if (!(await privateFolder($, folder))) return undefined
  const path = `${folder}${separator}${kind}-${Date.now()}-${b64urlEncode(crypto.getRandomValues(new Uint8Array(6)))}.${extension}`
  try {
    await $.fs.write(path, content)
  } catch {
    return undefined
  }
  const now = Date.now()
  const saved = (await $.fs.list(folder).catch(() => []))
    .filter(entry => entry.kind === 'file' && SAVED_NAME.test(entry.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const [i, entry] of saved.entries()) {
    if (i >= KEPT_MAX || (entry.mtimeMs && now - entry.mtimeMs > KEPT_MS)) await removeFile($, folder + separator + entry.name)
  }
  return path
}

function consoleLine(entry: ConsoleEntry): string {
  const place = entry.url ? ` (${entry.url}${entry.line ? `:${entry.line}${entry.column ? `:${entry.column}` : ''}` : ''})` : ''
  const [first = '', ...rest] = entry.text.split('\n')
  return [`${clock(entry.time)} ${entry.level} [${entry.source}] ${first}${place}`, ...rest.map(line => `    ${line.trim()}`)].join('\n')
}

function requestLine(request: NetworkEntry): string {
  const outcome = request.failed ? `failed (${request.failed})` : request.status !== undefined ? String(request.status) : 'pending'
  const facts = [
    request.duration !== undefined && `${request.duration} ms`,
    request.transferred !== undefined && `${bytes(request.transferred)} transferred`,
    request.size !== undefined && `${bytes(request.size)} body`,
    request.fromCache && 'from cache',
  ].filter(Boolean)
  return `- [${request.requestId}] ${request.method} ${outcome}${request.type ? ` ${request.type}` : ''} ${request.url}` +
    (facts.length ? ` · ${facts.join(', ')}` : '')
}

function statusText(request: NetworkEntry): string {
  const outcome = request.failed ? `failed (${request.failed})`
    : request.status !== undefined ? `${request.status}${request.statusText ? ` ${request.statusText}` : ''}` : 'pending'
  const facts = [
    request.type, request.mimeType, request.duration !== undefined && `${request.duration} ms`,
    request.transferred !== undefined && `${bytes(request.transferred)} transferred`, request.size !== undefined && `${bytes(request.size)} body`,
    request.fromCache && 'from cache', `started ${new Date(request.start).toISOString()}`,
  ].filter(Boolean)
  return [outcome, ...facts].join(' · ')
}

function headerLines(title: string, headers: Record<string, string> | undefined): string[] {
  const entries = Object.entries(headers ?? {})
  if (!entries.length) return [`${title}: none recorded.`]
  return [`${title}:`, ...entries.map(([name, value]) => `  ${name}: ${value}`)]
}

/** The time of day on this computer, to the millisecond. */
function clock(time: number): string {
  const at = new Date(time)
  return `${at.toTimeString().slice(0, 8)}.${String(at.getMilliseconds()).padStart(3, '0')}`
}

function bytes(count: number): string {
  if (count < 1024) return `${count} B`
  if (count < 1024 * 1024) return `${(count / 1024).toFixed(1)} KB`
  return `${(count / 1024 / 1024).toFixed(1)} MB`
}

function countText(shown: number, total: number | undefined, one: string, many: string): string {
  const all = total ?? shown
  return shown < all ? `the last ${shown} of ${all} ${many}` : `${all} ${all === 1 ? one : many}`
}

function capped(said: string): string {
  return said.length > DEVTOOLS_TEXT_MAX ? `${said.slice(0, DEVTOOLS_TEXT_MAX)}\n(Cut at ${DEVTOOLS_TEXT_MAX} of ${said.length} characters.)` : said
}

function limitOf(input: Input): { limit?: number } {
  const limit = input.limit
  return typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 ? { limit: Math.min(limit, 500) } : {}
}

function statusOf(value: unknown): string {
  const said = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!/^(?:[1-5]\d\d|[1-5]xx|failed|errors)$/.test(said)) throw new Refusal('status is like 404, 4xx, 5xx, failed or errors.')
  return said
}

function oneOf(value: unknown, allowed: string[], field: string): string {
  if (typeof value !== 'string' || !allowed.includes(value)) throw new Refusal(`${field} is one of ${allowed.join(', ')}.`)
  return value
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Refusal(`Give ${field}.`)
  return value.trim()
}
