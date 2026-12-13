import { expect, test } from 'claude-code/testing'
import { inTabOrder, installBrowser } from '../src/browser/index'
import { holdIdFor, holdIdsByProfile, profilesNamed, tabIdFor } from '../src/browser/routing'
import { TABS_MAX } from '../src/browser/serve'
import { newState } from '../src/browser/state'
import { browserHooks, fakeComputer, fakeHost, type FakeHost } from './browser-fakes'

// One session, several Chrome profiles: tab ids unique across them, every
// step routed to the profile owning its tab, Claude's tabs capped per
// profile, and parallel steps that keep each tab's order.

const V = '2.1.335'
let nextPort = 7000

/** A profile whose every page reads "Text of <name> tab <id>". */
function profileHost(name: string, tabs: FakeHost['tabs'] = [], email?: string): FakeHost {
  const host = fakeHost(nextPort++, name, { tabs, ...(email && { email }) })
  host.cdp = (method, params) => {
    if (method === 'Runtime.evaluate') return { result: { value: `Text of ${name}` } }
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: 'L1' } } }
    if (method === 'Accessibility.getFullAXTree') {
      return { nodes: [{ nodeId: '1', role: { value: 'RootWebArea' }, name: { value: name }, childIds: ['2'] }, { nodeId: '2', parentId: '1', role: { value: 'textbox' }, name: { value: 'Code' }, backendDOMNodeId: 40 }] }
    }
    if (method === 'DOM.describeNode') return { node: { nodeName: 'INPUT', attributes: ['type', 'text'] } }
    void params
    return {}
  }
  return host
}

/** Careful mode on in a profile, so its sites and risky steps ask. */
const careful = () => ({ on: true, sites: [], actions: [] })

async function twoProfiles(answers: string[] = []) {
  const hooks = browserHooks(installBrowser)
  // The person switched to a Work tab last, so Work is the default with no question.
  const work = profileHost('Work', [{ tabId: 7, url: 'https://mail.example.com/', title: 'Mail', lastAccessed: 2_000 }], 'me@work.example')
  // Another browser process: its tab ids are its own, and 7 is taken there too.
  const home = profileHost('Home', [{ tabId: 7, url: 'https://shop.example.net/', title: 'Shop', lastAccessed: 1_000 },
    { tabId: 12, url: 'https://shop.example.net/cart', title: 'Cart' }])
  const computer = fakeComputer({ version: V, hosts: [work, home], answers })
  await hooks.start(computer.$)
  return { hooks, work, home, computer }
}

test('browser_tabs lists every connected profile under its name, with tab ids unique across them', async () => {
  const { hooks, work, home, computer } = await twoProfiles()
  const listed = (await hooks.tool(computer.$, 'browser_tabs')).result!.split('\n')
  // No question: the profile used last is picked, and the answer ends saying which and how to switch.
  expect(computer.asked).toEqual([])
  expect(listed.at(-1)).toBe('Using Chrome profile Work, the one the person used most recently. Also connected: Home. ' +
    'Tell the person which profile you used; to use another they can say "use my Home profile", and you pass it as profile.')
  expect(listed.slice(0, -2)).toEqual([
    'Chrome profile Work (default for browser_open):',
    '- tab 7 [the person\'s] "Mail" https://mail.example.com/',
    'Chrome profile Home:',
    '- tab 8 [the person\'s] "Shop" https://shop.example.net/',
    '- tab 12 [the person\'s] "Cart" https://shop.example.net/cart',
  ])
  // Each step goes to the profile owning the tab, under Chrome's own id there.
  expect(computer.answers.splice(0)).toEqual([])
  computer.answers.push('Allow example.com', 'Allow example.net')
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 7 })).result).toBe('Text of Work')
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 8 })).result).toBe('Text of Home')
  expect(work.calls.filter(c => c.method === 'cdp.send').map(c => c.params.tabId)).toEqual([7])
  expect(home.calls.filter(c => c.method === 'cdp.send').map(c => c.params.tabId)).toEqual([7])
  // The profile used last is the default now, and the next session on this computer starts there without asking.
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain('Chrome profile Home (default for browser_open):')
  const asked = computer.asked.length
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).toContain('Chrome profile Home (default for browser_open):')
  expect(computer.asked).toHaveLength(asked)
})

