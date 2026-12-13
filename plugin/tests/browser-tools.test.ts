import { expect, test } from 'claude-code/testing'
import { installBrowser } from '../src/browser/index'
import { CAREFUL_PLACE } from '../src/browser/careful'
import { USE_IT } from '../src/browser/helper-trust'
import { hiddenText, statusText } from '../src/ui/status'
import { browserHooks, CHROME_DIR, DATA, discoveryFile, fakeComputer, fakeHost, LOCAL, type FakeHost } from './browser-fakes'

// The browser through the module's own hooks, on 2.1.335.

const V = '2.1.335'

/** Each test's host listens on a port of its own, so the last test's session never reaches it. */
let nextPort = 6000

/** The helper's host manifest, where it registers it on Windows. */
const MANIFEST = LOCAL + '\\Afar\\dev.afar.chrome.json'
const CLOSED_OR_OFF = 'Chrome is closed, or the Afar Browser Link extension is off or missing in the profile. ' +
  'Fix: open Chrome and turn the extension on in chrome://extensions; if it is not there, run /afar chrome connect to add it.'

/** A Work profile whose page is a sign-in form: a password field (node 30) and a button (node 31). */
function workHost(): FakeHost {
  let loader = 'L1'
  const host = fakeHost(nextPort++, 'Work', { email: 'me@example.com' })
  host.cdp = (method, params) => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: loader } } }
    if (method === 'Accessibility.getFullAXTree') {
      return { nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Sign in' }, childIds: ['2', '3'] },
        { nodeId: '2', parentId: '1', role: { value: 'textbox' }, name: { value: 'Password' }, backendDOMNodeId: 30 },
        { nodeId: '3', parentId: '1', role: { value: 'button' }, name: { value: 'Continue' }, backendDOMNodeId: 31 },
      ] }
    }
    if (method === 'DOM.getBoxModel') return { model: { content: [0, 0, 20, 0, 20, 10, 0, 10] } }
    if (method === 'DOM.getNodeForLocation') return { backendNodeId: 31 }
    if (method === 'DOM.describeNode') {
      return { node: { nodeName: 'INPUT', attributes: params.backendNodeId === 30 ? ['type', 'password'] : ['type', 'text'] } }
    }
    if (method === 'Page.captureScreenshot') return { data: 'iVBORw0KGgoAAAA' }
    if (method === 'Runtime.evaluate') return { result: { value: 'Hello page' } }
    if (method === 'test.navigateAway') loader = 'L2'
    return {}
  }
  return host
}

