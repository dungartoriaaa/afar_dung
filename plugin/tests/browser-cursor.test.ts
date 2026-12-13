import { expect, test } from 'claude-code/testing'
import { act, type Cue, type Send } from '../src/browser/act'
import { installBrowser } from '../src/browser/index'
import { browserHooks, fakeComputer, fakeHost, type FakeHost } from './browser-fakes'

// Claude's cursor (docs/chrome-link.md, "Cursor and frame"): before each
// step's input the mod asks the extension for a cue, which answers once the
// cursor has glided to the target, and a cue that fails never stops the step.

const V = '2.1.335'
let nextPort = 7600

/** A tab whose CDP answers come from `answers`, recording commands and cues in one list. */
function tab(answers: Record<string, unknown> = {}) {
  const seen: string[] = []
  const send: Send = async (method, params) => {
    seen.push(method === 'Input.dispatchMouseEvent' ? `${method} ${String(params?.type)}` : method)
    return (answers[method] ?? {}) as Record<string, unknown>
  }
  const cues: Parameters<Cue>[] = []
  const cue: Cue = async (kind, at) => {
    seen.push(`cue ${kind}`)
    cues.push([kind, at])
  }
  return { send, seen, cues, cue }
}

const BOX = { model: { content: [100, 200, 140, 200, 140, 220, 100, 220] } }

test('a click cues the cursor at the press point after the node is in view, before any mouse event', async () => {
  const { send, seen, cues, cue } = tab({ 'DOM.getBoxModel': BOX })
  await act(send, { backendNodeId: 16 }, { action: 'click' }, cue)
  expect(seen).toEqual(['DOM.scrollIntoViewIfNeeded', 'DOM.getBoxModel', 'cue click',
    'Input.dispatchMouseEvent mouseMoved', 'Input.dispatchMouseEvent mousePressed', 'Input.dispatchMouseEvent mouseReleased'])
  expect(cues).toEqual([['click', { point: { x: 120, y: 210 }, target: { backendNodeId: 16 } }]])
})

test('typing cues the field before focus, in Careful mode after the secret check; a key cues with its name; a refused field gets no cue', async () => {
  const field = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'text'] } } })
  await act(field.send, { backendNodeId: 12 }, { action: 'type', text: 'hi' }, field.cue)
  expect(field.seen).toEqual(['cue type', 'DOM.focus', 'Input.insertText'])
  expect(field.cues[0]).toEqual(['type', { target: { backendNodeId: 12 } }])

  const careful = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'text'] } } })
  await act(careful.send, { backendNodeId: 12 }, { action: 'type', text: 'hi' }, careful.cue, true)
  expect(careful.seen[0]).toBe('DOM.describeNode')
  expect(careful.seen.indexOf('cue type')).toBeLessThan(careful.seen.indexOf('DOM.focus'))
  expect(careful.seen.at(-1)).toBe('Input.insertText')

  const key = tab()
  await act(key.send, undefined, { action: 'key', key: 'Enter' }, key.cue)
  expect(key.cues).toEqual([['key', { label: 'Enter' }]])

  const secret = tab({ 'DOM.describeNode': { node: { nodeName: 'INPUT', attributes: ['type', 'password'] } } })
  await act(secret.send, { backendNodeId: 13 }, { action: 'type', text: 'x' }, secret.cue, true).catch(() => {})
  expect(secret.cues).toEqual([])
})

test('hover and scroll cue at their point; without a cue the commands are as before', async () => {
  const hover = tab({ 'DOM.getBoxModel': BOX })
  await act(hover.send, { x: 5, y: 6 }, { action: 'hover' }, hover.cue)
  expect(hover.seen).toEqual(['cue hover', 'Input.dispatchMouseEvent mouseMoved'])
  const scroll = tab({ 'Page.getLayoutMetrics': { cssLayoutViewport: { clientWidth: 1000, clientHeight: 600 } } })
  await act(scroll.send, undefined, { action: 'scroll' }, scroll.cue)
  expect(scroll.cues).toEqual([['scroll', { point: { x: 500, y: 300 }, target: undefined }]])
  const plain = tab({ 'DOM.getBoxModel': BOX })
  await act(plain.send, { backendNodeId: 16 }, { action: 'click' })
  expect(plain.seen.some(line => line.startsWith('cue'))).toBe(false)
})

/** A page with a button (41, ref e1) and a text field (42, ref e2), already read. */
function pageHost(cue?: (params: Record<string, unknown>) => unknown): FakeHost {
  const host = fakeHost(nextPort++, 'Work')
  host.tabs = [{ tabId: 9, url: 'https://mail.example/compose', title: 'Compose', openedByClaude: true, inGroup: true }]
  host.cdp = method => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: 'L1' } } }
    if (method === 'Accessibility.getFullAXTree') {
      return { nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Compose' }, childIds: ['2', '3'] },
        { nodeId: '2', parentId: '1', role: { value: 'button' }, name: { value: 'Next' }, backendDOMNodeId: 41 },
        { nodeId: '3', parentId: '1', role: { value: 'textbox' }, name: { value: 'Subject' }, backendDOMNodeId: 42 },
      ] }
    }
    if (method === 'DOM.getBoxModel') return { model: { content: [0, 0, 20, 0, 20, 10, 0, 10] } }
    if (method === 'DOM.describeNode') return { node: { nodeName: 'INPUT', attributes: ['type', 'text'] } }
    return {}
  }
  if (cue) host.methods = { 'overlay.step': cue }
  return host
}

async function session(host: FakeHost) {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers: ['Allow mail.example'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_read', { tabId: 9 })
  return (name: string, input: Record<string, unknown>) => hooks.tool(computer.$, name, input)
}

const methods = (host: FakeHost) => host.calls.map(c => c.method === 'cdp.send' ? String(c.params.method) : c.method)

test('browser_act asks the extension for a cue with the name the read gave the ref, before the press', async () => {
  const host = pageHost(() => ({ waitMs: 280 }))
  const tool = await session(host)
  await tool('browser_act', { tabId: 9, ref: 'e1', action: 'click' })
  const cue = host.calls.find(c => c.method === 'overlay.step')!
  expect(cue.params).toEqual({ tabId: 9, sessionId: 'session-1', kind: 'click', x: 10, y: 5, backendNodeId: 41, name: 'Next' })
  const order = methods(host)
  expect(order.indexOf('overlay.step')).toBeLessThan(order.indexOf('Input.dispatchMouseEvent'))
})

test('browser_fill cues each field by its name before focusing it', async () => {
  const host = pageHost(() => ({ waitMs: 0 }))
  const tool = await session(host)
  await tool('browser_fill', { tabId: 9, fields: [{ ref: 'e2', value: 'Hello' }] })
  expect(host.calls.filter(c => c.method === 'overlay.step').map(c => c.params)).toEqual([
    { tabId: 9, sessionId: 'session-1', kind: 'type', backendNodeId: 42, name: 'Subject' },
  ])
  const order = methods(host)
  expect(order.indexOf('overlay.step')).toBeLessThan(order.indexOf('DOM.focus'))
})

test('an extension without the cursor (or a cue that fails) leaves the step to run as before', async () => {
  const host = pageHost(() => { throw { code: 'unknown-method', message: 'no method overlay.step' } })
  const tool = await session(host)
  const result = await tool('browser_act', { tabId: 9, ref: 'e1', action: 'click' })
  expect(JSON.stringify(result)).toContain('Clicked at 10,5')
  expect(host.calls.some(c => c.params.method === 'Input.dispatchMouseEvent')).toBe(true)
})