test('Claude reads in one profile and fills in another with no extra step', async () => {
  const { hooks, work, home, computer } = await twoProfiles(['Allow for this session', 'Allow for this session'])
  work.careful = careful()
  home.careful = careful()
  await hooks.tool(computer.$, 'browser_tabs')
  const code = (await hooks.tool(computer.$, 'browser_text', { tabId: 7 })).result!
  expect((await hooks.tool(computer.$, 'browser_read', { tabId: 12 })).result).toContain('textbox "Code" [ref=e1]')
  expect((await hooks.tool(computer.$, 'browser_fill', { tabId: 12, fields: [{ ref: 'e1', value: code }] })).result).toContain('Filled 1 field')
  expect(home.calls.filter(c => c.method === 'cdp.send' && c.params.method === 'Input.insertText').map(c => c.params.params)).toEqual([{ text: 'Text of Work' }])
  expect(work.calls.some(c => c.method === 'cdp.send' && c.params.method === 'Input.insertText')).toBe(false)
  // Asked: in Careful mode each site once; nothing for the profile or for using a second one.
  expect(computer.asked.map(a => a.question.split('.')[0])).toEqual(['Claude wants to use your tab “Mail” on mail', 'Claude wants to use your tab “Cart” on shop'])
})

test('browser_open opens in the profile named, with no question even as the first step, in the background unless asked, and then defaults to it', async () => {
  const { hooks, work, home, computer } = await twoProfiles()
  // Nobody answers: a question would fail the step.
  computer.answers.splice(0)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/a', profile: 'home' })).result).toContain("Claude's tab group in Home.")
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/b', background: false })).result).toContain('in Home, in front.')
  expect(home.calls.filter(c => c.method === 'tabs.open').map(c => [c.params.url, c.params.background])).toEqual([['https://example.org/a', true], ['https://example.org/b', false]])
  expect(work.calls.filter(c => c.method === 'tabs.open')).toEqual([])
  // By email too; an unknown name lists the connected profiles.
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/c', profile: 'me@work.example' })).result).toContain('in Work.')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/d', profile: 'Travel' })).deny)
    .toBe('No connected Chrome profile is called "Travel". Connected: Home, Work.')
  expect(computer.asked).toEqual([])
})

test('a profile the person named is used with no question, by its name or its email, any case, and kept for the next session', async () => {
  const hooks = browserHooks(installBrowser)
  const work = profileHost('Work', [], 'Someone@Example.com')
  const home = profileHost('Home')
  const computer = fakeComputer({ version: V, hosts: [work, home] })
  await hooks.start(computer.$)
  // By email, in another case and with spaces around it: the session's pick, as the question's answer would be.
  expect((await hooks.tool(computer.$, 'browser_choose_profile', { profile: '  someone@example.COM ' })).result)
    .toBe('Using Chrome profile Work (Someone@Example.com) for this session.')
  // By name, any case: the default now, every profile still listed.
  const listed = (await hooks.tool(computer.$, 'browser_tabs', { profile: 'HOME' })).result!
  expect(listed).toContain('Chrome profile Home (default for browser_open):')
  expect(listed).toContain('Chrome profile Work:')
  expect(computer.asked).toEqual([])
  // The next session starts on the profile named last, still without a question.
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/' })).result).toContain('in Home.')
  expect(computer.asked).toEqual([])
})

