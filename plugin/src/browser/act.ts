// Acting on a page through CDP, by a snapshot ref or a viewport point:
// scroll the node into view, find its box's centre, then send the mouse or
// keyboard events a person's input would make. In Careful mode a field that
// takes a password, a one-time code or a card number is never typed into
// (secret-fields.ts); by default Claude decides and nothing is checked.
import type { ClickKind } from './careful'
import { isSecretField, refuseSecretFocus, SECRET_TEXT, SecretField } from './secret-fields'

/** One CDP command on the tab being acted on. */
export type Send = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>

export type Point = { x: number; y: number }

export type Action = {
  action: 'click' | 'type' | 'key' | 'scroll' | 'hover'
  text?: string
  key?: string
  direction?: 'up' | 'down' | 'left' | 'right'
  amount?: number
}

/** Where to act: a node (its backend DOM id) or a point in CSS pixels of the viewport. */
export type Target = { backendNodeId: number } | Point | undefined

/** Shows Claude's cursor on its way to a step's target before the input is sent (cursor.ts); never throws. */
export type Cue = (kind: Action['action'], at: { point?: Point; target?: Target; label?: string }) => Promise<void>

/** Pixels one scroll step moves, as a mouse wheel notch does. */
const STEP_PX = 100

/** Does the action; the line Claude reads back. `isCareful`: the profile's Careful mode is on, so secret fields are refused. */
export async function act(send: Send, target: Target, step: Action, cue?: Cue, isCareful = false): Promise<string> {
  switch (step.action) {
    case 'click': {
      const point = await pointOf(send, target, true)
      await cue?.('click', { point, target })
      await mouse(send, 'mouseMoved', point)
      await mouse(send, 'mousePressed', point, { button: 'left', clickCount: 1 })
      await mouse(send, 'mouseReleased', point, { button: 'left', clickCount: 1 })
      return `Clicked at ${round(point)}.`
    }
    case 'hover': {
      const point = await pointOf(send, target, true)
      await cue?.('hover', { point, target })
      await mouse(send, 'mouseMoved', point)
      return `Moved the pointer to ${round(point)}.`
    }
    case 'scroll': {
      const point = target ? await pointOf(send, target, false) : await viewportCentre(send)
      const distance = Math.max(1, Math.min(step.amount ?? 3, 20)) * STEP_PX
      const direction = step.direction ?? 'down'
      await cue?.('scroll', { point, target })
      const deltaX = direction === 'left' ? -distance : direction === 'right' ? distance : 0
      const deltaY = direction === 'up' ? -distance : direction === 'down' ? distance : 0
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: point.x, y: point.y, deltaX, deltaY })
      return `Scrolled ${direction} ${distance} px.`
    }
    case 'type': {
      if (!step.text) throw new Error('Give the text to type.')
      const node = await nodeOf(send, target)
      if (isCareful && await isSecretField(send, node)) throw new SecretField(SECRET_TEXT)
      await cue?.('type', { target: { backendNodeId: node } })
      await send('DOM.focus', { backendNodeId: node })
      // Focus can move on from the node: into a shadow root (delegatesFocus) or a frame.
      if (isCareful) await refuseSecretFocus(send, node)
      await send('Input.insertText', { text: step.text })
      return `Typed ${step.text.length} characters.`
    }
    case 'key': {
      if (!step.key) throw new Error('Give the key to press, such as Enter or ctrl+a.')
      await cue?.('key', { label: step.key })
      await pressKey(send, step.key, isCareful)
      return `Pressed ${step.key}.`
    }
  }
}

/** The centre of a node's box once it is scrolled into view, or the point given. */
async function pointOf(send: Send, target: Target, isRequired: boolean): Promise<Point> {
  if (target && 'x' in target) return target
  if (!target) {
    if (isRequired) throw new Error('Give a ref from browser_read, or x and y.')
    return viewportCentre(send)
  }
  await send('DOM.scrollIntoViewIfNeeded', { backendNodeId: target.backendNodeId })
  const box = await send('DOM.getBoxModel', { backendNodeId: target.backendNodeId })
  const quad = (box.model as { content?: number[] } | undefined)?.content
  if (!quad || quad.length < 8) throw new Error('That element has no box on the page (it may be hidden).')
  return { x: (quad[0]! + quad[2]! + quad[4]! + quad[6]!) / 4, y: (quad[1]! + quad[3]! + quad[5]! + quad[7]!) / 4 }
}

/** The node to type into: the ref's, or whatever is drawn at the point. */
export async function nodeOf(send: Send, target: Target): Promise<number> {
  if (!target) throw new Error('Give the ref of the field to type into (from browser_read), or x and y.')
  if ('backendNodeId' in target) return target.backendNodeId
  const found = await send('DOM.getNodeForLocation', { x: Math.round(target.x), y: Math.round(target.y) })
  if (typeof found.backendNodeId !== 'number') throw new Error('Nothing is drawn at that point.')
  return found.backendNodeId
}

