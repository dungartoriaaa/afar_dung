import { expect, test } from 'claude-code/testing'
import { act, type Send } from '../src/browser/act'
import { isSecretField, SECRET_FRAME_TEXT, SECRET_TEXT } from '../src/browser/secret-fields'

// Careful mode's floor against the ways around it: focus that moves into a
// shadow root or a frame, keys pressed one by one, and fields marked only by
// their name or label. Node ids double as backend ids in this fake page.

type FakeNode = { nodeName: string; attributes?: string[]; shadowRoots?: { backendNodeId: number; shadowRootType: string }[]; contentDocument?: { backendNodeId: number } }

/** A page Chrome describes: nodes, what `:focus` matches in each document or shadow root, its frames, and what DOM.focus moves focus to. */
function page(nodes: Record<number, FakeNode>, focus: Record<number, number>, options: { frames?: Record<number, number[]>; focusMoves?: Record<number, Record<number, number>> } = {}) {
  const sent: string[] = []
  const typed: string[] = []
  const send: Send = async (method, params = {}) => {
    sent.push(method)
    const id = (params.nodeId ?? params.backendNodeId) as number
    switch (method) {
      case 'DOM.getDocument': return { root: { nodeId: 1, backendNodeId: 1 } }
      case 'DOM.querySelector': return { nodeId: params.selector === ':focus' ? focus[id] ?? 0 : 0 }
      case 'DOM.querySelectorAll': return { nodeIds: options.frames?.[id] ?? [] }
      case 'DOM.pushNodesByBackendIdsToFrontend': return { nodeIds: params.backendNodeIds }
      case 'DOM.describeNode': return { node: { backendNodeId: id, ...nodes[id] } }
      case 'DOM.focus': Object.assign(focus, options.focusMoves?.[id] ?? { 1: id }); return {}
      case 'Input.insertText': typed.push(String(params.text)); return {}
      case 'Input.dispatchKeyEvent': if (params.text) typed.push(String(params.text)); return {}
      default: return {}
    }
  }
  return { send, sent, typed }
}

const PASSWORD: FakeNode = { nodeName: 'INPUT', attributes: ['type', 'password'] }
const TEXT: FakeNode = { nodeName: 'INPUT', attributes: ['type', 'text'] }
const UA_ROOT = { backendNodeId: 99, shadowRootType: 'user-agent' }

async function refusal(run: Promise<unknown>): Promise<string | undefined> {
  return run.then(() => undefined, (error: Error) => error.message)
}

for (const mode of ['open', 'closed']) {
  test(`in Careful mode typing into a ${mode} shadow host whose focus moves to a password inside is refused; by default it types`, async () => {
    const nodes = {
      20: { nodeName: 'X-PW', shadowRoots: [{ backendNodeId: 21, shadowRootType: mode }] },
      40: { ...PASSWORD, shadowRoots: [UA_ROOT] },
    }
    // delegatesFocus: focusing the host focuses the password field in its shadow root.
    const focusMoves = { 20: { 1: 20, 21: 40 } }
    const careful = page(nodes, {}, { focusMoves })
    expect(await refusal(act(careful.send, { backendNodeId: 20 }, { action: 'type', text: 'hunter2' }, undefined, true))).toBe(SECRET_TEXT)
    expect(careful.typed).toEqual([])
    const plain = page(nodes, {}, { focusMoves })
    expect(await act(plain.send, { backendNodeId: 20 }, { action: 'type', text: 'hunter2' })).toBe('Typed 7 characters.')
    expect(plain.typed).toEqual(['hunter2'])
  })
}

test('in Careful mode a key that types into a focused password is refused; Enter, Tab and shortcuts are not; by default every key goes', async () => {
  const nodes = { 30: { ...PASSWORD, shadowRoots: [UA_ROOT] } }
  const careful = page(nodes, { 1: 30 })
  for (const key of ['h', '4', 'space', 'shift+A']) {
    expect(await refusal(act(careful.send, undefined, { action: 'key', key }, undefined, true)), key).toBe(SECRET_TEXT)
  }
  for (const key of ['Enter', 'Tab', 'Backspace', 'ArrowLeft', 'ctrl+a']) await act(careful.send, undefined, { action: 'key', key }, undefined, true)
  expect(careful.typed).toEqual(['\r'])
  const plain = page(nodes, { 1: 30 })
  await act(plain.send, undefined, { action: 'key', key: 'h' })
  expect(plain.typed).toEqual(['h'])
  expect(plain.sent).toEqual(['Input.dispatchKeyEvent', 'Input.dispatchKeyEvent'])
  // A key into an ordinary field types in Careful mode too.
  const field = page({ 31: TEXT }, { 1: 31 })
  await act(field.send, undefined, { action: 'key', key: 'h' }, undefined, true)
  expect(field.typed).toEqual(['h'])
})