test('a name two profiles share picks the one used most recently with no question and says so; their browser_tabs label picks either', async () => {
  const hooks = browserHooks(installBrowser)
  const mine = profileHost('Person', [{ tabId: 1, url: 'https://a.example/', title: 'A', lastAccessed: 9_000 }], 'me@example.com')
  const theirs = profileHost('Person', [{ tabId: 1, url: 'https://b.example/', title: 'B', lastAccessed: 4_000 }], 'them@example.com')
  const travel = profileHost('Travel')
  const computer = fakeComputer({ version: V, hosts: [mine, theirs, travel] })
  await hooks.start(computer.$)
  const opened = (await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/1', profile: 'person' })).result!
  expect(opened).toContain('in Person.')
  expect(opened).toContain('Several connected profiles fit "person". Using Chrome profile Person (me@example.com), the one the person used most recently. ' +
    'Also connected: Person (them@example.com).')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/2', profile: 'Person (them@example.com)' })).result).toContain('in Person.')
  expect([mine, theirs, travel].map(host => host.calls.filter(c => c.method === 'tabs.open').map(c => c.params.url)))
    .toEqual([['https://example.org/1'], ['https://example.org/2'], []])
  expect((await hooks.tool(computer.$, 'browser_choose_profile', { profile: 'Wrok' })).deny)
    .toBe('No connected Chrome profile is called "Wrok". Connected: Travel, Person (them@example.com), Person (me@example.com).')
  expect(computer.asked).toEqual([])
})

/** Holds one fake host reply so another call can complete first. */
function holdHostReply(computer: ReturnType<typeof fakeComputer>, matches: (body: string) => boolean) {
  let signalReached!: () => void
  const reached = new Promise<void>(resolve => { signalReached = resolve })
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const fetch = computer.$.http.fetch
  computer.$.http.fetch = async (url, init) => {
    if (typeof init?.body === 'string' && matches(init.body)) {
      signalReached()
      await held
    }
    return fetch(url, init)
  }
  const waitForRequest = (call: Promise<unknown>) => Promise.race([reached, call.then(() => { throw new Error('The held call did not reach its host.') })])
  return { waitForRequest, release }
}

test('a profile selection note stays with its Chrome call when another call finishes first', async () => {
  const hooks = browserHooks(installBrowser)
  const work = profileHost('Work', [{ tabId: 1, title: 'Recent', lastAccessed: 9_000 }], 'one@example.com')
  const otherWork = profileHost('Work', [], 'two@example.com')
  const home = profileHost('Home')
  const computer = fakeComputer({ version: V, hosts: [work, otherWork, home] })
  await hooks.start(computer.$)

  const held = holdHostReply(computer, body => body.includes('https://example.org/slow'))
  const slow = hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/slow', profile: 'Work' })
  await held.waitForRequest(slow)
  const fast = await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/fast', profile: 'Home' })
  held.release()
  const first = await slow

  expect(fast.result).toContain('in Home.')
  expect(fast.result).not.toContain('Several connected profiles fit')
  expect(first.result).toContain('in Work.')
  expect(first.result).toContain('Several connected profiles fit "Work". Using Chrome profile Work (one@example.com)')
  expect(work.calls.filter(call => call.method === 'tabs.open').map(call => call.params.url)).toEqual(['https://example.org/slow'])
  expect(home.calls.filter(call => call.method === 'tabs.open').map(call => call.params.url)).toEqual(['https://example.org/fast'])
  expect(computer.asked).toEqual([])
})

test('a refused Chrome call returns its profile selection note and the next success does not repeat it', async () => {
  const { hooks, computer } = await twoProfiles()

  const refused = await hooks.tool(computer.$, 'browser_open', { url: 'file:///example' })
  const next = await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/' })

  expect(refused.deny).toContain('Only http and https pages can be opened.')
  expect(refused.deny).toContain('Using Chrome profile Work, the one the person used most recently.')
  expect(next.result).toContain('in Work.')
  expect(next.result).not.toContain('Using Chrome profile')
  expect(computer.asked).toEqual([])
})

test('a tab refusal names its own profile after the default changes, without the auto-pick note for another profile', async () => {
  const { hooks, home, computer } = await twoProfiles()
  home.methods = {
    'devtools.console': () => { throw { code: 'devtools-off', message: 'Full DevTools access is off in this profile' } },
  }
  const held = holdHostReply(computer, body => body.includes('"devtools.console"'))
  // Work wins the initial auto-pick, but tab 12 belongs to Home.
  const slow = hooks.tool(computer.$, 'browser_console', { tabId: 12 })
  await held.waitForRequest(slow)
  const fast = await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/', profile: 'Work' })
  held.release()
  const refused = await slow

  expect(fast.result).toContain('in Work.')
  expect(fast.result).not.toContain('Using Chrome profile')
  expect(refused.deny).toContain('Full DevTools access is off in Chrome profile Home')
  expect(refused.deny).not.toContain('Using Chrome profile')
  expect(computer.asked).toEqual([])
})

test('browser_choose_profile with no name picks the best connected profile with no question and says how to switch', async () => {
  const hooks = browserHooks(installBrowser)
  const work = profileHost('Work', [{ tabId: 1, url: 'https://a.example/', title: 'A', lastAccessed: 1_000 }])
  const home = profileHost('Home', [{ tabId: 1, url: 'https://b.example/', title: 'B', lastAccessed: 8_000 }])
  const computer = fakeComputer({ version: V, hosts: [work, home] })
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_choose_profile')).result).toBe('Using Chrome profile Home, the one the person used most recently. ' +
    'Also connected: Work. Tell the person which profile you used; to use another they can say "use my Work profile", and you pass it as profile.')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.org/' })).result).toContain('in Home.')
  // Said once: the next step's answer is its own.
  expect((await hooks.tool(computer.$, 'browser_tabs')).result).not.toContain('Using Chrome profile')
  expect(computer.asked).toEqual([])
})

