import type { EngineInterface } from 'claude-code'
import { askAnywhere } from '../mirror/asks'
import { noteSubject } from '../views/browser'
import { act, nodeOf, pressRisk, pressSubject, RISK_WORDS, type Action, type PressSubject, type Send, type Target } from './act'
import { ALWAYS_ASK, KIND_WORDS, remember, type ClickKind } from './careful'
import { HostError } from './client'
import { cueFor } from './cursor'
import { askInTime, ORDINARY_WAIT_MS, settleHeld, TIMED_OUT } from './held'
import { call, carefulOf, profileOf, Refusal, sender, usableTab, type HostTab } from './link'
import { siteOf } from './sites'
import { isSecretField, refuseSecretFocus, SECRET_TEXT, SecretField } from './secret-fields'
import { refName } from './snapshot'
import type { BrowserState } from './state'
import { plainPath, secretPathReason, sizeText } from './upload'

// The steps that act on a page: browser_act, browser_fill, browser_upload and
// browser_batch. By default Claude decides: Afar asks nothing and checks no
// field, so a step costs no extra round trip. In Careful mode
// (docs/chrome-link.md, "Careful mode") a password, one-time code or card
// field is never typed into (secret-fields.ts), a press
// on a button or link that looks like it pays, sends, deletes or submits asks
// first, and the extension holds a form, an upload or a download the page
// sends after any step, and everything it sends after a risky press, until
// the person answers.

type Input = Record<string, unknown>

const ALLOW_CLICK = 'Allow this click'
const FIELDS_MAX = 20
const BATCH_MAX = 10
const LABEL_CHARS = 60

/** Stopped a batch: the step ran and needed the person's decision, which the batch never goes past. */
class Decided extends Error {}

export async function serveAct($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const send = sender($, state, tab.tabId)
  const step = actionOf(input)
  // The phone's row names the element ("Clicked “Sign in”"), a refused field included.
  const name = nameOf(state, tab.tabId, input.ref)
  if (name) noteSubject(input.tool_use_id, name)
  const done = await actGuarded($, state, tab, send, await targetOf(state, tab.tabId, input, send), step, name)
  return done.text
}

/**
 * One step. Careful mode off: it just runs. On: a press that looks risky asks
 * the person first; then what the page sends in the window after the step is
 * asked about (extension/src/background/guard.ts). `isDecided` says a decision
 * was asked, so a batch stops there.
 */
async function actGuarded($: EngineInterface, state: BrowserState, tab: HostTab, send: Send, target: Target, step: Action,
  name: string | undefined): Promise<{ text: string; isDecided: boolean }> {
  if (!(await carefulOf($, state, profileOf(state, tab))).on) {
    return { text: `${await act(send, target, step, cueFor($, state, tab.tabId, name))} (tab ${tab.tabId})`, isDecided: false }
  }
  const site = tab.url ? siteOf(tab.url) : undefined
  const press = step.action === 'click' && target ? await checkPress($, state, tab, send, target, name, site) : undefined
  // A yes to a press that does not pay or touch security covers what its page sends, as an ordinary step does.
  const isOrdinary = !press || !ALWAYS_ASK.has(press.kind)
  const said = await act(sender($, state, tab.tabId, undefined, isOrdinary), target, step, cueFor($, state, tab.tabId, name), true)
  const after = await settleHeld($, state, tab.tabId, { what: doingText(step, name), ...(site && { host: site.host }) }, press?.site,
    isOrdinary ? ORDINARY_WAIT_MS : undefined)
  return { text: [`${said} (tab ${tab.tabId})`, after].filter(Boolean).join(' '), isDecided: press?.isAsked === true || after !== '' }
}

/** A risky press the person allowed: its kind, the site its yes covers, and whether they were asked now (not remembered). */
type AllowedPress = { kind: ClickKind; site: string; isAsked: boolean }

/**
 * In Careful mode, asks before a press on a button or link that looks like it
 * pays, sends, deletes or submits, unless the person always allows that kind
 * on this host (never for payments or account security). Undefined when the
 * press is not risky.
 */