test('each session declares the twenty tools, the profile and tab tools in the prompt, and the background host gets none', async () => {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V })
  await hooks.start(computer.$)
  expect(computer.registered.map(spec => spec.name)).toEqual(['browser_choose_profile', 'browser_tabs', 'browser_open',
    'browser_navigate', 'browser_read', 'browser_find', 'browser_act', 'browser_fill', 'browser_upload', 'browser_batch', 'browser_text', 'browser_screenshot', 'browser_keep_tab',
    'browser_close_tab', 'browser_focus_tab', 'browser_console', 'browser_network', 'browser_eval', 'browser_cdp', 'browser_status'])
  // Claude may call them in parallel; only the default profile's switch runs alone.
  expect(computer.registered.filter(spec => spec.isConcurrencySafe !== true).map(spec => spec.name)).toEqual(['browser_choose_profile'])
  // Claude reads that the person's tabs are usable, that it decides and never asks which profile or how, and that Careful mode asks.
  const described = (name: string) => String(computer.registered.find(spec => spec.name === name)?.description)
  expect(described('browser_tabs')).toContain("the person's own open tabs, which Claude may use too")
  expect(described('browser_tabs')).toContain('Never ask the person which profile')
  expect(described('browser_choose_profile')).toContain('Asks nothing.')
  expect(described('browser_choose_profile')).not.toContain('asks the person')
  expect(described('browser_open')).toContain('In Careful mode the first visit to a new site asks the person')
  expect(described('browser_act')).toContain("Act on the person's request with your own judgement; do not ask how to do it or whether you may.")
  expect(described('browser_act')).toContain('Confirm in chat only before an irreversible action they did not ask for (sending, paying, deleting, publishing)')
  expect(described('browser_act')).toContain('Never type into a password, one-time code or card field')
  for (const name of ['browser_read', 'browser_act', 'browser_text', 'browser_screenshot', 'browser_console', 'browser_network', 'browser_eval', 'browser_cdp']) {
    expect(described(name)).toContain("any web tab of the profile, the person's own included")
  }
  expect(computer.registered.filter(spec => spec.isDeferred === false).map(spec => spec.name))
    .toEqual(['browser_choose_profile', 'browser_tabs', 'browser_open', 'browser_navigate'])
  expect(hooks.passed).toEqual(['session.start'])
  // Every session hears it (an SDK host's starts are not interactive); every hook has a matcher, as the engine wants beside the mirror's.
  expect(hooks.matchers.get('session.start')).toEqual({ isInteractive: [true, false] })
  expect([...hooks.matchers.values()].every(matcher => matcher !== undefined)).toBe(true)

  const host = fakeComputer({ version: V, env: { AFAR_HOST: '1' } })
  await hooks.start(host.$)
  expect(host.registered).toEqual([])
})

test("tools are served at tool.call: a deny rule or a failed check refuses one before anything runs or is asked; ask and allow go on", async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: [], verdicts: {
    mcp__afar__browser_eval: { decision: 'deny', reason: 'Denied by a permission rule.' },
    mcp__afar__browser_cdp: 'fails',
    mcp__afar__browser_tabs: { decision: 'allow' },
  } })
  await hooks.start(computer.$)
  // From 2.1.335 no glob hears tool.run, and 2.1.287 refuses a module that names it: tool.call on both.
  expect(hooks.matchers.get('tool.call')).toEqual({ tool: computer.registered.map(spec => 'mcp__afar__' + spec.name) })
  expect(await hooks.tool(computer.$, 'browser_eval', { tabId: 1, expression: '1' })).toEqual({ deny: 'Denied by a permission rule.' })
  expect((await hooks.tool(computer.$, 'browser_cdp', { tabId: 1, method: 'Page.reload' })).deny)
    .toBe("Afar could not read Claude Code's permission settings for browser_cdp, so browser_cdp did not run.")
  expect(work.calls).toEqual([])
  expect(computer.asked).toEqual([])
  // The check gets the call's own input, without its id.
  expect(computer.checks[0]).toEqual({ tool: 'mcp__afar__browser_eval', input: { tabId: 1, expression: '1' } })
  const chosen = await hooks.tool(computer.$, 'browser_choose_profile', {})
  // The only profile connected: picked with no question, and Claude is told which and how to add another.
  expect(chosen.result).toBe('Using Chrome profile Work, the only one connected. To use another profile, the person adds ' +
    'the Afar Browser Link extension there (/afar chrome connect sets Chrome up).')
  // The status line gets the profile after the phones; the next session starts without it.
  expect(statusText([])).toBe('afar · Chrome: Work')
  expect(statusText([{ deviceId: 'd', label: 'iPhone · Safari', addedAt: 1, isConnected: true }])).toBe('afar · iPhone connected · Chrome: Work')
  expect(hiddenText(true)).toBe('hidden here · Chrome: Work')
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain('No tabs are open')
  await hooks.start(computer.$)
  expect(statusText([])).toBeUndefined()
})

