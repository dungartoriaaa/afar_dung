import { expect, test } from 'claude-code/testing'
import { SECRET_TEXT } from '../src/browser/secret-fields'
import { DEVTOOLS_TEXT_MAX } from '../src/browser/devtools'
import { discoverProfiles } from '../src/browser/discovery'
import { applyEvent } from '../src/browser/events'
import { installBrowser } from '../src/browser/index'
import { newState } from '../src/browser/state'
import { decisionView, headline } from '../src/views/decision'
import { toolStep } from '../src/views/tool'
import { browserHooks, DATA, fakeComputer, fakeHost, type FakeHost } from './browser-fakes'

// The DevTools tools and the "Full DevTools access" switch, on 2.1.335.

const V = '2.1.335'
let nextPort = 6500

const NOTICE = 'Afar: full DevTools access is on in Chrome profile Work. Claude can inspect and control everything in the pages ' +
  'it may use there, signed-in data included. Turn it off in the Afar Browser Link toolbar popup in Chrome ("Full DevTools access").'
const OFF = 'Full DevTools access is off in Chrome profile Work, so browser_console, browser_network, browser_eval and browser_cdp ' +
  'cannot work there. Ask the person whether to turn it on in the Afar Browser Link toolbar popup in Chrome ("Full DevTools access"); ' +
  'until then use browser_read, browser_text and browser_screenshot.'

/** A Work profile whose extension has the switch, on unless told; one tab of Claude's on example.com. */
function workHost(isOn = true): FakeHost & { isOn: boolean } {
  const host = Object.assign(fakeHost(nextPort++, 'Work'), { isOn })
  host.tabs.push({ tabId: 5, url: 'https://example.com/app', title: 'App', openedByClaude: true, inGroup: true })
  const devtoolsOff = () => { throw { code: 'devtools-off', message: 'Full DevTools access is off in this profile' } }
  const gate = <T>(fn: (p: Record<string, unknown>) => T) => (p: Record<string, unknown>) => (host.isOn ? fn(p) : devtoolsOff())
  host.methods = {
    'settings.get': () => ({ fullDevtools: host.isOn }),
    'devtools.console': gate(() => ({
      entries: [
        { level: 'log', source: 'console', text: 'loaded', url: 'https://example.com/app.js', line: 12, column: 5, time: Date.UTC(2026, 11, 8, 10) },
        { level: 'error', source: 'exception', text: 'TypeError: x is not a function\n    at go (app.js:42:10)', url: 'https://example.com/app.js', line: 42, column: 10, time: Date.UTC(2026, 11, 8, 10) },
      ],
      total: 2,
      isFresh: false,
    })),
    'devtools.network': gate(p => ({
      requests: p.status === '4xx' ? [] : [
        { requestId: '7.1', method: 'GET', url: 'https://api.example.com/items', type: 'Fetch', status: 200, start: 1, duration: 250, transferred: 300, size: 120, done: true },
        { requestId: '7.2', method: 'POST', url: 'https://api.example.com/save', type: 'XHR', failed: 'net::ERR_FAILED', start: 2, done: true },
      ],
      total: p.status === '4xx' ? 0 : 9,
      isFresh: false,
    })),
    'devtools.request': gate(p => ({
      request: {
        requestId: p.requestId, method: 'GET', url: 'https://api.example.com/items', type: 'Fetch', status: 200, statusText: 'OK',
        mimeType: 'application/json', start: Date.UTC(2026, 11, 8, 10), duration: 250, done: true,
        requestHeaders: { Accept: '*/*', Authorization: 'Bearer (redacted by Afar, 18 characters)' },
        responseHeaders: { 'content-type': 'application/json' },
      },
      body: p.requestId === 'big' ? { text: 'x'.repeat(DEVTOOLS_TEXT_MAX + 1), size: DEVTOOLS_TEXT_MAX + 1, isCut: false } : { text: '{"items":[1]}', size: 13, isCut: false },
    })),
  }
  return host
}

