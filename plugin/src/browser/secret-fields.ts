// Careful mode's floor (docs/chrome-link.md, "Careful mode"): Afar never
// types into a field that takes a password, a one-time code or a card number.
// By default Claude decides and nothing here runs, so a step costs no extra
// round trip. Every check reads Chrome's own view through the DOM and
// accessibility domains, never the page's script, which could lie.
import type { Send } from './act'

/** Refused because the field is the person's to fill. */
export class SecretField extends Error {}

export const SECRET_TEXT = 'Careful mode is on in this Chrome profile, so Afar does not type into a password, one-time code or card number field: ' +
  'the person or their password manager fills it in. Tell the person which field it is and wait for them to say it is done.'

/** A card form in another site's frame, which Afar cannot look inside. */
export const SECRET_FRAME_TEXT = 'Careful mode is on in this Chrome profile, and the keys would land in a frame from another site that looks like a ' +
  'card or payment form, which Afar cannot look inside, so it did not type. Tell the person which field it is and wait for them to say it is done.'

const SECRET_AUTOCOMPLETE = /\b(?:current-password|new-password|one-time-code|cc-[a-z-]+)\b/i
/** name or id tokens of a code or card field: `otp`, `totp_code`, `cardnumber`, `cc-number`, `cvv2`. */
const SECRET_NAME = /(?:^|[^a-z])(?:otp|totp|2fa|mfa|one[-_]?time|verification[-_]?code|verify[-_]?code|passcode|card[-_]?number|cardnum|cc[-_]?(?:num|number|csc|cvc|cvv|exp)|cvc2?|cvv2?|csc|security[-_]?code)(?:[^a-z]|$)/i
/** A field's own label asking for a one-time code or a card, in the nine languages Afar speaks. */
const SECRET_LABEL = new RegExp([
  'one[- ]?time (?:code|password|passcode)', 'verification code', 'security code', 'authentication code', 'auth code', 'login code', 'sign-in code',
  '2fa', 'two-factor', 'mfa code', 'digit code', 'enter the code', 'code (?:we|was) sent', 'sent (?:you )?a code', '\\botp\\b', 'passcode', 'card number', '\\bcvc\\b', '\\bcvv\\b', '\\bcsc\\b',
  'mã xác minh', 'mã xác thực', 'mã otp', 'mã bảo mật', 'mã một lần', 'số thẻ',
  '验证码', '動態碼', '动态码', '动态密码', '安全码', '校验码', '卡号',
  '確認コード', '認証コード', 'ワンタイムパスワード', 'セキュリティコード', 'カード番号',
  '인증번호', '인증 번호', '인증코드', '인증 코드', '보안 코드', '보안코드', '일회용 비밀번호', '카드 번호', '카드번호',
  'código de verificación', 'código de seguridad', 'código de un solo uso', 'número de tarjeta',
  'código de verificação', 'código de segurança', 'senha de uso único', 'número do cartão',
  'bestätigungscode', 'verifizierungscode', 'sicherheitscode', 'einmalpasswort', 'einmalcode', 'kartennummer',
  'code de vérification', 'code de sécurité', 'usage unique', 'numéro de carte',
].join('|'), 'iu')
/** A frame of another site that looks like a card or payment form: by its src, name, title, id or allow. */
const PAYMENT_FRAME = /(?:^|[^a-z])(?:card|cc|cvc|cvv|payments?|pay|checkout|hosted-?fields?)(?:[^a-z]|$)|stripe|braintree|adyen|paypal|checkoutshopper/i
/** How deep focus is followed through shadow roots and frames, and how many frames are looked in. */
const HOPS = 8
const FRAMES_MAX = 30

type DomNode = {
  nodeId?: number; backendNodeId?: number; nodeName?: string; attributes?: string[]; frameId?: string
  shadowRoots?: DomNode[]; shadowRootType?: string; contentDocument?: DomNode
}
type AXNode = { nodeId?: string; parentId?: string; childIds?: string[]; backendDOMNodeId?: number; ignored?: boolean; name?: { value?: unknown } }

/**
 * A field that takes a password, a one-time code or a card: by its type,
 * autocomplete, name or id, or by its label and the text beside it (split
 * code boxes, a short number field under "Enter the code we sent").
 */
export async function isSecretField(send: Send, backendNodeId: number): Promise<boolean> {
  const { node } = await send('DOM.describeNode', { backendNodeId }) as { node?: DomNode }
  const attributes = attributesOf(node)
  const tag = node?.nodeName?.toUpperCase()
  const type = attributes.get('type')?.toLowerCase() ?? ''
  if (tag === 'INPUT' && type === 'password') return true
  if (SECRET_AUTOCOMPLETE.test(attributes.get('autocomplete') ?? '')) return true
  if (SECRET_NAME.test(attributes.get('name') ?? '') || SECRET_NAME.test(attributes.get('id') ?? '')) return true
  if (!isTextField(tag, type, attributes)) return false
  const names = await labelsOf(send, backendNodeId)
  if (SECRET_LABEL.test(names.own)) return true
  if (!isShortNumber(type, attributes)) return false
  // One box of a code split over several; or a short number field the text beside asks a code for.
  return attributes.get('maxlength') === '1' || names.near.some(name => SECRET_LABEL.test(name))
}

/** Where typed text lands now: a node, or frames of other sites Afar cannot look inside (focus may be in one of them). */
export type Focus = { node: number } | { frames: string[] } | undefined