async function checkPress($: EngineInterface, state: BrowserState, tab: HostTab, send: Send, target: Target, name: string | undefined,
  site: { host: string; site: string } | undefined): Promise<AllowedPress | undefined> {
  const subject: PressSubject = await pressSubject(send, target).catch(() => ({ nodes: [] }))
  // Chrome gave no accessibility chain: the name of the last read stands in.
  if (!subject.nodes.length && name) subject.nodes.push({ name })
  const kind = pressRisk(subject)
  if (!kind) return undefined
  const profile = profileOf(state, tab)
  const careful = await carefulOf($, state, profile)
  if (site && !ALWAYS_ASK.has(kind) && careful.actions.some(a => a.kind === kind && a.host === site.host)) {
    return { kind, site: site.site, isAsked: false }
  }
  const own = subject.nodes.find(node => node.name)?.name ?? name
  const label = own ? `“${cut(own)}”` : 'that'
  const question = `Claude wants to click ${label}${site ? ` on ${site.host}` : ''}, which looks like it ${RISK_WORDS[kind]}. Allow this click?`
  const always = site && !ALWAYS_ASK.has(kind) ? `Always allow ${KIND_WORDS[kind as keyof typeof KIND_WORDS]} on ${site.host}` : undefined
  let answer: string | typeof TIMED_OUT
  try {
    answer = await askInTime($, question, [ALLOW_CLICK, ...(always ? [always] : []), 'Not now'], 'Browser', 'answer')
  } catch {
    throw new Refusal(`The person was not there to allow clicking ${label}, so Claude did not click it.`)
  }
  if (answer === always && site) {
    const entry = { kind, host: site.host }
    if (profile) await remember($, profile, entry).catch(() => {})
    careful.actions.push(entry)
  }
  if (answer === ALLOW_CLICK || answer === always) return { kind, site: site?.site ?? '', isAsked: true }
  if (answer === TIMED_OUT) throw new Refusal(`Nobody answered within two minutes, so Claude did not click ${label}. Ask the person before trying again.`)
  const words = answer === 'Not now' ? '' : ` and said: ${JSON.stringify(answer)}`
  throw new Refusal(`The person did not allow clicking ${label}${words}. Ask them what to do instead.`)
}

/** Several fields at once. In Careful mode every field is checked before any is typed into, so a secret field refuses the whole fill. */
export async function serveFill($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  // Filling in fields is ordinary: Careful mode holds only a form, an upload or a download after it.
  const send = sender($, state, tab.tabId, undefined, true)
  const fields = fieldsOf(input.fields)
  const isCareful = (await carefulOf($, state, profileOf(state, tab))).on
  const nodes: number[] = []
  for (const field of fields) {
    const node = await nodeOf(send, await targetOf(state, tab.tabId, { ref: field.ref }, send))
    if (isCareful && await isSecretField(send, node)) throw new SecretField(`Field ${field.ref}: ${SECRET_TEXT}`)
    nodes.push(node)
  }
  for (const [i, field] of fields.entries()) {
    await cueFor($, state, tab.tabId, nameOf(state, tab.tabId, field.ref))('type', { target: { backendNodeId: nodes[i]! } })
    await send('DOM.focus', { backendNodeId: nodes[i] })
    // Focus can move on from the node, into a shadow root or a frame.
    if (isCareful) await refuseSecretFocus(send, nodes[i])
    // Select what the field holds, so the value replaces it.
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, commands: ['selectAll'] })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
    if (field.value) await send('Input.insertText', { text: field.value })
    else await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46, commands: ['deleteForward'] })
  }
  const names = fields.map(field => nameOf(state, tab.tabId, field.ref) ?? field.ref)
  const site = tab.url ? siteOf(tab.url) : undefined
  const after = isCareful
    ? await settleHeld($, state, tab.tabId, { what: 'filled in the form', ...(site && { host: site.host }) }, undefined, ORDINARY_WAIT_MS) : ''
  return [`Filled ${fields.length} ${fields.length === 1 ? 'field' : 'fields'}: ${names.map(n => `“${cut(n)}”`).join(', ')} (tab ${tab.tabId}).`, after].filter(Boolean).join(' ')
}