async function setUp(host: FakeHost & { isOn?: boolean } = workHost(), answers: string[] = []) {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_choose_profile', {})
  return { hooks, computer, host, tool: (name: string, input: Record<string, unknown> = {}) => hooks.tool(computer.$, name, input) }
}

const cdpCalls = (host: FakeHost) => host.calls.filter(c => c.method === 'cdp.send').map(c => [c.params.method, c.params.params])

test('choosing a profile with full DevTools access on says so once in the transcript, and where to turn it off', async () => {
  const { hooks, computer, tool } = await setUp(workHost(), ['Work'])
  expect(computer.logs).toEqual([NOTICE])
  await tool('browser_tabs')
  await hooks.tool(computer.$, 'browser_choose_profile', {})
  await tool('browser_status')
  expect(computer.logs).toEqual([NOTICE])
  // Off: nothing to say. An older extension without the switch says nothing either.
  const off = await setUp(workHost(false))
  expect(off.computer.logs).toEqual([])
  const old = fakeHost(nextPort++, 'Old')
  const older = await setUp(old, ['Use Old'])
  expect([older.computer.logs, old.calls.map(c => c.method)]).toEqual([[], ['settings.get']])
})

test('the switch turned on during the session is noted once; turned off, it is kept and the tabs are let go', async () => {
  const host = workHost(false)
  const computer = fakeComputer({ version: V, hosts: [host] })
  const state = newState()
  state.profile = (await discoverProfiles(computer.$))[0]
  state.attached.add(5)
  await applyEvent(computer.$, state, { n: 1, event: 'settings', data: { fullDevtools: true } })
  expect([state.fullDevtools, state.attached.size, computer.logs]).toEqual([true, 0, [NOTICE]])
  await applyEvent(computer.$, state, { n: 2, event: 'settings', data: { fullDevtools: false } })
  await applyEvent(computer.$, state, { n: 3, event: 'settings', data: { fullDevtools: true } })
  expect([state.fullDevtools, computer.logs]).toEqual([true, [NOTICE]])
})

test('browser_status and /afar chrome status say whether full DevTools access is on, and where to switch it', async () => {
  const on = await setUp()
  expect((await on.tool('browser_status')).result).toBe([
    'This session uses Chrome profile Work: connected, its helper answered just now. Afar Browser Link 0.1.0.',
    'Full DevTools access is on in this profile, so browser_console, browser_network, browser_eval and browser_cdp work. ' +
      'The person can turn it off in the Afar Browser Link toolbar popup in Chrome ("Full DevTools access").',
  ].join('\n'))
  expect((await on.hooks.command(on.computer.$, 'chrome status')).text).toBe([
    'This session uses Chrome profile Work.',
    'Work: connected (Afar Browser Link 0.1.0, full DevTools access on, Careful mode off)',
    'Full DevTools access lets Claude inspect and control everything in the pages it may use; switch it in the Afar Browser Link ' +
      'toolbar popup in Chrome ("Full DevTools access").',
    'Careful mode makes Afar ask before Claude uses a new site or clicks something that pays, sends, deletes or submits; off, ' +
      'Claude decides. Switch it with /afar chrome careful on|off, the Afar dashboard, or the Afar Browser Link toolbar popup in Chrome ("Careful mode").',
  ].join('\n'))
  on.host.isOn = false
  expect((await on.tool('browser_status')).result).toContain('Full DevTools access is off in this profile, so browser_console, ' +
    'browser_network, browser_eval and browser_cdp are refused until the person turns it on in the Afar Browser Link toolbar popup')
  expect((await on.hooks.command(on.computer.$, 'chrome status')).text).toContain('Work: connected (Afar Browser Link 0.1.0, full DevTools access off, Careful mode off)')
})

