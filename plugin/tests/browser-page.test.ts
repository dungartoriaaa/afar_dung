import { expect, test } from 'claude-code/testing'
import { act, type Send } from '../src/browser/act'
import { isSecretField, SecretField } from '../src/browser/secret-fields'
import { buildSnapshot, findLines, type AXNode } from '../src/browser/snapshot'

const node = (nodeId: string, role: string, name: string, extra: Partial<AXNode> = {}): AXNode =>
  ({ nodeId, role: { type: 'role', value: role }, name: { type: 'computedString', value: name }, ...extra })

/** A small sign-in page as Chrome's accessibility tree has it, with the noise a real tree carries. */
function signInPage(): AXNode[] {
  return [
    node('1', 'RootWebArea', 'Sign in', { childIds: ['2', '9'], backendDOMNodeId: 10 }),
    node('2', 'generic', '', { parentId: '1', childIds: ['3', '4', '5', '6', '8'] }),
    node('3', 'heading', 'Welcome back', { parentId: '2', childIds: ['3a'], backendDOMNodeId: 11 }),
    node('3a', 'StaticText', 'Welcome back', { parentId: '3', childIds: ['3b'] }),
    node('3b', 'InlineTextBox', 'Welcome back', { parentId: '3a' }),
    node('4', 'textbox', 'Email', { parentId: '2', backendDOMNodeId: 12, value: { type: 'string', value: 'me@example.com' },
      properties: [{ name: 'focused', value: { type: 'boolean', value: true } }, { name: 'required', value: { type: 'boolean', value: true } }] }),
    node('5', 'textbox', '', { parentId: '2', backendDOMNodeId: 13 }),
    node('6', 'checkbox', 'Remember me', { parentId: '2', backendDOMNodeId: 14,
      properties: [{ name: 'checked', value: { type: 'tristate', value: 'mixed' } }] }),
    node('7', 'button', 'Hidden', { parentId: '8', ignored: true, backendDOMNodeId: 15 }),
    node('8', 'none', '', { parentId: '2', childIds: ['7', '8a'] }),
    node('8a', 'button', 'Sign in', { parentId: '8', backendDOMNodeId: 16 }),
    node('9', 'StaticText', 'Forgot your password?', { parentId: '1' }),
  ]
}

test('a read keeps named and usable nodes, drops ignored and repeating ones, and numbers refs in reading order', () => {
  const snapshot = buildSnapshot(signInPage())
  expect(snapshot.lines).toEqual([
    '- RootWebArea "Sign in" [ref=e1]',
    '  - heading "Welcome back" [ref=e2]',
    '  - textbox "Email" value="me@example.com" [required] [focused] [ref=e3]',
    '  - textbox [ref=e4]',
    '  - checkbox "Remember me" [checked=mixed] [ref=e5]',
    '  - button "Sign in" [ref=e6]',
    '  - text "Forgot your password?"',
  ])
  expect([...snapshot.refs]).toEqual([['e1', 10], ['e2', 11], ['e3', 12], ['e4', 13], ['e5', 14], ['e6', 16]])
  expect(snapshot.isCut).toBe(false)
})

test('a read past the size cap stops at a whole line, and only refs it shows are kept', () => {
  const nodes: AXNode[] = [node('r', 'RootWebArea', 'Big', { childIds: [] })]
  for (let i = 0; i < 500; i++) {
    nodes[0]!.childIds!.push(`l${i}`)
    nodes.push(node(`l${i}`, 'link', `Link number ${i}`, { parentId: 'r', backendDOMNodeId: 1000 + i }))
  }
  const snapshot = buildSnapshot(nodes, 2_000)
  expect(snapshot.isCut).toBe(true)
  expect(snapshot.lines.join('\n').length).toBeLessThanOrEqual(2_000)
  expect(snapshot.refs.size).toBe(snapshot.lines.filter(line => line.includes('[ref=')).length)
  expect(snapshot.lines.at(-1)).toMatch(/^ {2}- link "Link number \d+" \[ref=e\d+\]$/)
})

test('find matches every word of the query against role and name, not the ref', () => {
  const { lines } = buildSnapshot(signInPage())
  expect(findLines(lines, 'button sign')).toEqual(['- button "Sign in" [ref=e6]'])
  expect(findLines(lines, 'e3')).toEqual([])
  expect(findLines(lines, 'TEXTBOX')).toHaveLength(2)
})

/** A tab whose CDP answers come from `answers`, recording every command. */
function tab(answers: Record<string, unknown> = {}) {
  const sent: [string, Record<string, unknown> | undefined][] = []
  const send: Send = async (method, params) => {
    sent.push([method, params])
    return (answers[method] ?? {}) as Record<string, unknown>
  }
  return { send, sent }
}