test('by default Claude decides: no site asks anything, and the profile picked last is used in the next session without asking', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: [] })
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://mail.google.com/inbox' })).result).toContain('Opened')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })).result).toContain('Opened')
  expect(computer.asked.map(a => a.question)).toEqual([])
  // A new session on this computer: the same profile, nothing asked.
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/' })).result).toContain('Opened')
  expect(computer.asked).toHaveLength(0)
  // Not connected now: the one profile connected instead is used, still with no question.
  work.isAlive = false
  const other = fakeHost(nextPort++, 'Personal')
  computer.hosts.set(other.port, other)
  computer.files.set(`${CHROME_DIR}\\${other.instanceId}.json`, discoveryFile(other))
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_tabs')
  expect(computer.asked).toHaveLength(0)
  expect((await hooks.tool(computer.$, 'browser_status')).result).toContain('Personal')
})

test('in Careful mode the first visit to each site asks once; loopback addresses are one site; a refused site stays refused', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  work.careful = { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow for this session', 'Not now', 'Allow for this session'] })
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://mail.google.com/inbox' })).result).toContain('Opened')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://docs.google.com/' })).result).toContain('Opened')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })).deny).toContain('did not allow example.com')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://www.example.com/' })).deny).toContain('did not allow example.com')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'http://localhost:3000/' })).result).toContain('Opened')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'http://127.0.0.1:8080/' })).result).toContain('Opened')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'file:///etc/hosts' })).deny).toContain('Only http and https')
  expect(computer.asked.map(a => a.question)).toEqual([
    'Claude wants to open mail.google.com in Work. Allow google.com?',
    'Claude wants to open example.com in Work. Allow example.com?',
    'Claude wants to open localhost in Work. Allow localhost?',
  ])
  expect(computer.asked[0]?.options).toEqual(['Allow for this session', 'Always allow google.com', 'Not now'])
  const opens = work.calls.filter(c => c.method === 'tabs.open')
  expect(opens).toHaveLength(4)
  expect(opens[0]?.params).toEqual({ url: 'https://mail.google.com/inbox', session: { id: 'session-1', title: 'shop' }, background: true })
})

test('in Careful mode Always allow keeps a site in the profile across sessions, and /afar chrome forget drops it', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  work.careful = { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Always allow google.com', 'Allow for this session'] })
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://mail.google.com/' })).result).toContain('Opened')
  expect(work.careful.sites).toEqual(['google.com'])
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://docs.google.com/' })).result).toContain('Opened')
  expect(computer.asked).toHaveLength(1)
  expect((await hooks.command(computer.$, 'chrome status')).text).toContain('Always allowed in Work: google.com.')
  expect((await hooks.command(computer.$, 'chrome forget google.com')).text).toBe('Forgot "Always allow google.com" in Chrome profile Work.')
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://mail.google.com/' })
  expect(computer.asked).toHaveLength(2)
})