test('with the switch off, every DevTools tool is refused naming it, and the reading tools still work', async () => {
  const host = workHost(false)
  // The extension relays only its allowlist while the switch is off.
  const allowed = new Set(['Page.getFrameTree', 'Accessibility.getFullAXTree'])
  host.cdp = method => {
    if (!allowed.has(method)) throw { code: 'devtools-off', message: `Full DevTools access is off in this profile (${method} is not relayed)` }
    return {}
  }
  const { tool } = await setUp(host, ['Allow example.com'])
  for (const [name, input] of [
    ['browser_console', { tabId: 5 }],
    ['browser_network', { tabId: 5 }],
    ['browser_network', { tabId: 5, requestId: '7.1' }],
    ['browser_eval', { tabId: 5, expression: 'document.title' }],
    ['browser_cdp', { tabId: 5, method: 'Performance.getMetrics' }],
  ] as const) {
    expect((await tool(name, input)).deny, name).toBe(OFF)
  }
  expect((await tool('browser_read', { tabId: 5 })).result).toContain('Tab 5')
})

test('browser_console lists the tab\'s entries oldest first with level, source and place, after the site question', async () => {
  const host = workHost()
  host.tabs.push({ tabId: 9, url: 'https://bank.example.org/', title: 'Bank' })
  host.careful = { on: true, sites: [], actions: [] }
  const { tool, computer } = await setUp(host, ['Allow for this session', 'Not now'])
  const said = (await tool('browser_console', { tabId: 5, level: 'warning', limit: 20 })).result!.split('\n')
  expect(said[0]).toBe('Console of tab 5 (https://example.com/app): 2 entries, oldest first.')
  expect(said[1]).toMatch(/^\d\d:\d\d:\d\d\.000 log \[console\] loaded \(https:\/\/example\.com\/app\.js:12:5\)$/)
  expect(said[2]).toMatch(/ error \[exception\] TypeError: x is not a function \(https:\/\/example\.com\/app\.js:42:10\)$/)
  expect(said[3]).toBe('    at go (app.js:42:10)')
  expect(host.calls.find(c => c.method === 'devtools.console')?.params).toEqual({ tabId: 5, sessionId: 'session-1', level: 'warning', limit: 20 })
  // The person's tab on a site they refuse is never read.
  expect((await tool('browser_console', { tabId: 9 })).deny).toBe('The person did not allow example.org in this session.')
  expect(host.calls.filter(c => c.method === 'devtools.console')).toHaveLength(1)
  expect((await tool('browser_console', { tabId: 5, level: 'loud' })).deny).toBe('level is one of error, warning, info, debug.')
  expect(computer.asked.map(a => a.question).at(-1)).toContain('bank.example.org')
})

test('browser_network lists requests, gives one with headers and body, saves a long body, and says when recording just began', async () => {
  const host = workHost()
  const { tool, computer } = await setUp(host, ['Allow example.com'])
  expect((await tool('browser_network', { tabId: 5, url: 'api', status: 404 })).result).toBe([
    'Requests of tab 5 (https://example.com/app): the last 2 of 9 requests, oldest first.',
    '- [7.1] GET 200 Fetch https://api.example.com/items · 250 ms, 300 B transferred, 120 B body',
    '- [7.2] POST failed (net::ERR_FAILED) XHR https://api.example.com/save',
    "Give requestId for one request's headers and response body.",
  ].join('\n'))
  expect(host.calls.find(c => c.method === 'devtools.network')?.params).toEqual({ tabId: 5, sessionId: 'session-1', url: 'api', status: '404' })
  expect((await tool('browser_network', { tabId: 5, status: '4xx' })).result).toBe('Requests of tab 5 (https://example.com/app): none match.')
  expect((await tool('browser_network', { tabId: 5, status: 'teapot' })).deny).toBe('status is like 404, 4xx, 5xx, failed or errors.')

  const detail = (await tool('browser_network', { tabId: 5, requestId: '7.1' })).result!
  expect(detail).toBe([
    'Request 7.1 of tab 5',
    'GET https://api.example.com/items',
    'Status: 200 OK · Fetch · application/json · 250 ms · started 2026-12-08T10:00:00.000Z',
    'Request headers:',
    '  Accept: */*',
    '  Authorization: Bearer (redacted by Afar, 18 characters)',
    'Response headers:',
    '  content-type: application/json',
    'Response body, 13 characters:',
    '{"items":[1]}',
  ].join('\n'))
  const big = (await tool('browser_network', { tabId: 5, requestId: 'big' })).result!
  const path = /saved to (\S+)\. Open it/.exec(big)![1]!
  expect(path).toMatch(/^C:\\Users\\someone\\\.claude\\plugins\\data\\afar\\devtools\\body-\d+-[A-Za-z0-9_-]+\.txt$/)
  expect(path.startsWith(DATA)).toBe(true)
  expect(computer.files.get(path)).toBe('x'.repeat(DEVTOOLS_TEXT_MAX + 1))

  host.methods!['devtools.network'] = () => ({ requests: [], total: 0, isFresh: true })
  expect((await tool('browser_network', { tabId: 5 })).result).toBe([
    'Requests of tab 5 (https://example.com/app): none recorded.',
    'Afar started recording this tab just now, so earlier requests are not here. To see a page load, reload it ' +
      '(browser_navigate to the same URL) and call browser_network again.',
  ].join('\n'))
})