test(`past ${TABS_MAX} of Claude's tabs in a profile, opening another closes the least recently used and says so`, async () => {
  const hooks = browserHooks(installBrowser)
  const work = profileHost('Work')
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  const ids: number[] = []
  for (let i = 0; i < TABS_MAX; i++) {
    const opened = (await hooks.tool(computer.$, 'browser_open', { url: `https://example.com/${i}` })).result!
    ids.push(Number(/in tab (\d+)/.exec(opened)![1]))
  }
  expect(work.calls.filter(c => c.method === 'tabs.close')).toEqual([])
  // The first tab was used since; the second was used least recently. A kept tab never counts.
  await hooks.tool(computer.$, 'browser_text', { tabId: ids[0] })
  await hooks.tool(computer.$, 'browser_keep_tab', { tabId: ids[2] })
  const over = (await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/more' })).result!
  expect(over).toContain(`Closed Claude's least recently used tab ${ids[1]} in Work to stay within ${TABS_MAX} Claude tabs per profile.`)
  expect(work.calls.filter(c => c.method === 'tabs.close').map(c => c.params.tabId)).toEqual([ids[1]])
})

test("browser_close_tab closes any tab but one the person is using; browser_focus_tab brings it to the front", async () => {
  const { hooks, work, home, computer } = await twoProfiles(['Allow example.net'])
  await hooks.tool(computer.$, 'browser_tabs')
  expect((await hooks.tool(computer.$, 'browser_focus_tab', { tabId: 8 })).result).toBe('Tab 8 is in front in its window in Home.')
  expect(home.calls.filter(c => c.method === 'tabs.focus').map(c => c.params)).toEqual([{ tabId: 7 }])
  expect((await hooks.tool(computer.$, 'browser_close_tab', { tabId: 7 })).result).toBe('Closed the person\'s tab 7 ("Mail").')
  expect(work.calls.filter(c => c.method === 'tabs.close').map(c => c.params)).toEqual([{ tabId: 7 }])
  // The person is typing in Home's Cart tab: it stays theirs.
  home.cdp = () => { throw { code: 'not-allowed', message: 'the person is using this tab; Claude waits until they hand it back' } }
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 12 })).deny).toContain('The person is using tab 12')
  expect((await hooks.tool(computer.$, 'browser_close_tab', { tabId: 12 })).deny).toBe('The person is using tab 12 themselves. Leave it to them.')
  home.tabs = home.tabs.filter(tab => tab.tabId !== 12)
  expect((await hooks.tool(computer.$, 'browser_focus_tab', { tabId: 12 })).deny).toBe('There is no tab 12 any more. Call browser_tabs.')
})

test("what a page sends is asked about and answered in the profile that holds it, though both count their holds alike", async () => {
  const { hooks, work, home, computer } = await twoProfiles(['Allow for this session', 'Let it go'])
  work.careful = careful()
  home.careful = careful()
  const held = [{ holdId: 'h1', method: 'POST', url: 'https://shop.example.net/save', kind: 'form' }]
  for (const host of [work, home]) {
    host.methods = {
      'fetch.held': () => ({ held }),
      'fetch.decide': params => ({ outcomes: Object.fromEntries((params.holdIds as string[]).map(id => [id, 'sent'])) }),
    }
  }
  await hooks.tool(computer.$, 'browser_tabs')
  const typed = (await hooks.tool(computer.$, 'browser_act', { tabId: 12, action: 'key', key: 'Enter' })).result!
  expect(typed).toContain('The page sent POST shop.example.net/save after the person let it go.')
  expect(home.calls.filter(c => c.method === 'fetch.decide').map(c => c.params)).toEqual([{ holdIds: ['h1'], allow: true }])
  expect(work.calls.filter(c => c.method === 'fetch.decide')).toEqual([])
})