test("tabs lists every tab and whose it is; the person's web tabs ask once for their site, naming the tab", async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  work.tabs.push(
    { tabId: 7, url: 'https://mail.google.com/mail/u/0/', title: 'Inbox', active: true },
    { tabId: 8, url: 'https://news.example/a', title: 'News', handedOver: true },
    // A chrome:// page: the extension leaves its URL out.
    { tabId: 9, title: 'Settings' },
    { tabId: 10, url: 'https://bank.example.org/', title: 'Bank\nAccounts' },
    { tabId: 11, url: 'https://docs.google.com/d/1', title: 'Plan', inGroup: true, openedByClaude: true },
  )
  work.careful = { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow for this session', 'Allow for this session', 'Not now'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const listed = (await hooks.tool(computer.$, 'browser_tabs')).result!.split('\n')
  expect(listed.slice(1, -1)).toEqual([
    '- tab 7 [the person\'s, active] "Inbox" https://mail.google.com/mail/u/0/',
    '- tab 8 [handed over] "News" https://news.example/a',
    '- tab 9 [the person\'s, not a web page] "Settings"',
    '- tab 10 [the person\'s] "Bank\\nAccounts" https://bank.example.org/',
    '- tab 11 [another Claude session\'s] "Plan" https://docs.google.com/d/1',
    `- tab ${work.tabs[5]!.tabId} [in Claude's group] "" https://example.com/`,
  ])
  expect(listed.at(-1)).toContain("Claude can use any web tab here, the person's own included")

  // The first use of the person's tab asks for its site, naming the tab; the extension hears which session uses it.
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 7 })).result).toBe('Hello page')
  expect(work.calls.filter(c => c.method === 'cdp.send').at(-1)?.params).toEqual({
    tabId: 7, method: 'Runtime.evaluate', params: { expression: 'document.body ? document.body.innerText : ""', returnByValue: true }, sessionId: 'session-1',
  })
  // The answer holds for the site: another tab of it, and a navigation of the person's tab, ask nothing more.
  expect((await hooks.tool(computer.$, 'browser_read', { tabId: 11 })).result).toContain('Tab 11')
  expect((await hooks.tool(computer.$, 'browser_navigate', { tabId: 7, url: 'https://mail.google.com/mail/u/0/#sent' })).result).toContain('Tab 7 is on')
  expect(work.calls.find(c => c.method === 'tabs.navigate')?.params).toEqual({ tabId: 7, url: 'https://mail.google.com/mail/u/0/#sent', sessionId: 'session-1' })
  // A site the person refused stays refused.
  expect((await hooks.tool(computer.$, 'browser_read', { tabId: 10 })).deny).toBe('The person did not allow example.org in this session.')
  expect((await hooks.tool(computer.$, 'browser_screenshot', { tabId: 10 })).deny).toContain('did not allow example.org')
  // A page that is not on the web is never used; a handed-over tab brings its site.
  expect((await hooks.tool(computer.$, 'browser_read', { tabId: 9 })).deny).toBe('Tab 9 is not a web page (http or https), so Claude cannot use it.')
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 8 })).result).toBe('Hello page')
  expect(computer.asked.map(a => a.question)).toEqual([
    'Claude wants to open example.com in Work. Allow example.com?',
    'Claude wants to use your tab “Inbox” on mail.google.com. Allow google.com?',
    'Claude wants to use your tab “Bank” on bank.example.org. Allow example.org?',
  ])
  // The person's tabs are never kept or closed at an end: the turn's end detaches, the session's end only tells the extension.
  expect((await hooks.tool(computer.$, 'browser_keep_tab', { tabId: 7 })).deny).toContain("the person's own tabs stay open anyway")
  await hooks.turnEnd(computer.$)
  expect(work.calls.filter(c => c.method === 'cdp.detach').map(c => c.params.tabId as number).sort((a, b) => a - b)).toEqual([7, 8, 11])
  await hooks.sessionEnd(computer.$)
  expect(work.calls.filter(c => c.method === 'tabs.close')).toEqual([])
  expect(work.calls.filter(c => c.method === 'session.end')).toEqual([{ method: 'session.end', params: { sessionId: 'session-1', keep: [] } }])
})

test("a long tab title is cut in the question, an untitled tab is named by its site, and nobody there refuses the tab", async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  work.tabs.push({ tabId: 7, url: 'https://mail.google.com/', title: 'x'.repeat(80) }, { tabId: 8, url: 'https://example.com/', title: '' })
  work.careful = { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Not now'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_read', { tabId: 7 })
  expect(computer.asked[0]?.question).toBe(`Claude wants to use your tab “${'x'.repeat(59)}…” on mail.google.com. Allow google.com?`)
  expect((await hooks.tool(computer.$, 'browser_read', { tabId: 8 })).deny).toBe('The person was not there to allow example.com, so Claude did not use their tab.')
  expect(computer.asked[1]?.question).toBe('Claude wants to use your tab on example.com. Allow example.com?')
})