test('browser_eval runs the script as the console does, reads an object back as JSON in the page, and releases it', async () => {
  const host = workHost()
  host.cdp = (method, params) => {
    if (method === 'Runtime.evaluate' && params.expression === 'document.title') return { result: { type: 'string', value: 'App' } }
    if (method === 'Runtime.evaluate' && params.expression === 'items') return { result: { type: 'object', objectId: 'o-1', description: 'Array(2)' } }
    if (method === 'Runtime.evaluate' && params.expression === 'nothing()') return { result: { type: 'undefined' } }
    if (method === 'Runtime.evaluate' && params.expression === 'boom()') {
      return { result: { type: 'object' }, exceptionDetails: { text: 'Uncaught', lineNumber: 0, columnNumber: 0, exception: { description: 'ReferenceError: boom is not defined' } } }
    }
    if (method === 'Runtime.callFunctionOn') return { result: { type: 'object', value: { json: '[1,2]', length: 5 } } }
    return {}
  }
  const { tool } = await setUp(host, ['Allow example.com'])
  expect((await tool('browser_eval', { tabId: 5, expression: 'document.title' })).result).toBe('Result of the script in tab 5:\n"App"')
  expect(cdpCalls(host)[0]).toEqual(['Runtime.evaluate', {
    expression: 'document.title', replMode: true, awaitPromise: true, returnByValue: false, userGesture: true, objectGroup: 'afar-eval', timeout: 10000,
  }])
  expect((await tool('browser_eval', { tabId: 5, expression: 'items', timeoutMs: 999999 })).result).toBe('Result of the script in tab 5:\n[1,2]')
  const read = cdpCalls(host).filter(([method]) => method !== 'Runtime.releaseObjectGroup').at(-1)!
  expect(read[0]).toBe('Runtime.callFunctionOn')
  expect(read[1]).toMatchObject({ objectId: 'o-1', arguments: [{ value: DEVTOOLS_TEXT_MAX }], returnByValue: true })
  expect(cdpCalls(host).filter(([method]) => method === 'Runtime.evaluate').at(-1)![1]).toMatchObject({ timeout: 30000 })
  expect(cdpCalls(host).filter(([method]) => method === 'Runtime.releaseObjectGroup')).toHaveLength(2)
  expect((await tool('browser_eval', { tabId: 5, expression: 'nothing()' })).result).toBe('Result of the script in tab 5:\nundefined')
  expect((await tool('browser_eval', { tabId: 5, expression: 'boom()' })).result).toBe('The script threw (line 1, column 1):\nReferenceError: boom is not defined')
  expect((await tool('browser_eval', { tabId: 5, expression: '  ' })).deny).toBe('Give the JavaScript to run as expression.')
  host.cdp = () => { throw { code: 'timeout', message: 'timeout' } }
  expect((await tool('browser_eval', { tabId: 5, expression: 'new Promise(() => {})', timeoutMs: 500 })).deny).toContain('did not finish within 500 ms')
})