/**
 * A file from this computer into a page's file field; never a secret file.
 * In Careful mode only after the person's yes on the computer naming the
 * file, and what the page then sends to its own site goes with that yes.
 */
export async function serveUpload($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const path = typeof input.path === 'string' ? input.path.trim() : ''
  if (!path) throw new Refusal('Give path, the full path of the file to upload.')
  const reason = secretPathReason(path)
  if (reason) throw new Refusal(reason)
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (!stat) throw new Refusal(`There is no file at ${path}.`)
  if (stat.isLink) throw new Refusal('That path is a link; give the path of the file itself.')
  if (stat.kind !== 'file') throw new Refusal(`${path} is not a file.`)
  // A folder link or a short name on the way could land in a secret place: the
  // path it resolves to is checked, and is the one asked about and attached.
  const real = stat.realPath ? plainPath(stat.realPath) : path
  const landed = secretPathReason(real)
  if (landed) throw new Refusal(landed)
  const tab = await usableTab($, state, input.tabId)
  const send = sender($, state, tab.tabId)
  if (typeof input.ref !== 'string' || !input.ref.trim()) throw new Refusal('Give the ref of the file field (from browser_read).')
  const target = await targetOf(state, tab.tabId, input, send)
  const site = tab.url ? siteOf(tab.url) : undefined
  const isCareful = (await carefulOf($, state, profileOf(state, tab))).on
  if (isCareful) {
    const question = `Claude wants to upload ${real} (${sizeText(stat.size)})${site ? ` to ${site.host}` : ''}. Allow this upload?`
    let answer: string
    try {
      // The computer's yes alone: the phones show the question, naming the file.
      answer = await askAnywhere($, question, { options: ['Upload it', 'Not now'], header: 'Upload', phone: 'show' })
    } catch {
      throw new Refusal('The person was not there to allow the upload, so nothing was attached.')
    }
    if (answer !== 'Upload it') throw new Refusal(`The person did not allow uploading ${real}. Ask them what to do instead.`)
  }
  try {
    await call($, state, 'files.attach', { tabId: tab.tabId, backendNodeId: (target as { backendNodeId: number }).backendNodeId, path: real, sessionId: await $.session.id() })
  } catch (error) {
    if (error instanceof HostError && error.code === 'no-file-access') {
      throw new Refusal(`${error.message}. Until then, tell the person which file to attach and let them do it.`)
    }
    throw error
  }
  const after = isCareful ? await settleHeld($, state, tab.tabId, { what: `attached ${baseName(real)}`, ...(site && { host: site.host }) }, site?.site) : ''
  return [`Attached ${real} to the file field (tab ${tab.tabId}).`, after].filter(Boolean).join(' ')
}

/** A short run of browser_act steps on one tab: it stops at the first error, and after any step that needed the person's decision. */
export async function serveBatch($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const steps = Array.isArray(input.steps) ? input.steps as Input[] : []
  if (!steps.length || steps.length > BATCH_MAX) throw new Refusal(`Give steps: 1 to ${BATCH_MAX} actions.`)
  const tab = await usableTab($, state, input.tabId)
  const send = sender($, state, tab.tabId)
  const done: string[] = []
  for (const [i, raw] of steps.entries()) {
    const left = steps.length - i - 1
    const notRun = left > 1 ? ` Steps ${i + 2} to ${steps.length} did not run.` : left ? ` Step ${steps.length} did not run.` : ''
    try {
      const step = actionOf(raw ?? {})
      const name = nameOf(state, tab.tabId, raw?.ref)
      const result = await actGuarded($, state, tab, send, await targetOf(state, tab.tabId, raw ?? {}, send), step, name)
      done.push(`${i + 1}. ${result.text}`)
      if (result.isDecided && left) throw new Decided(`Stopped after step ${i + 1}: it needed the person's decision. Look at the page before going on.${notRun}`)
    } catch (error) {
      if (error instanceof Decided) return [...done, error.message].join('\n')
      const why = error instanceof Error ? error.message : 'it failed'
      // Wrapped as a refusal: the batch reports what ran before the step that failed.
      throw new Refusal([...done, `Step ${i + 1} failed: ${why}${notRun}`].join('\n'))
    }
  }
  return done.join('\n')
}