test('read gives refs, act clicks by ref at the box centre, refuses the password field and refs of an older page', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  const tabId = Number(/tab (\d+)/.exec((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })).result!)![1])
  const read = (await hooks.tool(computer.$, 'browser_read', { tabId })).result!
  expect(read.split('\n').slice(1)).toEqual(['- RootWebArea "Sign in"', '  - textbox "Password" [ref=e1]', '  - button "Continue" [ref=e2]'])
  expect((await hooks.tool(computer.$, 'browser_find', { tabId, query: 'continue' })).result).toBe('- button "Continue" [ref=e2]')
  expect((await hooks.tool(computer.$, 'browser_act', { tabId, action: 'click', ref: 'e2' })).result).toBe(`Clicked at 10,5. (tab ${tabId})`)
  const sent = work.calls.filter(c => c.method === 'cdp.send').map(c => [c.params.method, c.params.params])
  expect(sent.slice(-4)).toEqual([
    ['DOM.getBoxModel', { backendNodeId: 31 }],
    ['Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 5 }],
    ['Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 5, button: 'left', clickCount: 1 }],
    ['Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 5, button: 'left', clickCount: 1 }],
  ])
  // By default Claude decides: the password field is typed into, and no field check costs a round trip.
  const before = work.calls.length
  const typed = await hooks.tool(computer.$, 'browser_act', { tabId, action: 'type', ref: 'e1', text: 'hunter2' })
  expect(typed.result).toBe(`Typed 7 characters. (tab ${tabId})`)
  expect(work.calls.slice(before).filter(c => c.method === 'cdp.send').map(c => c.params.method)).toEqual(['Page.getFrameTree', 'DOM.focus', 'Input.insertText'])
  // The page moved on: the old refs are refused, not acted on.
  await work.cdp('test.navigateAway', {})
  expect((await hooks.tool(computer.$, 'browser_act', { tabId, action: 'click', ref: 'e2' })).deny).toContain('Call browser_read again')
  expect((await hooks.tool(computer.$, 'browser_act', { tabId, action: 'click', ref: 'e2' })).deny).toContain('No ref e2')
})

test('a screenshot is saved as a PNG under the plugin data folder and its path returned', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const said = (await hooks.tool(computer.$, 'browser_screenshot', { tabId: work.tabs[0]!.tabId })).result!
  const path = /saved to (\S+)\./.exec(said)![1]!
  expect(path).toMatch(/^C:\\Users\\someone\\\.claude\\plugins\\data\\afar\\screenshots\\shot-\d+-[A-Za-z0-9_-]+\.png$/)
  expect(path.startsWith(DATA)).toBe(true)
  expect(computer.files.get(path)).toEqual({ base64: 'iVBORw0KGgoAAAA=' })
  // The staged base64 parts are gone.
  expect([...computer.files.keys()].filter(name => name.endsWith('.b64'))).toEqual([])
})

test("Claude's tabs stay open when a turn ends, only detached; the session's end closes them, keeping marked tabs", async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/a' })
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/b' })
  const [first, second] = work.tabs.map(tab => tab.tabId)
  await hooks.tool(computer.$, 'browser_read', { tabId: first })
  expect((await hooks.tool(computer.$, 'browser_keep_tab', { tabId: second })).result).toBe(`Tab ${second} stays open after this session ends.`)
  expect((await hooks.tool(computer.$, 'browser_keep_tab', { tabId: 999 })).deny).toContain('Only a tab Claude opened')
  const ends = () => work.calls.filter(c => c.method === 'session.end' || c.method === 'cdp.detach')
  await hooks.turnEnd(computer.$, 'agent-1')
  expect(ends()).toEqual([])
  await hooks.turnEnd(computer.$)
  expect(ends()).toEqual([{ method: 'cdp.detach', params: { tabId: first } }])
  // The next turn: the tab is still Claude's and its read still holds.
  expect((await hooks.tool(computer.$, 'browser_act', { tabId: first, action: 'click', ref: 'e2' })).result).toContain('Clicked')
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain(`- tab ${first} [in Claude's group]`)
  await hooks.turnEnd(computer.$)
  await hooks.sessionEnd(computer.$)
  expect(work.calls.filter(c => c.method === 'session.end')).toEqual([{ method: 'session.end', params: { sessionId: 'session-1', keep: [second] } }])
  expect(hooks.passed.filter(event => event === 'turn.complete')).toHaveLength(3)
  expect(hooks.passed).toContain('session.end')
})