test('parallel steps: one tab keeps its order, other tabs run alongside; parallel first steps ask one question each', async () => {
  const state = newState()
  const order: string[] = []
  let releaseFirst!: () => void
  const first = inTabOrder(state, 1, async () => { order.push('1a start'); await new Promise<void>(r => { releaseFirst = r }); order.push('1a end') })
  const second = inTabOrder(state, 1, async () => { order.push('1b') })
  const other = inTabOrder(state, 2, async () => { order.push('2') })
  await other
  expect(order).toEqual(['1a start', '2'])
  releaseFirst()
  await Promise.all([first, second])
  expect(order).toEqual(['1a start', '2', '1a end', '1b'])
  // A failed step does not hold up the next on its tab.
  await inTabOrder(state, 3, async () => { throw new Error('no') }).catch(() => {})
  expect(await inTabOrder(state, 3, async () => 'ran')).toBe('ran')
  expect(state.queues.size).toBe(0)

  const hooks = browserHooks(installBrowser)
  const work = profileHost('Work', [7, 8, 9].map(tabId => ({ tabId, url: `https://example.com/${tabId}`, title: `Page ${tabId}` })))
  work.careful = careful()
  const computer = fakeComputer({ version: V, hosts: [work], answers: ['Allow for this session'] })
  await hooks.start(computer.$)
  const texts = await Promise.all([7, 8, 9].map(tabId => hooks.tool(computer.$, 'browser_text', { tabId })))
  expect(texts.map(t => t.result)).toEqual(['Text of Work', 'Text of Work', 'Text of Work'])
  expect(computer.asked.map(a => a.question)).toEqual(['Claude wants to use your tab “Page 7” on example.com. Allow example.com?'])
})

test('tab ids: Chrome\'s own unless another profile took it; held ids carry their profile; profiles by whole name, email or label', () => {
  const state = newState()
  expect(tabIdFor(state, 'work', 7)).toBe(7)
  expect(tabIdFor(state, 'home', 7)).toBe(8)
  expect(tabIdFor(state, 'home', 8)).toBe(9)
  expect(tabIdFor(state, 'work', 7)).toBe(7)
  expect([...state.tabs]).toEqual([[7, { instanceId: 'work', chromeTabId: 7 }], [8, { instanceId: 'home', chromeTabId: 7 }], [9, { instanceId: 'home', chromeTabId: 8 }]])
  expect([...holdIdsByProfile([holdIdFor('work', 'h1'), holdIdFor('home', 'h1'), holdIdFor('home', 'h2'), 'stray'])])
    .toEqual([['work', ['h1']], ['home', ['h1', 'h2']]])
  const work = fakeHost(1, 'Work', { email: 'me@work.example' })
  const twins = [fakeHost(2, 'Person'), fakeHost(3, 'Person')]
  const profile = (host: FakeHost) => ({ ...host, browser: 'chrome', startedAt: 0, file: '' })
  const ports = (found: { port: number }[]) => found.map(p => p.port)
  expect(ports(profilesNamed([profile(work)], ' WORK '))).toEqual([1])
  expect(ports(profilesNamed([profile(work)], 'Me@Work.Example'))).toEqual([1])
  // Whole names only: naming a profile picks it, so part of one does not.
  expect(ports(profilesNamed([profile(work)], 'me'))).toEqual([])
  expect(ports(profilesNamed([profile(work)], 'Wor'))).toEqual([])
  expect(ports(profilesNamed([profile(work)], '  '))).toEqual([])
  expect(ports(profilesNamed(twins.map(profile), 'Person'))).toEqual([2, 3])
  expect(ports(profilesNamed(twins.map(profile), 'Person (chrome) 2'))).toEqual([3])
})