async function viewportCentre(send: Send): Promise<Point> {
  const metrics = await send('Page.getLayoutMetrics')
  const viewport = metrics.cssLayoutViewport as { clientWidth?: number; clientHeight?: number } | undefined
  return { x: (viewport?.clientWidth ?? 800) / 2, y: (viewport?.clientHeight ?? 600) / 2 }
}

function mouse(send: Send, type: string, point: Point, extra: Record<string, unknown> = {}) {
  return send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, ...extra })
}

function round(point: Point): string {
  return `${Math.round(point.x)},${Math.round(point.y)}`
}

/** Keys by name: `key`, `code` and the Windows key code CDP needs for each. */
const KEYS: Record<string, [key: string, code: string, keyCode: number, text?: string]> = {
  enter: ['Enter', 'Enter', 13, '\r'], tab: ['Tab', 'Tab', 9], escape: ['Escape', 'Escape', 27], esc: ['Escape', 'Escape', 27],
  backspace: ['Backspace', 'Backspace', 8], delete: ['Delete', 'Delete', 46], space: [' ', 'Space', 32, ' '],
  arrowup: ['ArrowUp', 'ArrowUp', 38], arrowdown: ['ArrowDown', 'ArrowDown', 40],
  arrowleft: ['ArrowLeft', 'ArrowLeft', 37], arrowright: ['ArrowRight', 'ArrowRight', 39],
  up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39],
  home: ['Home', 'Home', 36], end: ['End', 'End', 35], pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34],
}
/** CDP's modifier bits. */
const MODIFIERS: Record<string, number> = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, command: 4, shift: 8 }

/** `Enter`, `a`, `ctrl+a`, `shift+Tab`: one key with any modifiers, down then up. In Careful mode a key that types checks the field first. */
async function pressKey(send: Send, combo: string, isCareful: boolean): Promise<void> {
  const parts = combo.split('+').map(part => part.trim()).filter(Boolean)
  const last = parts.pop()
  if (!last) throw new Error('Give the key to press, such as Enter or ctrl+a.')
  let modifiers = 0
  for (const part of parts) {
    const bit = MODIFIERS[part.toLowerCase()]
    if (bit === undefined) throw new Error(`Unknown modifier "${part}": use ctrl, alt, shift or meta.`)
    modifiers |= bit
  }
  const named = KEYS[last.toLowerCase()]
  if (!named && [...last].length !== 1) throw new Error(`Unknown key "${last}".`)
  const [key, code, keyCode, text] = named ?? [last, keyCodeName(last), last.toUpperCase().charCodeAt(0), last]
  // Text only without ctrl, alt or meta: with them the key is a shortcut, not typing.
  const typed = text !== undefined && (modifiers & 7) === 0 ? { text } : {}
  // Enter submits rather than types; any other key with text types, one character at a time.
  if (isCareful && typed.text && key !== 'Enter') await refuseSecretFocus(send)
  await send('Input.dispatchKeyEvent', { type: typed.text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, modifiers, ...typed })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, modifiers })
}

function keyCodeName(char: string): string {
  if (/^[a-z]$/i.test(char)) return 'Key' + char.toUpperCase()
  if (/^\d$/.test(char)) return 'Digit' + char
  return ''
}

/** What a risky press does: buys or pays, changes account security, deletes, sends or posts, shares, or submits a form. */
export type PressRisk = ClickKind

/** What each kind looks like, as a question says it: "which looks like it sends or posts something". */
export const RISK_WORDS: Record<ClickKind, string> = {
  pay: 'buys or pays',
  security: "changes the account's security",
  delete: 'deletes something',
  send: 'sends or posts something',
  share: 'shares something or changes who can see it',
  submit: 'submits a form',
}

/** Labels by what they do, in English and Vietnamese, first match wins; whole words only. */
const RISKY_LABELS: [ClickKind, RegExp][] = [
  ['security', /(?<![\p{L}\p{N}])(?:password|passkey|security key|two-factor|two-step|2fa|2-step|recovery|deactivate|close account|delete account|delete my account|mật khẩu|xác minh hai bước|khôi phục|xóa tài khoản|xoá tài khoản)(?![\p{L}\p{N}])/iu],
  ['pay', /(?<![\p{L}\p{N}])(?:buy|pay|purchase|checkout|check out|place order|order now|subscribe|donate|book now|transfer|withdraw|mua|thanh toán|đặt hàng|đặt mua|chuyển khoản|chuyển tiền)(?![\p{L}\p{N}])/iu],
  ['delete', /(?<![\p{L}\p{N}])(?:delete|remove|erase|destroy|discard|xóa|xoá|gỡ bỏ)(?![\p{L}\p{N}])/iu],
  ['send', /(?<![\p{L}\p{N}])(?:post|publish|send|tweet|reply|comment|upload|gửi|đăng|trả lời)(?![\p{L}\p{N}])/iu],
  ['share', /(?<![\p{L}\p{N}])(?:share|make public|invite|grant access|chia sẻ|mời)(?![\p{L}\p{N}])/iu],
  ['submit', /(?<![\p{L}\p{N}])(?:submit|confirm|approve|merge|unsubscribe|xác nhận|hủy đăng ký|huỷ đăng ký)(?![\p{L}\p{N}])/iu],
]