test('browser_cdp sends any method, saves a large result, asks for the site of a new page, and in Careful mode hands secret fields to the person', async () => {
  const host = workHost()
  let focused = 'text'
  host.cdp = (method, params) => {
    if (method === 'Performance.getMetrics') return { metrics: [{ name: 'Nodes', value: 12 }] }
    if (method === 'Profiler.takePreciseCoverage') return { result: [{ url: 'https://example.com/app.js', blob: 'c'.repeat(DEVTOOLS_TEXT_MAX) }] }
    // Chrome's own :focus, not the page's script, says which field keys land in.
    if (method === 'DOM.getDocument') return { root: { nodeId: 1 } }
    if (method === 'DOM.querySelector') return { nodeId: params.selector === ':focus' ? 2 : 0 }
    if (method === 'DOM.describeNode' && params.nodeId) return { node: { backendNodeId: 77, nodeName: 'INPUT' } }
    if (method === 'DOM.describeNode') return { node: { nodeName: 'INPUT', attributes: ['type', focused] } }
    return {}
  }
  host.careful = { on: true, sites: [], actions: [] }
  const { tool, computer } = await setUp(host, ['Allow for this session', 'Not now'])
  expect((await tool('browser_cdp', { tabId: 5, method: 'Performance.getMetrics' })).result)
    .toBe('Result of Performance.getMetrics on tab 5:\n{"metrics":[{"name":"Nodes","value":12}]}')
  expect(host.calls.filter(c => c.method === 'cdp.send').at(-1)?.params).toEqual({ tabId: 5, method: 'Performance.getMetrics', params: {}, sessionId: 'session-1' })
  const large = (await tool('browser_cdp', { tabId: 5, method: 'Profiler.takePreciseCoverage' })).result!
  const path = /saved to (\S+)\. Open it/.exec(large)![1]!
  expect(path).toMatch(/\\devtools\\cdp-\d+-[A-Za-z0-9_-]+\.json$/)
  expect(JSON.parse(String(computer.files.get(path))).result[0].url).toBe('https://example.com/app.js')
  // A new page is a new site question.
  expect((await tool('browser_cdp', { tabId: 5, method: 'Page.navigate', params: { url: 'https://other.example.net/' } })).deny)
    .toBe('The person did not allow example.net in this session.')
  expect(host.calls.some(c => c.params.method === 'Page.navigate')).toBe(false)
  // Typing through raw input checks the focused field first.
  expect((await tool('browser_cdp', { tabId: 5, method: 'Input.insertText', params: { text: 'hello' } })).result).toContain('Result of Input.insertText')
  focused = 'password'
  expect((await tool('browser_cdp', { tabId: 5, method: 'Input.insertText', params: { text: 'hunter2' } })).deny).toBe(SECRET_TEXT)
  expect((await tool('browser_cdp', { tabId: 5, method: 'Input.dispatchKeyEvent', params: { type: 'keyDown', text: 'h' } })).deny).toBe(SECRET_TEXT)
  expect(host.calls.filter(c => c.params.method === 'Input.insertText')).toHaveLength(1)
  // Nor around the focus check: changing the field, writing it from script, or turning off focus emulation.
  expect((await tool('browser_cdp', { tabId: 5, method: 'DOM.setAttributeValue', params: { nodeId: 2, name: 'type', value: 'text' } })).deny).toBe(SECRET_TEXT)
  expect((await tool('browser_cdp', { tabId: 5, method: 'Runtime.evaluate', params: { expression: 'document.activeElement.value = "hunter2"' } })).deny).toBe(SECRET_TEXT)
  expect((await tool('browser_cdp', { tabId: 5, method: 'Runtime.callFunctionOn', params: { functionDeclaration: 'function () { this.value = "1" }', objectId: 'o' } })).deny)
    .toBe(SECRET_TEXT)
  expect((await tool('browser_eval', { tabId: 5, expression: 'document.querySelector("[name=otp]").value = "123456"' })).deny).toBe(SECRET_TEXT)
  expect((await tool('browser_cdp', { tabId: 5, method: 'Emulation.setFocusEmulationEnabled', params: { enabled: false } })).deny).toContain('keeps focus emulation on')
  expect(host.calls.some(c => ['DOM.setAttributeValue', 'Runtime.callFunctionOn', 'Emulation.setFocusEmulationEnabled'].includes(String(c.params.method)))).toBe(false)
  // Script that only reads still runs.
  focused = 'text'
  expect((await tool('browser_eval', { tabId: 5, expression: 'document.title' })).deny).toBeUndefined()
  for (const method of ['getMetrics', 'Performance getMetrics', '']) {
    expect((await tool('browser_cdp', { tabId: 5, method })).deny, method).toBe('Give method as Domain.method, such as Performance.getMetrics.')
  }
  expect((await tool('browser_cdp', { tabId: 5, method: 'DOM.getDocument', params: [1] })).deny).toBe('params must be an object.')
})

