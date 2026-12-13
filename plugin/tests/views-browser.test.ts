import { expect, test } from 'claude-code/testing'
import { SECRET_TEXT } from '../src/browser/secret-fields'
import { installBrowser } from '../src/browser/index'
import { noteTypingChecked } from '../src/views/browser'
import { decisionView, headline } from '../src/views/decision'
import { toolStep } from '../src/views/tool'
import { browserHooks, fakeComputer, fakeHost } from './browser-fakes'

// The browser tools' rows on the phone, worded as Claude Code words its own tools.

const step = (name: string, status: 'running' | 'done' | 'failed', input?: Record<string, unknown>, stepId = 'use') =>
  toolStep('session', stepId, 'mcp__afar__browser_' + name, status, input).text

test('browser rows read as sentences, a page without its query, and a step before its input arrives', () => {
  // The model stream opens the row before the call's input is known.
  expect(step('open', 'running')).toBe('Open a page')
  expect(step('open', 'running', { url: 'https://www.example.com/pricing/?plan=pro&token=abc#faq' })).toBe('Open www.example.com/pricing')
  expect(step('open', 'done', { url: 'https://example.com/' })).toBe('Opened example.com')
  expect(step('open', 'failed', { url: 'https://example.com/' })).toBe('Open example.com')
  expect(step('navigate', 'done', { tabId: 1, url: 'https://example.com/pricing' })).toBe('Went to example.com/pricing')
  expect(step('navigate', 'running', { tabId: 1, url: 'http://localhost:5173/a' })).toBe('Go to localhost:5173/a')
  expect(step('navigate', 'done', { tabId: 1, url: 'https://example.com/' + 'a'.repeat(200) })).toHaveLength('Went to '.length + 80)
  expect(step('read', 'done', { tabId: 1 })).toBe('Read the page')
  expect(step('text', 'done', { tabId: 1 })).toBe("Read the page's text")
  expect(step('find', 'done', { tabId: 1, query: ' sign  in ' })).toBe('Searched the page for “sign in”')
  expect(step('tabs', 'done', {})).toBe('Listed the tabs')
  expect(step('screenshot', 'running', { tabId: 1 })).toBe('Take a screenshot')
  expect(step('screenshot', 'done', { tabId: 1 })).toBe('Took a screenshot')
  expect(step('keep_tab', 'done', { tabId: 1 })).toBe('Kept the tab open')
  expect(step('choose_profile', 'running', {})).toBe('Choose a Chrome profile')
  expect(step('choose_profile', 'done', {})).toBe('Chose a Chrome profile')
  expect(step('status', 'running', {})).toBe('Check the Chrome connection')
  expect(step('status', 'done', {})).toBe('Checked the Chrome connection')
  expect(step('act', 'done', { tabId: 1, action: 'key', key: 'ctrl+a' })).toBe('Pressed ctrl+a')
  expect(step('act', 'running', { tabId: 1, action: 'scroll', direction: 'up' })).toBe('Scroll up')
  expect(step('act', 'done', { tabId: 1, action: 'scroll' })).toBe('Scrolled down')
  expect(step('act', 'done', { tabId: 1, action: 'click', x: 3, y: 4 })).toBe('Clicked on the page')
  expect(step('act', 'done', { tabId: 1, action: 'hover', x: 3, y: 4 })).toBe('Hovered over the page')
  // Another server's tool of the same name keeps its own name, in words as any MCP tool's.
  expect(toolStep('session', 'use', 'mcp__other__browser_open', 'done', { url: 'https://example.com' }).text).toBe('other · Browser open')
  expect(toolStep('session', 'use', 'mcp__afar__other', 'done', {}).text).toBe('afar · Other')
})

test('typed text shows only once the step is done, its first line cut at 40; a decision shows what it asks to type', async () => {
  const typing = { tabId: 1, action: 'type', text: 'cheap flights to Hanoi' }
  // Before the field passed the password, code and card check, and when it failed it, no text.
  expect(step('act', 'running', typing)).toBe('Type on the page')
  expect(step('act', 'failed', typing)).toBe('Type on the page')
  expect(step('act', 'done', typing)).toBe('Typed “cheap flights to Hanoi”')
  expect(step('act', 'done', { ...typing, text: 'Dear team,\nthe numbers are below.' })).toBe('Typed “Dear team,”')
  expect(step('act', 'done', { ...typing, text: 'k'.repeat(100) })).toBe(`Typed “${'k'.repeat(39)}…”`)
  const none = async () => undefined
  // A field not checked before the prompt (browser/serve.ts) shows no text there either.
  expect(await decisionView('mcp__afar__browser_act', typing, none)).toEqual({ kind: 'tool', text: 'Type on the page' })
  noteTypingChecked(typing)
  const asked = await decisionView('mcp__afar__browser_act', typing, none)
  expect(asked).toEqual({ kind: 'tool', text: 'Type “cheap flights to Hanoi”' })
  const long = { ...typing, text: 'k'.repeat(100) }
  noteTypingChecked(long)
  expect((await decisionView('mcp__afar__browser_act', long, none)).text).toBe(`Type “${'k'.repeat(100)}”`)
  // The push, which a locked phone shows, never carries it.
  expect(headline(asked, 'mcp__afar__browser_act', typing)).toBe('Type on the page')
  expect(await decisionView('mcp__afar__browser_open', { url: 'https://example.com/pricing?x=1' }, none))
    .toEqual({ kind: 'tool', text: 'Open example.com/pricing' })
})