test('/afar chrome stop detaches the tabs Claude touched and holds the browser until the turn ends', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = work.tabs[0]!.tabId
  await hooks.tool(computer.$, 'browser_text', { tabId })
  expect((await hooks.command(computer.$, 'chrome stop')).text).toContain('detached 1 tab')
  expect(work.calls.filter(c => c.method === 'cdp.detach')).toEqual([{ method: 'cdp.detach', params: { tabId } }])
  expect((await hooks.tool(computer.$, 'browser_text', { tabId })).deny).toContain("stopped Afar's Chrome control")
  await hooks.turnEnd(computer.$, 'agent-1')
  expect((await hooks.tool(computer.$, 'browser_text', { tabId })).deny).toContain('stopped')
  await hooks.turnEnd(computer.$)
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain('Chrome profile Work (default for browser_open):')
})

test('/afar chrome status shows each profile as connected or not, and sites; connect needs the helper and the extension ID; other words pass on', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const old = fakeHost(nextPort++, 'Old', { isExtensionGone: true })
  work.careful = { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [work, old], answers: ['Allow for this session'] })
  await hooks.start(computer.$)
  expect((await hooks.command(computer.$, 'chrome status')).text).toBe([
    'This session has not picked a Chrome profile.', 'Work: connected (Afar Browser Link 0.1.0, Careful mode on)', 'Old: not connected',
    `Careful mode makes Afar ask before Claude uses a new site or clicks something that pays, sends, deletes or submits; off, Claude decides. Switch it with ${CAREFUL_PLACE}.`,
  ].join('\n'))
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  expect((await hooks.command(computer.$, 'CHROME')).text).toBe([
    'This session uses Chrome profile Work.', 'Work: connected (Afar Browser Link 0.1.0, Careful mode on)', 'Old: not connected',
    `Careful mode makes Afar ask before Claude uses a new site or clicks something that pays, sends, deletes or submits; off, Claude decides. Switch it with ${CAREFUL_PLACE}.`,
    'Sites allowed in this session: example.com.',
  ].join('\n'))
  // Switched from the computer: off, Claude decides.
  expect((await hooks.command(computer.$, 'chrome careful off')).text).toBe(
    'Careful mode is off in Chrome profile Work: Claude decides on its own. It is still told never to type into password, code or card fields.')
  expect(work.careful.on).toBe(false)
  // Chrome closed: the session's profile still has its row, and the cause follows.
  computer.files.set(MANIFEST, '{}')
  work.isAlive = false
  old.isAlive = false
  expect((await hooks.command(computer.$, 'chrome status')).text).toBe([
    'This session uses Chrome profile Work.', 'Work: not connected', `No Chrome profile is connected. ${CLOSED_OR_OFF}`,
    'Sites allowed in this session: example.com.',
  ].join('\n'))

  // No helper here, and none to download for this fake computer (whatever release the mod pins): nothing runs.
  expect((await hooks.command(computer.$, 'chrome connect')).text).toContain('Set AFAR_CORE_BIN')
  expect(computer.ran).toEqual([])
  // A helper AFAR_CORE_BIN names runs once its path and bytes are accepted (browser/helper-trust.ts).
  const withHelper = fakeComputer({ version: V, env: { AFAR_CORE_BIN: 'C:\\Tools\\afar-core.exe' }, answers: [USE_IT] })
  withHelper.files.set('C:\\Tools\\afar-core.exe', { base64: btoa('MZ a developer build of afar-core') })
  const connected = (await hooks.command(withHelper.$, 'chrome connect')).text!
  expect(withHelper.ran).toEqual([['C:\\Tools\\afar-core.exe', 'register-native-host', '--extension-id', 'gcfojioapkaibnapagkmcmnhkikojpjf']])
  expect(connected).toContain('helper is registered')
  expect(connected).toContain('Load unpacked')
  expect(connected).toContain('Claude is told to leave password, code and card fields to you')
  // A bare name could find a program in the project folder: never run.
  const relative = fakeComputer({ version: V, env: { AFAR_CORE_BIN: 'afar-core.exe' } })
  expect((await hooks.command(relative.$, 'chrome connect')).text).toContain('Set AFAR_CORE_BIN')
  expect(relative.ran).toEqual([])
  expect((await hooks.command(computer.$, 'chrome dance')).text).toContain('/afar chrome connect')
  expect((await hooks.command(computer.$, 'hide')).passed).toBeDefined()
})