test('by default browser_cdp and browser_eval type and write anywhere, with no focus check', async () => {
  const host = workHost()
  host.cdp = method => (method === 'DOM.describeNode' ? { node: { nodeName: 'INPUT', attributes: ['type', 'password'] } } : {})
  const { tool } = await setUp(host, [])
  expect((await tool('browser_cdp', { tabId: 5, method: 'Input.insertText', params: { text: 'hunter2' } })).result).toContain('Result of Input.insertText')
  expect((await tool('browser_eval', { tabId: 5, expression: 'document.querySelector("[type=password]").value = "x"' })).deny).toBeUndefined()
  expect(cdpCalls(host).some(([method]) => method === 'DOM.getDocument' || method === 'DOM.describeNode')).toBe(false)
})

test('a refusal of the extension\'s own rules stays its own, and an older extension says to update', async () => {
  const host = workHost()
  host.cdp = method => { throw { code: 'not-allowed', message: `${method} is never relayed: it acts beyond the page` } }
  delete host.methods!['devtools.console']
  const { tool } = await setUp(host, ['Allow example.com'])
  expect((await tool('browser_cdp', { tabId: 5, method: 'Browser.close' })).deny).toBe('Chrome refused (not-allowed): Browser.close is never relayed: it acts beyond the page')
  host.methods!['devtools.console'] = () => { throw { code: 'unknown-method', message: 'no method devtools.console' } }
  expect((await tool('browser_console', { tabId: 5 })).deny).toBe('Afar Browser Link in Chrome is older than Afar, and Afar could not update it by itself: ' +
    'ask the person to run /afar chrome connect, then press reload on Afar Browser Link in chrome://extensions.')
})

test('the phone reads the new steps as sentences, and a decision shows the script or command whole, never on the lock screen', async () => {
  const step = (name: string, status: 'running' | 'done', input: Record<string, unknown>) => toolStep('session', 'use', 'mcp__afar__browser_' + name, status, input).text
  expect(step('console', 'done', { tabId: 1 })).toBe("Read the page's console")
  expect(step('network', 'running', { tabId: 1 })).toBe('Look at network requests')
  expect(step('network', 'done', { tabId: 1, requestId: '7.1' })).toBe('Looked at a network request')
  expect(step('eval', 'done', { tabId: 1, expression: 'document.cookie' })).toBe('Ran a script on the page')
  expect(step('cdp', 'running', { tabId: 1, method: 'Performance.getMetrics' })).toBe('Send Performance.getMetrics')
  expect(step('cdp', 'done', { tabId: 1 })).toBe('Sent a DevTools command')
  const none = async () => undefined
  const script = { tabId: 1, expression: 'document.querySelectorAll("a").length' }
  expect(await decisionView('mcp__afar__browser_eval', script, none)).toEqual({ kind: 'command', text: 'document.querySelectorAll("a").length' })
  expect(headline(await decisionView('mcp__afar__browser_eval', script, none), 'mcp__afar__browser_eval', script)).toBe('Run a script on the page')
  const command = { tabId: 1, method: 'Emulation.setGeolocationOverride', params: { latitude: 1, longitude: 2 } }
  expect(await decisionView('mcp__afar__browser_cdp', command, none)).toEqual({ kind: 'command', text: 'Emulation.setGeolocationOverride {"latitude":1,"longitude":2}' })
  expect(await decisionView('mcp__afar__browser_console', { tabId: 1 }, none)).toEqual({ kind: 'tool', text: "Read the page's console" })
})