/** Roles a press can act through; a field (textbox, combobox and the like) never counts, whatever its label says. */
const PRESSABLE_ROLES = new Set(['button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio'])
const FIELD_ROLES = new Set(['textbox', 'combobox', 'searchbox', 'spinbutton', 'slider', 'listbox', 'option', 'checkbox', 'radio', 'switch', 'textarea'])

/** One node of the press's accessibility chain: its role and its own name. */
export type PressNode = { role?: string; name?: string }

/** What a press will hit: the element and its ancestors (nearest first, three levels up), and the element's tag and type. */
export type PressSubject = { nodes: PressNode[]; nodeName?: string; type?: string; isEditable?: boolean }

/**
 * The risk of pressing it, or undefined. Only a button, a link or a menu item
 * (by role, or a `button`, `a` or `input type=submit|button|image` element)
 * counts, by its own accessible name: a field is never risky, even when a
 * label beside it reads "Send". With no telling label, a submit button or
 * field submits a form.
 */
export function pressRisk(subject: PressSubject): PressRisk | undefined {
  const self = subject.nodes[0]
  if (subject.isEditable || FIELD_ROLES.has(self?.role ?? '')) return undefined
  const tag = subject.nodeName?.toUpperCase()
  const type = subject.type?.toLowerCase()
  const isSubmit = (tag === 'INPUT' && (type === 'submit' || type === 'image')) || (tag === 'BUTTON' && type === 'submit')
  const isPressableTag = tag === 'BUTTON' || tag === 'A' || (tag === 'INPUT' && (isSubmit || type === 'button'))
  // The element itself when it is pressable, else the nearest pressable ancestor (a label inside a button names the button).
  const pressable = isPressableTag ? self : subject.nodes.find(node => PRESSABLE_ROLES.has(node.role ?? ''))
  if (!pressable) return undefined
  const name = pressable.name ?? ''
  const found = RISKY_LABELS.find(([, label]) => label.test(name))
  if (found) return found[0]
  return isSubmit ? 'submit' : undefined
}

/** The press's subject, from the page: the node and its ancestors in the accessibility tree, and its tag. */
export async function pressSubject(send: Send, target: Target): Promise<PressSubject> {
  const node = await nodeOf(send, target)
  const tree = await send('Accessibility.getPartialAXTree', { backendNodeId: node, fetchRelatives: true })
    .catch(() => ({})) as { nodes?: AXChainNode[] }
  const nodes = ancestry(tree.nodes ?? [], node).map(n => ({
    ...(typeof n.role?.value === 'string' && { role: n.role.value.toLowerCase() }),
    ...(typeof n.name?.value === 'string' && n.name.value.trim() && { name: n.name.value }),
  }))
  const { node: described } = await send('DOM.describeNode', { backendNodeId: node }).catch(() => ({})) as { node?: { nodeName?: string; attributes?: string[] } }
  const flat = described?.attributes ?? []
  const attribute = (wanted: string) => {
    const at = flat.findIndex((name, i) => i % 2 === 0 && name.toLowerCase() === wanted)
    return at >= 0 ? flat[at + 1] : undefined
  }
  const type = attribute('type')
  const editable = attribute('contenteditable')
  const isEditable = editable !== undefined && editable.toLowerCase() !== 'false'
  return { nodes, ...(described?.nodeName && { nodeName: described.nodeName }), ...(type !== undefined && { type }), ...(isEditable && { isEditable }) }
}

type AXChainNode = { backendDOMNodeId?: number; parentId?: string; nodeId?: string; name?: { value?: unknown }; role?: { value?: unknown } }

/** The node and its ancestors, nearest first, as far as three levels up (a label inside a button names the button). */
function ancestry(nodes: AXChainNode[], backendNodeId: number) {
  const byId = new Map(nodes.map(n => [n.nodeId, n]))
  const chain = []
  let at = nodes.find(n => n.backendDOMNodeId === backendNodeId)
  while (at && chain.length < 4) {
    chain.push(at)
    at = at.parentId ? byId.get(at.parentId) : undefined
  }
  return chain
}