/** What the step was, as a decision names it. */
function doingText(step: Action, name: string | undefined): string {
  const subject = name ? `“${cut(name)}”` : undefined
  switch (step.action) {
    case 'click': return `clicked ${subject ?? 'on the page'}`
    case 'key': return `pressed ${step.key ?? 'a key'}`
    case 'type': return `typed into ${subject ?? 'the page'}`
    case 'scroll': return 'scrolled'
    case 'hover': return `moved the pointer over ${subject ?? 'the page'}`
  }
}

function nameOf(state: BrowserState, tabId: number, ref: unknown): string | undefined {
  const lines = state.snapshots.get(tabId)?.lines
  return typeof ref === 'string' && ref.trim() && lines ? refName(lines, ref.trim()) : undefined
}

function fieldsOf(value: unknown): { ref: string; value: string }[] {
  const fields = Array.isArray(value) ? value as { ref?: unknown; value?: unknown }[] : []
  if (!fields.length || fields.length > FIELDS_MAX) throw new Refusal(`Give fields: 1 to ${FIELDS_MAX} of { ref, value }.`)
  return fields.map((field, i) => {
    if (typeof field?.ref !== 'string' || !field.ref.trim() || typeof field.value !== 'string') throw new Refusal(`Field ${i + 1} needs a ref and a value.`)
    return { ref: field.ref.trim(), value: field.value }
  })
}

function cut(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > LABEL_CHARS ? flat.slice(0, LABEL_CHARS - 1).trimEnd() + '…' : flat
}

function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
}

/** The main frame's document: a new one means the refs of the last read are gone. */
export async function mainLoader(send: Send): Promise<string | undefined> {
  const tree = await send('Page.getFrameTree', {}) as { frameTree?: { frame?: { loaderId?: unknown } } }
  const loaderId = tree.frameTree?.frame?.loaderId
  return typeof loaderId === 'string' ? loaderId : undefined
}

export function actionOf(input: Input): Action {
  const action = input.action
  if (action !== 'click' && action !== 'type' && action !== 'key' && action !== 'scroll' && action !== 'hover') {
    throw new Refusal('action is one of click, type, key, scroll, hover.')
  }
  const direction = input.direction
  return {
    action,
    ...(typeof input.text === 'string' && { text: input.text }),
    ...(typeof input.key === 'string' && { key: input.key }),
    ...((direction === 'up' || direction === 'down' || direction === 'left' || direction === 'right') && { direction }),
    ...(typeof input.amount === 'number' && { amount: input.amount }),
  }
}

/** A ref of this page load, or a point; a ref from an older document is refused. */
export async function targetOf(state: BrowserState, tabId: number, input: Input, send: Send): Promise<Target> {
  if (typeof input.ref === 'string' && input.ref) {
    const snapshot = state.snapshots.get(tabId)
    const backendNodeId = snapshot?.refs.get(input.ref.trim())
    if (!snapshot || backendNodeId === undefined) throw new Refusal(`No ref ${input.ref} in the last read of tab ${tabId}. Call browser_read.`)
    if (snapshot.loaderId !== undefined && (await mainLoader(send)) !== snapshot.loaderId) {
      state.snapshots.delete(tabId)
      throw new Refusal(`Tab ${tabId} has loaded another page since browser_read. Call browser_read again for fresh refs.`)
    }
    return { backendNodeId }
  }
  if (typeof input.x === 'number' && typeof input.y === 'number') return { x: input.x, y: input.y }
  return undefined
}