test('in Careful mode focus is followed into a same-site frame, and a card frame from another site refuses typing', async () => {
  // Nothing has focus in the page itself: it is in a frame of this process, on a password field.
  const sameSite = page({ 60: { nodeName: 'IFRAME', contentDocument: { backendNodeId: 61 } }, 62: PASSWORD }, { 61: 62 }, { frames: { 1: [60] } })
  expect(await refusal(act(sameSite.send, undefined, { action: 'key', key: 'x' }, undefined, true))).toBe(SECRET_TEXT)
  // A payment provider's frame in another process, which Afar cannot look inside.
  for (const attributes of [['src', 'https://js.stripe.com/v3/elements-inner-card.html', 'name', '__privateStripeFrame5'],
    ['id', 'braintree-hosted-field-number', 'title', 'Secure Credit Card Frame'], ['src', 'https://pay.example.com/form', 'allow', 'payment']]) {
    const card = page({ 50: { nodeName: 'IFRAME', attributes } }, {}, { frames: { 1: [50] } })
    expect(await refusal(act(card.send, undefined, { action: 'key', key: '4' }, undefined, true)), attributes.join(' ')).toBe(SECRET_FRAME_TEXT)
    expect(card.typed).toEqual([])
  }
  // A video player's frame is not a card form.
  const video = page({ 50: { nodeName: 'IFRAME', attributes: ['src', 'https://www.youtube.com/embed/x', 'title', 'Video player'] } }, {}, { frames: { 1: [50] } })
  await act(video.send, undefined, { action: 'key', key: 'k' }, undefined, true)
  expect(video.typed).toEqual(['k'])
})

/** A field Chrome describes, with its accessible name and the names beside it. */
function field(attributes: string[], own = '', near: string[] = []) {
  const send: Send = async method => {
    if (method === 'DOM.describeNode') return { node: { nodeName: attributes[0], attributes: attributes.slice(1) } }
    if (method === 'Accessibility.getPartialAXTree') {
      return { nodes: [{ backendDOMNodeId: 7, name: { value: own } }, ...near.map((name, i) => ({ backendDOMNodeId: 100 + i, name: { value: name } }))] }
    }
    return {}
  }
  return isSecretField(send, 7)
}

test('codes and cards are found by name, id, every card autocomplete, a label in any of the nine languages, and split code boxes; ordinary fields are not', async () => {
  const secret = [
    field(['INPUT', 'type', 'text', 'name', 'otp']),
    field(['INPUT', 'id', 'totp_code']),
    field(['INPUT', 'name', 'cardnumber']),
    field(['INPUT', 'name', 'cvv2']),
    field(['INPUT', 'autocomplete', 'cc-exp-month']),
    field(['INPUT', 'autocomplete', 'cc-name']),
    field(['INPUT', 'type', 'text'], 'Verification code'),
    field(['INPUT', 'type', 'tel'], 'Mã xác minh'),
    field(['INPUT'], '验证码'),
    field(['INPUT'], '認証コード'),
    field(['INPUT'], '인증번호'),
    field(['INPUT'], 'Código de verificación'),
    field(['INPUT'], 'Código de segurança'),
    field(['INPUT'], 'Bestätigungscode'),
    field(['INPUT'], 'Numéro de carte'),
    field(['INPUT', 'inputmode', 'numeric', 'maxlength', '1']),
    field(['INPUT', 'type', 'tel', 'maxlength', '6'], '', ['Enter the code we sent to your phone']),
  ]
  for (const [i, found] of secret.entries()) expect(await found, `secret ${i}`).toBe(true)
  const ordinary = [
    field(['INPUT', 'type', 'text', 'name', 'password-hint']),
    field(['INPUT', 'type', 'search'], 'Search'),
    field(['INPUT', 'type', 'tel', 'maxlength', '10'], 'Phone number'),
    field(['INPUT', 'inputmode', 'numeric', 'maxlength', '5'], 'ZIP code'),
    field(['INPUT', 'type', 'tel', 'maxlength', '6'], 'Postcode', ['Shipping address']),
    field(['INPUT', 'name', 'scope']),
    field(['INPUT', 'type', 'checkbox'], 'Remember the verification code'),
    field(['BUTTON'], 'Send the verification code'),
  ]
  for (const [i, found] of ordinary.entries()) expect(await found, `ordinary ${i}`).toBe(false)
})