/**
 * The deepest focused element, through open and closed shadow roots and the
 * frames of this page's process, by Chrome's own `:focus` (a page's script
 * cannot fake it). With nothing focused in a document, focus may be in one of
 * its frames: those of this process are looked in, and the others are named
 * by their owner's src, name, title, id and allow.
 */
export async function focusedField(send: Send): Promise<Focus> {
  const { root } = await send('DOM.getDocument', { depth: 0 }) as { root?: DomNode }
  return typeof root?.nodeId === 'number' ? focusIn(send, root.nodeId, HOPS) : undefined
}

/** Refuses when the keys would land in a secret field, or possibly in another site's card frame. */
export async function refuseSecretFocus(send: Send, checked?: number): Promise<void> {
  const focus = await focusedField(send)
  if (!focus) return
  if ('frames' in focus) {
    if (focus.frames.some(facts => PAYMENT_FRAME.test(facts))) throw new SecretField(SECRET_FRAME_TEXT)
    return
  }
  if (focus.node !== checked && await isSecretField(send, focus.node)) throw new SecretField(SECRET_TEXT)
}

async function focusIn(send: Send, scope: number, hops: number): Promise<Focus> {
  const { nodeId } = await send('DOM.querySelector', { nodeId: scope, selector: ':focus' }) as { nodeId?: number }
  if (!nodeId) return hops > 0 ? focusInFrames(send, scope, hops - 1) : undefined
  const { node } = await send('DOM.describeNode', { nodeId, depth: 1, pierce: true }) as { node?: DomNode }
  if (typeof node?.backendNodeId !== 'number') return undefined
  // A focused shadow host: its own root holds the element that really has focus. A browser's own roots (an input's) do not count.
  const inner = node.shadowRoots?.find(root => root.shadowRootType !== 'user-agent') ?? node.contentDocument
  if (inner && hops > 0) {
    const deeper = await focusIn(send, await pushed(send, inner), hops - 1)
    if (deeper) return deeper
  }
  if (isFrame(node) && !node.contentDocument) return { frames: [frameFacts(node)] }
  return { node: node.backendNodeId }
}

/** Nothing has focus in this document itself: it may be in one of its frames. */
async function focusInFrames(send: Send, scope: number, hops: number): Promise<Focus> {
  const { nodeIds = [] } = await send('DOM.querySelectorAll', { nodeId: scope, selector: 'iframe, frame' }) as { nodeIds?: number[] }
  const elsewhere: string[] = []
  for (const owner of nodeIds.slice(0, FRAMES_MAX)) {
    const { node } = await send('DOM.describeNode', { nodeId: owner, depth: 1, pierce: true }) as { node?: DomNode }
    if (!node) continue
    if (!node.contentDocument) {
      elsewhere.push(frameFacts(node))
      continue
    }
    const found = await focusIn(send, await pushed(send, node.contentDocument), hops)
    if (found) return found
  }
  return elsewhere.length ? { frames: elsewhere } : undefined
}

/** A node met by describeNode, made addressable for DOM.querySelector. */
async function pushed(send: Send, node: DomNode): Promise<number> {
  const { nodeIds } = await send('DOM.pushNodesByBackendIdsToFrontend', { backendNodeIds: [node.backendNodeId] }) as { nodeIds?: number[] }
  return nodeIds?.[0] ?? 0
}

function isFrame(node: DomNode): boolean {
  const tag = node.nodeName?.toUpperCase()
  return tag === 'IFRAME' || tag === 'FRAME'
}

function frameFacts(node: DomNode): string {
  const attributes = attributesOf(node)
  return ['src', 'name', 'title', 'id', 'allow'].map(name => attributes.get(name) ?? '').join(' ')
}

function attributesOf(node: DomNode | undefined): Map<string, string> {
  const attributes = new Map<string, string>()
  const flat = node?.attributes ?? []
  for (let i = 0; i + 1 < flat.length; i += 2) attributes.set(flat[i]!.toLowerCase(), flat[i + 1]!)
  return attributes
}

function isTextField(tag: string | undefined, type: string, attributes: Map<string, string>): boolean {
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') return ['', 'text', 'tel', 'number', 'search', 'email', 'url'].includes(type)
  const editable = attributes.get('contenteditable')
  return editable !== undefined && editable.toLowerCase() !== 'false'
}

function isShortNumber(type: string, attributes: Map<string, string>): boolean {
  const mode = attributes.get('inputmode')?.toLowerCase()
  const isNumeric = type === 'tel' || type === 'number' || mode === 'numeric' || mode === 'decimal' || /\\d|\[0-9\]/.test(attributes.get('pattern') ?? '')
  const most = Number(attributes.get('maxlength'))
  return isNumeric && Number.isInteger(most) && (most === 1 || (most >= 4 && most <= 8))
}

/** The field's own accessible name (label, aria-label, placeholder), and the names of the nodes around it. */
async function labelsOf(send: Send, backendNodeId: number): Promise<{ own: string; near: string[] }> {
  const tree = await send('Accessibility.getPartialAXTree', { backendNodeId, fetchRelatives: true }).catch(() => ({})) as { nodes?: AXNode[] }
  const nodes = tree.nodes ?? []
  const self = nodes.find(node => node.backendDOMNodeId === backendNodeId)
  const nameOf = (node: AXNode | undefined) => (typeof node?.name?.value === 'string' ? node.name.value : '')
  return { own: nameOf(self), near: nodes.filter(node => node !== self).map(nameOf).filter(Boolean) }
}