/** A sign-in page: a password field (30), a button (31) and a search box (32). */
function signInHost(port = 6500) {
  const host = fakeHost(port, 'Work', { email: 'me@example.com' })
  host.cdp = (method, params) => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: 'L1' } } }
    if (method === 'Accessibility.getFullAXTree') {
      return { nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Sign in' }, childIds: ['2', '3', '4'] },
        { nodeId: '2', parentId: '1', role: { value: 'textbox' }, name: { value: 'Password' }, backendDOMNodeId: 30 },
        { nodeId: '3', parentId: '1', role: { value: 'button' }, name: { value: 'Continue "now"' }, backendDOMNodeId: 31 },
        { nodeId: '4', parentId: '1', role: { value: 'searchbox' }, name: { value: 'Search' }, backendDOMNodeId: 32 },
      ] }
    }
    if (method === 'DOM.getBoxModel') return { model: { content: [0, 0, 20, 0, 20, 10, 0, 10] } }
    if (method === 'DOM.describeNode') {
      return { node: { nodeName: 'INPUT', attributes: params.backendNodeId === 30 ? ['type', 'password'] : ['type', 'text'] } }
    }
    return {}
  }
  return host
}

test('a row names the element Claude acted on and the profile picked; a field refused in Careful mode shows without the text', async () => {
  const hooks = browserHooks(installBrowser)
  const work = signInHost()
  work.careful = { on: true, sites: ['example.com'], actions: [] }
  const computer = fakeComputer({ version: '2.1.335', hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_choose_profile', { tool_use_id: 'pick' })
  expect(step('choose_profile', 'done', {}, 'pick')).toBe('Chose Chrome profile “Work”')
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = work.tabs[0]!.tabId
  await hooks.tool(computer.$, 'browser_read', { tabId })

  const click = { tabId, action: 'click', ref: 'e2' }
  expect((await hooks.tool(computer.$, 'browser_act', { ...click, tool_use_id: 'click' })).result).toContain('Clicked at')
  expect(step('act', 'done', click, 'click')).toBe('Clicked “Continue "now"”')

  const secret = { tabId, action: 'type', ref: 'e1', text: 'hunter2' }
  expect((await hooks.tool(computer.$, 'browser_act', { ...secret, tool_use_id: 'secret' })).deny).toBeDefined()
  expect(step('act', 'failed', secret, 'secret')).toBe('Type into “Password”')

  const search = { tabId, action: 'type', ref: 'e3', text: 'cheap flights' }
  expect((await hooks.tool(computer.$, 'browser_act', { ...search, tool_use_id: 'search' })).result).toContain('Typed 13 characters')
  expect(step('act', 'done', search, 'search')).toBe('Typed “cheap flights” into “Search”')
})

test('in Careful mode a typing step is checked before it runs: a secret field is refused and never reaches Chrome, and a field that passed is typed', async () => {
  const hooks = browserHooks(installBrowser)
  const work = signInHost(6501)
  work.careful = { on: true, sites: ['example.com'], actions: [] }
  const computer = fakeComputer({ version: '2.1.335', hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = work.tabs[0]!.tabId
  await hooks.tool(computer.$, 'browser_read', { tabId })
  const none = async () => undefined
  const asked = (input: Record<string, unknown>) => decisionView('mcp__afar__browser_act', input, none)
  const typed = () => work.calls.filter(c => c.params.method === 'Input.insertText').length

  // The password field: refused before it runs, so neither Chrome nor any prompt or phone sees "hunter2".
  const secret = { tabId, action: 'type', ref: 'e1', text: 'hunter2' }
  expect(await hooks.tool(computer.$, 'browser_act', { ...secret, tool_use_id: 'early' })).toEqual({ deny: SECRET_TEXT })
  expect(step('act', 'failed', secret, 'early')).toBe('Type into “Password”')
  expect((await asked(secret)).text).toBe('Type on the page')
  expect(typed()).toBe(0)

  // The search box passes and is typed; a prompt about it would show the text, the push does not.
  const search = { tabId, action: 'type', ref: 'e3', text: 'cheap flights' }
  expect((await hooks.tool(computer.$, 'browser_act', { ...search, tool_use_id: 'search' })).result).toContain('Typed 13 characters')
  const view = await asked(search)
  expect(view.text).toBe('Type “cheap flights”')
  expect(headline(view, 'mcp__afar__browser_act', search)).toBe('Type on the page')
  expect(typed()).toBe(1)

  // A tab not in use is refused by the step itself; nothing more is asked or typed.
  const elsewhere = { tabId: 999, action: 'type', ref: 'e3', text: 'my home address' }
  expect((await hooks.tool(computer.$, 'browser_act', elsewhere)).deny).toBeDefined()
  expect((await asked(elsewhere)).text).toBe('Type on the page')
  expect(typed()).toBe(1)
  // Nothing was asked: the one profile is used as it is, and the site is always allowed.
  expect(computer.asked.map(a => a.question)).toHaveLength(0)
})

test('by default a typing step is not checked: no round trip before it runs, the password field is typed, and a prompt shows no text', async () => {
  const hooks = browserHooks(installBrowser)
  const work = signInHost(6502)
  const computer = fakeComputer({ version: '2.1.335', hosts: [work], answers: [] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = work.tabs[0]!.tabId
  await hooks.tool(computer.$, 'browser_read', { tabId })
  const before = work.calls.length
  const secret = { tabId, action: 'type', ref: 'e1', text: 'hunter2', tool_use_id: 'typed' }
  expect((await hooks.tool(computer.$, 'browser_act', secret)).result).toContain('Typed 7 characters')
  expect(work.calls.slice(before).map(c => c.params.method ?? c.method)).not.toContain('DOM.describeNode')
  expect((await decisionView('mcp__afar__browser_act', secret, async () => undefined)).text).toBe('Type on the page')
})