const BOX = { model: { content: [100, 200, 140, 200, 140, 220, 100, 220] } }

test('a click by ref scrolls the node into view, then presses and releases at its box centre', async () => {
  const { send, sent } = tab({ 'DOM.getBoxModel': BOX })
  expect(await act(send, { backendNodeId: 16 }, { action: 'click' })).toBe('Clicked at 120,210.')
  expect(sent).toEqual([
    ['DOM.scrollIntoViewIfNeeded', { backendNodeId: 16 }],
    ['DOM.getBoxModel', { backendNodeId: 16 }],
    ['Input.dispatchMouseEvent', { type: 'mouseMoved', x: 120, y: 210 }],
    ['Input.dispatchMouseEvent', { type: 'mousePressed', x: 120, y: 210, button: 'left', clickCount: 1 }],
    ['Input.dispatchMouseEvent', { type: 'mouseReleased', x: 120, y: 210, button: 'left', clickCount: 1 }],
  ])
})

test('typing focuses the field and inserts the text, with no other round trip by default; a point is resolved to the node drawn there', async () => {
  const byRef = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'email'] } } })
  await act(byRef.send, { backendNodeId: 12 }, { action: 'type', text: 'hello' })
  expect(byRef.sent.map(([method]) => method)).toEqual(['DOM.focus', 'Input.insertText'])
  expect(byRef.sent[1]).toEqual(['Input.insertText', { text: 'hello' }])

  const byPoint = tab({ 'DOM.getNodeForLocation': { backendNodeId: 44 }, 'DOM.describeNode': { node: { nodeName: 'TEXTAREA' } } })
  await act(byPoint.send, { x: 10.4, y: 20.6 }, { action: 'type', text: 'hi' })
  expect(byPoint.sent[0]).toEqual(['DOM.getNodeForLocation', { x: 10, y: 21 }])
  expect(byPoint.sent[1]).toEqual(['DOM.focus', { backendNodeId: 44 }])
})

test('by default Claude decides: a password field is typed into and a key typed there, with no check', async () => {
  const { send, sent } = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'password'] } } })
  expect(await act(send, { backendNodeId: 1 }, { action: 'type', text: 'secret' })).toBe('Typed 6 characters.')
  await act(send, undefined, { action: 'key', key: 'x' })
  expect(sent.map(([method]) => method)).toEqual(['DOM.focus', 'Input.insertText', 'Input.dispatchKeyEvent', 'Input.dispatchKeyEvent'])
})

test('in Careful mode a password, one-time code or card field is never typed into', async () => {
  const fields = [
    { nodeName: 'INPUT', attributes: ['id', 'pw', 'type', 'Password'] },
    { nodeName: 'INPUT', attributes: ['type', 'text', 'autocomplete', 'one-time-code'] },
    { nodeName: 'INPUT', attributes: ['autocomplete', 'cc-number'] },
  ]
  for (const field of fields) {
    const { send, sent } = tab({ 'DOM.describeNode': { node: field } })
    let refused: unknown
    await act(send, { backendNodeId: 1 }, { action: 'type', text: 'secret' }, undefined, true).catch(error => { refused = error })
    expect(refused).toBeInstanceOf(SecretField)
    expect(sent.map(([method]) => method)).toEqual(['DOM.describeNode'])
  }
  const plain = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'text', 'name', 'password-hint'] } } })
  expect(await isSecretField(plain.send, 1)).toBe(false)
})

test('keys carry their codes and modifiers; a shortcut sends no text', async () => {
  const enter = tab()
  await act(enter.send, undefined, { action: 'key', key: 'Enter' })
  expect(enter.sent).toEqual([
    ['Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 0, text: '\r' }],
    ['Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 0 }],
  ])
  const selectAll = tab()
  await act(selectAll.send, undefined, { action: 'key', key: 'ctrl+a' })
  expect(selectAll.sent[0]).toEqual(['Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 }])
  let refused: unknown
  await act(tab().send, undefined, { action: 'key', key: 'hyper+x' }).catch(error => { refused = error })
  expect(String(refused)).toContain('Unknown modifier')
})

test('scrolling without a target turns the wheel at the viewport centre', async () => {
  const { send, sent } = tab({ 'Page.getLayoutMetrics': { cssLayoutViewport: { clientWidth: 1000, clientHeight: 600 } } })
  expect(await act(send, undefined, { action: 'scroll', direction: 'up', amount: 2 })).toBe('Scrolled up 200 px.')
  expect(sent[1]).toEqual(['Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 300, deltaX: 0, deltaY: -200 }])
})