test('a host that restarted is found again by its instance; one whose Chrome closed is reported; oversize calls are refused', async () => {
  const hooks = browserHooks(installBrowser)
  const old = workHost()
  const computer = fakeComputer({ version: V, hosts: [old], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = old.tabs[0]!.tabId
  // Chrome restarted: the same profile's host now listens elsewhere, with a new token.
  old.isAlive = false
  const again = workHost()
  again.instanceId = old.instanceId
  again.token = 'token-new-0123456789abcdef'
  again.tabs = old.tabs
  computer.hosts.set(again.port, again)
  computer.files.set(`${CHROME_DIR}\\${old.instanceId}.json`,
    JSON.stringify({ v: 1, instanceId: old.instanceId, port: again.port, token: again.token, profileName: 'Work' }))
  expect((await hooks.tool(computer.$, 'browser_text', { tabId })).result).toBe('Hello page')

  const typed = await hooks.tool(computer.$, 'browser_act', { tabId, action: 'type', x: 1, y: 1, text: 'x'.repeat(1024 * 1024 + 1) })
  expect(typed.deny).toContain('too large')

  // The extension went away and its host with it.
  again.isDisconnected = true
  computer.files.clear()
  expect((await hooks.tool(computer.$, 'browser_tabs')).deny).toContain('Chrome on Work is not connected any more')
})

test('browser_status names the profile, whether its helper answers now and the extension, and the other profiles, asking nothing', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const personal = fakeHost(nextPort++, 'Personal')
  const old = fakeHost(nextPort++, 'Old', { isExtensionGone: true })
  const computer = fakeComputer({ version: V, hosts: [work, personal, old], answers: [] })
  await hooks.start(computer.$)
  const status = async () => (await hooks.tool(computer.$, 'browser_status')).result
  expect(await status()).toBe([
    'This session has not picked a Chrome profile yet; the first step picks one with no question (the default kept on this ' +
      'computer, else the one the person used most recently) and says which.',
    'Connected profiles: Personal, Work.',
    'Not connected: Old.',
  ].join('\n'))
  expect(computer.asked).toEqual([])
  await hooks.tool(computer.$, 'browser_choose_profile', { profile: 'Work' })
  expect(await status()).toBe([
    'This session uses Chrome profile Work (me@example.com): connected, its helper answered just now. Afar Browser Link 0.1.0.',
    'Other connected profiles: Personal.',
    'Not connected: Old.',
  ].join('\n'))
  // Chrome on Work closed: the session hears it, and so does its status line.
  work.isAlive = false
  expect(await status()).toBe([
    'This session uses Chrome profile Work (me@example.com): not connected, its helper does not answer now.',
    'Other connected profiles: Personal.',
    'Not connected: Old.',
    'Tell the person it is not connected, or call browser_choose_profile to go on in another connected profile.',
  ].join('\n'))
  expect(statusText([])).toBe('afar · Chrome: Work (not connected)')
  // It works after Stop too, and says so.
  await hooks.command(computer.$, 'chrome stop')
  expect(await status()).toContain("The person stopped Afar's Chrome control.")
  expect(computer.asked).toEqual([])
})

test('with nothing connected, browser_status gives the likely cause and its fix in one line', async () => {
  const hooks = browserHooks(installBrowser)
  const cause = async (computer: ReturnType<typeof fakeComputer>) => {
    await hooks.start(computer.$)
    const lines = (await hooks.tool(computer.$, 'browser_status')).result!.split('\n')
    expect(lines).toHaveLength(2)
    return lines[1]
  }
  const said = (text: string) => `No Chrome profile is connected. ${text} Where the fix is /afar chrome connect, call browser_connect yourself; ` +
    'then tell the person in a short message what you did and what is left for them.'
  expect(await cause(fakeComputer({ version: V })))
    .toBe(said("Afar's Chrome helper is not set up on this computer. Fix: run /afar chrome connect."))
  expect(await cause(fakeComputer({ version: V, env: { AFAR_CORE_BIN: 'C:\\Tools\\afar-core.exe' } })))
    .toBe(said("Afar's Chrome helper is not registered with Chrome. Fix: run /afar chrome connect."))
  const registered = fakeComputer({ version: V })
  registered.files.set(MANIFEST, '{}')
  expect(await cause(registered)).toBe(said(CLOSED_OR_OFF))
  // A host whose extension went away: the helper is set up, Chrome or the extension is the cause.
  const away = fakeComputer({ version: V, hosts: [fakeHost(nextPort++, 'Work', { isExtensionGone: true })] })
  expect((await hooks.tool(away.$, 'browser_status')).result).toContain(said(CLOSED_OR_OFF))
  // On macOS and Linux each browser keeps its own manifest: a helper in place points at Chrome or the extension.
  const mac = { TEMP: '/tmp', HOME: '/Users/someone' }
  expect(await cause(fakeComputer({ version: V, env: mac })))
    .toBe(said("Afar's Chrome helper is not set up on this computer. Fix: run /afar chrome connect."))
  expect(await cause(fakeComputer({ version: V, env: { ...mac, AFAR_CORE_BIN: '/opt/afar/afar-core' } }))).toBe(said(CLOSED_OR_OFF))
})

test('the status line says when the profile stops answering, checked on the 15 s presence clock and on each call', async () => {
  const hooks = browserHooks(installBrowser)
  const work = workHost()
  const computer = fakeComputer({ version: V, hosts: [work], answers: [] })
  await hooks.start(computer.$)
  expect(computer.running()).toBe(0)
  await hooks.tool(computer.$, 'browser_choose_profile', {})
  expect([computer.running(), computer.statuses.at(-1)]).toEqual([1, 'afar · Chrome: Work'])
  // Nothing changed: nothing is drawn.
  const drawn = computer.statuses.length
  await computer.tick()
  await computer.tick()
  expect(computer.statuses).toHaveLength(drawn)
  work.isAlive = false
  await computer.tick()
  await computer.tick()
  expect(computer.statuses.slice(drawn)).toEqual(['afar · Chrome: Work (not connected)'])
  // Chrome opened again.
  work.isAlive = true
  await computer.tick()
  expect(computer.statuses.slice(drawn)).toEqual(['afar · Chrome: Work (not connected)', 'afar · Chrome: Work'])
  // A step that finds Chrome gone says so at once, and one that reaches it says so again.
  work.isAlive = false
  expect((await hooks.tool(computer.$, 'browser_tabs')).deny).toContain('Chrome on Work is not connected any more')
  expect(statusText([])).toBe('afar · Chrome: Work (not connected)')
  work.isAlive = true
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain('Chrome profile Work (default for browser_open):')
  expect(statusText([])).toBe('afar · Chrome: Work')
  // A new session in this process ends the check at its next beat.
  await hooks.start(computer.$)
  await computer.tick()
  expect([computer.running(), statusText([])]).toEqual([0, undefined])
})
