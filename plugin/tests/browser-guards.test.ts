import { expect, test } from 'claude-code/testing'
import { pressRisk } from '../src/browser/act'
import { installBrowser } from '../src/browser/index'
import { OLDER_CONNECT_TEXT } from '../src/browser/refresh'
import { secretPathReason } from '../src/browser/upload'
import { mirroredQuestion } from '../src/mirror/asks'
import { browserHooks, fakeComputer, fakeHost, WAIT, type FakeHost } from './browser-fakes'

// Decisions before consequential browser steps (docs/chrome-link.md), and
// browser_fill, browser_upload and browser_batch, through the module's hooks.

const V = '2.1.335'
let nextPort = 7400

type Held = { holdId: string; method: string; url: string; kind: string }

/** A checkout page: a "Place order" button (node 41), an email field (42), a password field (43), a file field (44). */
function shopHost(held: Held[][] = []): FakeHost & { decided: { holdIds: string[]; allow: boolean }[] } {
  const decided: { holdIds: string[]; allow: boolean }[] = []
  const host = fakeHost(nextPort++, 'Work')
  host.tabs = [{ tabId: 9, url: 'https://shop.example/checkout', title: 'Checkout', openedByClaude: true, inGroup: true }]
  host.cdp = (method, params) => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: 'L1' } } }
    if (method === 'Accessibility.getFullAXTree') {
      return { nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Checkout' }, childIds: ['2', '3', '4', '5'] },
        { nodeId: '2', parentId: '1', role: { value: 'button' }, name: { value: 'Place order' }, backendDOMNodeId: 41 },
        { nodeId: '3', parentId: '1', role: { value: 'textbox' }, name: { value: 'Email' }, backendDOMNodeId: 42 },
        { nodeId: '4', parentId: '1', role: { value: 'textbox' }, name: { value: 'Password' }, backendDOMNodeId: 43 },
        { nodeId: '5', parentId: '1', role: { value: 'button' }, name: { value: 'Choose file' }, backendDOMNodeId: 44 },
      ] }
    }
    if (method === 'DOM.getBoxModel') return { model: { content: [0, 0, 20, 0, 20, 10, 0, 10] } }
    if (method === 'DOM.describeNode') {
      const types: Record<number, string> = { 41: 'submit', 42: 'email', 43: 'password', 44: 'file' }
      return { node: { nodeName: params.backendNodeId === 41 ? 'BUTTON' : 'INPUT', attributes: ['type', types[params.backendNodeId as number] ?? 'text'] } }
    }
    return {}
  }
  host.methods = {
    'fetch.held': () => ({ held: held.shift() ?? [] }),
    'fetch.decide': params => {
      decided.push(params as { holdIds: string[]; allow: boolean })
      return { outcomes: Object.fromEntries((params.holdIds as string[]).map(id => [id, params.allow ? 'sent' : 'blocked'])) }
    },
  }
  return Object.assign(host, { decided })
}

const order: Held = { holdId: 'h1', method: 'POST', url: 'https://shop.example/order?card=4111', kind: 'request' }
const tracker: Held = { holdId: 'h2', method: 'POST', url: 'https://ads.example/convert', kind: 'request' }

/** A session on the shop's tab in Careful mode, its page read, with the person's answers to come after the profile and site questions. */
async function onShop(host: FakeHost, answers: string[], extra: Parameters<typeof fakeComputer>[0] = {}) {
  const hooks = browserHooks(installBrowser)
  host.careful ??= { on: true, sites: [], actions: [] }
  const computer = fakeComputer({ version: V, hosts: [host], answers: ['Allow for this session', ...answers], ...extra })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_read', { tabId: 9 })
  computer.asked.splice(0)
  return { hooks, computer, tool: (name: string, input: Record<string, unknown>) => hooks.tool(computer.$, name, input) }
}

const pressed = (host: FakeHost) => host.calls.some(c => c.params.method === 'Input.dispatchMouseEvent' && (c.params.params as { type?: string }).type === 'mousePressed')
const button = (name: string) => ({ nodes: [{ role: 'button', name }] })

test('a press is risky only on a button, link or menu item, by its own label in English or Vietnamese, whole words only, or by being a submit button', () => {
  expect(pressRisk(button('Place order'))).toBe('pay')
  expect(pressRisk(button('Thanh toán ngay'))).toBe('pay')
  expect(pressRisk(button('Change password'))).toBe('security')
  expect(pressRisk(button('Turn on 2FA'))).toBe('security')
  expect(pressRisk({ nodes: [{ role: 'link', name: 'Delete account' }] })).toBe('security')
  expect(pressRisk(button('Xóa bài viết'))).toBe('delete')
  expect(pressRisk(button('Post'))).toBe('send')
  expect(pressRisk(button('Gửi email này'))).toBe('send')
  expect(pressRisk({ nodes: [{ role: 'menuitem', name: 'Share with team' }] })).toBe('share')
  expect(pressRisk(button('Unsubscribe'))).toBe('submit')
  // An icon's span has no role worth pressing: its button's, one level up, counts by its own name.
  expect(pressRisk({ nodes: [{ role: 'image' }, { role: 'button', name: 'Delete' }] })).toBe('delete')
  expect(pressRisk({ nodes: [{ role: 'button', name: 'Next' }], nodeName: 'BUTTON', type: 'submit' })).toBe('submit')
  expect(pressRisk({ nodes: [{ name: 'Go' }], nodeName: 'INPUT', type: 'image' })).toBe('submit')
  for (const name of ['Posts', 'Sender details', 'Payment methods help', 'Continue', 'Next', 'Search']) expect(pressRisk(button(name)), name).toBeUndefined()
  expect(pressRisk({ nodes: [{ role: 'button', name: 'Open menu' }], nodeName: 'BUTTON' })).toBeUndefined()
  // A field is never risky, whatever its label says: the To field of a mail page is labelled "Gửi" (Send) in Vietnamese.
  for (const role of ['combobox', 'textbox', 'searchbox']) {
    expect(pressRisk({ nodes: [{ role, name: 'Gửi' }, { role: 'button', name: 'Send' }] }), role).toBeUndefined()
    expect(pressRisk({ nodes: [{ role, name: 'Send' }] }), role).toBeUndefined()
  }
  expect(pressRisk({ nodes: [{ role: 'generic', name: 'Send' }], nodeName: 'DIV', isEditable: true })).toBeUndefined()
  // Text that is not a button, link or menu item is not a press of one.
  expect(pressRisk({ nodes: [{ role: 'StaticText', name: 'Send' }, { role: 'paragraph' }] })).toBeUndefined()
})

test('a payment click asks first, always, with no remember option; Not now clicks nothing, and a yes lets what it sends to the same site go without a second question', async () => {
  const host = shopHost([[order, tracker]])
  const { computer, tool } = await onShop(host, ['Not now', 'Allow this click', 'Let it go'])
  const refused = await tool('browser_act', { tabId: 9, action: 'click', ref: 'e1' })
  expect(refused.deny).toBe('The person did not allow clicking “Place order”. Ask them what to do instead.')
  expect(pressed(host)).toBe(false)
  const done = await tool('browser_act', { tabId: 9, action: 'click', ref: 'e1' })
  expect(computer.asked.map(a => a.question)).toEqual([
    'Claude wants to click “Place order” on shop.example, which looks like it buys or pays. Allow this click?',
    'Claude wants to click “Place order” on shop.example, which looks like it buys or pays. Allow this click?',
    // The tracker is on another site: its own question. Host and path only, never the query.
    'After Claude clicked “Place order” on shop.example, the page wants to send POST ads.example/convert. Let it go?',
  ])
  expect(computer.asked[0]!.options).toEqual(['Allow this click', 'Not now'])
  expect(host.decided).toEqual([{ holdIds: ['h1'], allow: true }, { holdIds: ['h2'], allow: true }])
  expect(done.result).toBe('Clicked at 10,5. (tab 9) The page sent POST shop.example/order with the step the person allowed. ' +
    'The page sent POST ads.example/convert after the person let it go.')
  // A payment press is sent as a risky step: the extension holds everything the page sends after it.
  expect(host.calls.filter(c => c.params.method === 'Input.dispatchMouseEvent').every(c => c.params.step === undefined)).toBe(true)
})

test('a form the page submits after a plain step is held until the person lets it go; a block fails it and Claude hears why', async () => {
  const form: Held = { ...order, kind: 'form' }
  const host = shopHost([[form], [form], [form]])
  const { computer, tool } = await onShop(host, ['Let it go', 'Block it', 'Use the other card'])
  const key = { tabId: 9, action: 'key', key: 'Enter' }
  expect((await tool('browser_act', key)).result).toBe('Pressed Enter. (tab 9) The page sent POST shop.example/order after the person let it go.')
  // Enter is an ordinary step: the extension holds only a form, an upload or a download after it.
  expect(host.calls.filter(c => c.params.method === 'Input.dispatchKeyEvent').every(c => c.params.step === 'ordinary')).toBe(true)
  expect((await tool('browser_act', key)).deny).toBe('The person blocked what the page wanted to send after Claude pressed Enter: POST shop.example/order. ' +
    'Afar failed the request, so the page may show an error. Ask the person what to do instead.')
  expect((await tool('browser_act', key)).deny).toContain('The person blocked it and said: "Use the other card". Afar blocked')
  expect(host.decided.map(d => d.allow)).toEqual([true, false, false])
  expect(computer.asked[0]!.question).toBe('After Claude pressed Enter on shop.example, the page wants to submit a form: POST shop.example/order. Let it go?')
  expect(computer.asked[0]!.options).toEqual(['Let it go', 'Block it'])
})

test('nobody there, or no answer in time, blocks the held request; a step that sends nothing asks nothing', async () => {
  const away = shopHost([[], [order]])
  const first = await onShop(away, [])
  expect((await first.tool('browser_act', { tabId: 9, action: 'scroll' })).result).toBe('Scrolled down 300 px. (tab 9)')
  expect(first.computer.asked).toEqual([])
  expect((await first.tool('browser_act', { tabId: 9, action: 'key', key: 'Enter' })).deny).toContain('The person was not there to answer, so Afar blocked')
  expect(away.decided).toEqual([{ holdIds: ['h1'], allow: false }])

  const slow = shopHost([[{ ...order, kind: 'download', url: 'https://shop.example/invoice.pdf' }]])
  const second = await onShop(slow, [WAIT], { sleepsAtOnce: true })
  const late = await second.tool('browser_act', { tabId: 9, action: 'key', key: 'Enter' })
  expect(second.computer.asked.at(-1)!.question).toBe('After Claude pressed Enter on shop.example, the page wants to download a file from shop.example/invoice.pdf. Let it go?')
  expect(late.deny).toBe('Nobody answered within two minutes, so Afar blocked what the page wanted to send after Claude pressed Enter: ' +
    'a download from shop.example/invoice.pdf. Afar failed the request, so the page may show an error. Ask the person what to do instead.')
  expect(slow.decided).toEqual([{ holdIds: ['h1'], allow: false }])
})

test('page script and DevTools steps have what they set off asked about too', async () => {
  const host = shopHost([[order]])
  const { tool } = await onShop(host, ['Block it'])
  const ran = await tool('browser_cdp', { tabId: 9, method: 'Input.dispatchKeyEvent', params: { type: 'keyDown', key: 'Enter' } })
  expect(ran.deny).toContain('after Claude sent Input.dispatchKeyEvent: POST shop.example/order')
  expect(host.decided).toEqual([{ holdIds: ['h1'], allow: false }])
})

test('fill checks every field before typing any: a password field refuses the whole fill; otherwise each value replaces the text', async () => {
  const host = shopHost()
  const { tool } = await onShop(host, [])
  const refused = await tool('browser_fill', { tabId: 9, fields: [{ ref: 'e2', value: 'me@example.com' }, { ref: 'e3', value: 'hunter2' }] })
  expect(refused.deny).toContain('Field e3: Careful mode is on in this Chrome profile, so Afar does not type into a password, one-time code or card number field')
  expect(host.calls.some(c => c.params.method === 'Input.insertText')).toBe(false)
  const filled = await tool('browser_fill', { tabId: 9, fields: [{ ref: 'e2', value: 'me@example.com' }] })
  expect(filled.result).toBe('Filled 1 field: “Email” (tab 9).')
  const sent = host.calls.filter(c => c.method === 'cdp.send').map(c => c.params.method).slice(-5)
  expect(sent).toEqual(['DOM.focus', 'DOM.getDocument', 'Input.dispatchKeyEvent', 'Input.dispatchKeyEvent', 'Input.insertText'])
  expect((await tool('browser_fill', { tabId: 9, fields: [] })).deny).toBe('Give fields: 1 to 20 of { ref, value }.')
})

test('upload refuses secret files before asking, needs a file that exists, and asks on the computer naming the path', async () => {
  const host = shopHost()
  host.methods!['files.attach'] = () => ({})
  const { computer, tool } = await onShop(host, ['Upload it'])
  const file = 'C:\\work\\shop\\photo.png'
  await computer.$.fs.write(file, 'PNGDATA')
  for (const path of ['C:\\work\\shop\\.env', 'C:\\Users\\someone\\.ssh\\id_ed25519', 'C:\\keys\\server.pem', 'photo.png', 'C:\\work\\..\\Users\\x.txt']) {
    expect((await tool('browser_upload', { tabId: 9, ref: 'e4', path })).deny, path).toBeDefined()
  }
  expect((await tool('browser_upload', { tabId: 9, ref: 'e4', path: 'C:\\work\\shop\\missing.png' })).deny).toBe('There is no file at C:\\work\\shop\\missing.png.')
  expect(computer.asked).toEqual([])
  expect(host.calls.some(c => c.method === 'files.attach')).toBe(false)
  const done = await tool('browser_upload', { tabId: 9, ref: 'e4', path: file })
  expect(computer.asked.map(a => a.question)).toEqual([`Claude wants to upload ${file} (7 bytes) to shop.example. Allow this upload?`])
  expect(done.result).toBe(`Attached ${file} to the file field (tab 9).`)
  expect(host.calls.find(c => c.method === 'files.attach')!.params).toEqual({ tabId: 9, backendNodeId: 44, path: file, sessionId: 'session-1' })
})

test('upload checks, names and attaches the path the file resolves to', async () => {
  const host = shopHost()
  host.methods!['files.attach'] = () => ({})
  const { computer, tool } = await onShop(host, ['Upload it'])
  // A folder link into .kube is refused by where it lands.
  await computer.$.fs.write('C:\\work\\cfg\\config', 'K')
  computer.realPaths.set('C:\\work\\cfg\\config', 'C:\\Users\\me\\.kube\\config')
  expect((await tool('browser_upload', { tabId: 9, ref: 'e4', path: 'C:\\work\\cfg\\config' })).deny).toBe('That folder holds keys, sign-ins or browser data, so Afar never uploads from it.')
  // A short name that resolves to an ordinary long path is asked about and attached by the long path.
  await computer.$.fs.write('C:\\work\\photo.png', 'PNG')
  computer.realPaths.set('C:\\work\\photo.png', '\\\\?\\C:\\work\\Photos 2026\\photo.png')
  const done = await tool('browser_upload', { tabId: 9, ref: 'e4', path: 'C:\\work\\photo.png' })
  expect(computer.asked.map(a => a.question)).toEqual(['Claude wants to upload C:\\work\\Photos 2026\\photo.png (3 bytes) to shop.example. Allow this upload?'])
  expect(done.result).toBe('Attached C:\\work\\Photos 2026\\photo.png to the file field (tab 9).')
  expect(host.calls.find(c => c.method === 'files.attach')!.params).toMatchObject({ path: 'C:\\work\\Photos 2026\\photo.png' })
  // A short name the computer did not expand is refused rather than guessed at.
  await computer.$.fs.write('C:\\work\\a.txt', 'A')
  computer.realPaths.set('C:\\work\\a.txt', 'C:\\Users\\me\\KUBE~1\\config')
  expect((await tool('browser_upload', { tabId: 9, ref: 'e4', path: 'C:\\work\\a.txt' })).deny).toBe('Give the file path with full names, not short 8.3 names like PROGRA~1.')
})

test('the upload question is the computer\'s to answer, and a profile without file access hands the upload to the person', async () => {
  const host = shopHost()
  host.methods!['files.attach'] = () => { throw { code: 'no-file-access', message: 'Uploads need "Allow access to file URLs"' } }
  const { computer, tool } = await onShop(host, [WAIT])
  const file = 'C:\\work\\shop\\photo.png'
  await computer.$.fs.write(file, 'PNG')
  void tool('browser_upload', { tabId: 9, ref: 'e4', path: file })
  for (let i = 0; i < 2000; i++) await Promise.resolve()
  const question = computer.asked.at(-1)!
  const asked = mirroredQuestion({ questions: [{ question: question.question, header: 'Upload', options: question.options.map(label => ({ label })), multiSelect: false }] })
  expect(asked?.phone).toBe('show')

  const second = await onShop(shopHost(), ['Upload it'])
  second.computer.files.set(file, 'PNG')
  const hostless = [...second.computer.hosts.values()][0]!
  hostless.methods!['files.attach'] = () => { throw { code: 'no-file-access', message: 'Uploads need "Allow access to file URLs"' } }
  expect((await second.tool('browser_upload', { tabId: 9, ref: 'e4', path: file })).deny)
    .toBe('Uploads need "Allow access to file URLs". Until then, tell the person which file to attach and let them do it.')
})

test('a deny rule refuses an upload before anything is checked or asked', async () => {
  const host = shopHost()
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], verdicts: { mcp__afar__browser_upload: { decision: 'deny', reason: 'Denied by a permission rule.' } } })
  await hooks.start(computer.$)
  expect(await hooks.tool(computer.$, 'browser_upload', { tabId: 9, ref: 'e4', path: 'C:\\work\\a.png' })).toEqual({ deny: 'Denied by a permission rule.' })
  expect(host.calls).toEqual([])
  expect(computer.asked).toEqual([])
})

test('batch runs its steps in order, stops at the first error, and stops after a step that needed a decision', async () => {
  const host = shopHost([[], [order]])
  const { tool } = await onShop(host, ['Let it go'])
  const failed = await tool('browser_batch', { tabId: 9, steps: [
    { action: 'type', ref: 'e2', text: 'me@example.com' }, { action: 'click', ref: 'e99' }, { action: 'key', key: 'Enter' },
  ] })
  expect(failed.deny).toBe('1. Typed 14 characters. (tab 9)\nStep 2 failed: No ref e99 in the last read of tab 9. Call browser_read. Step 3 did not run.')
  const stopped = await tool('browser_batch', { tabId: 9, steps: [
    { action: 'key', key: 'Enter' }, { action: 'scroll' }, { action: 'scroll' },
  ] })
  expect(stopped.result).toBe('1. Pressed Enter. (tab 9) The page sent POST shop.example/order after the person let it go.\n' +
    "Stopped after step 1: it needed the person's decision. Look at the page before going on. Steps 2 to 3 did not run.")
  expect((await tool('browser_batch', { tabId: 9, steps: [] })).deny).toBe('Give steps: 1 to 10 actions.')
})

test('the same secret paths are refused as the extension refuses them', () => {
  for (const path of ['/home/me/proj/.env.local', '/home/me/.aws/credentials', 'C:\\Users\\me\\AppData\\Local\\Afar\\chrome\\a.json',
    'C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cookies',
    // Names Windows opens as a secret file: short 8.3 names, trailing dots and spaces, data streams, any case.
    'C:\\Users\\me\\KUBE~1\\config', 'C:\\proj\\ENV~1', 'C:\\proj\\id_rsa.', 'C:\\proj\\id_rsa ', 'C:\\Users\\me\\.kube.\\config',
    'C:\\Users\\me\\.KUBE \\config', 'C:\\proj\\.env::$DATA', 'C:\\proj\\id_rsa::$DATA', 'C:\\proj\\.ENV', 'C:\\proj\\.. \\x.txt']) {
    expect(secretPathReason(path), path).toBeDefined()
  }
  expect(secretPathReason('/home/me/report.pdf')).toBeUndefined()
})

/**
 * The person's own Yahoo Mail tab, composing in Vietnamese: the To field is a
 * combobox labelled "Gửi" (Send), the body an editable area, and the Send
 * button "Gửi email này". Nothing is held after a step (`held` empty).
 */
function mailHost(held: Held[][] = []): FakeHost {
  const host = fakeHost(nextPort++, 'Work')
  host.tabs = [{ tabId: 5, url: 'https://mail.yahoo.com/d/compose/1', title: 'Yahoo Mail', active: true }]
  const ax = [
    { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Yahoo Mail' }, childIds: ['2', '3', '4'] },
    { nodeId: '2', parentId: '1', role: { value: 'combobox' }, name: { value: 'Gửi' }, backendDOMNodeId: 51 },
    { nodeId: '3', parentId: '1', role: { value: 'textbox' }, name: { value: 'Nội dung thư' }, backendDOMNodeId: 52 },
    { nodeId: '4', parentId: '1', role: { value: 'button' }, name: { value: 'Gửi email này' }, backendDOMNodeId: 53 },
  ]
  host.cdp = (method, params) => {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { loaderId: 'M1' } } }
    if (method === 'Accessibility.getFullAXTree') return { nodes: ax }
    if (method === 'Accessibility.getPartialAXTree') return { nodes: ax.filter(n => n.backendDOMNodeId === params.backendNodeId || n.nodeId === '1') }
    if (method === 'DOM.getBoxModel') return { model: { content: [0, 0, 20, 0, 20, 10, 0, 10] } }
    if (method === 'DOM.describeNode') {
      const nodes: Record<number, { nodeName: string; attributes: string[] }> = {
        51: { nodeName: 'INPUT', attributes: ['type', 'text', 'role', 'combobox'] },
        52: { nodeName: 'DIV', attributes: ['contenteditable', 'true'] },
        53: { nodeName: 'BUTTON', attributes: [] },
      }
      return { node: nodes[params.backendNodeId as number] ?? {} }
    }
    return {}
  }
  host.methods = { 'fetch.held': () => ({ held: held.shift() ?? [] }) }
  return host
}

/** "Write an email in my open Yahoo tab and send it", step by step as Claude takes it. */
async function writeAndSend(tool: (name: string, input: Record<string, unknown>) => Promise<{ result?: string; deny?: string }>) {
  expect((await tool('browser_read', { tabId: 5 })).result).toContain('combobox "Gửi"')
  expect((await tool('browser_act', { tabId: 5, action: 'click', ref: 'e1' })).result).toContain('Clicked')
  expect((await tool('browser_act', { tabId: 5, action: 'type', ref: 'e1', text: 'friend@example.com' })).result).toContain('Typed')
  expect((await tool('browser_act', { tabId: 5, action: 'key', key: 'Enter' })).result).toContain('Pressed Enter')
  expect((await tool('browser_fill', { tabId: 5, fields: [{ ref: 'e2', value: 'Hello' }] })).result).toContain('Filled 1 field')
  return tool('browser_act', { tabId: 5, action: 'click', ref: 'e3' })
}

test('by default Claude decides: writing and sending an email in the person\'s tab asks nothing, its one profile used with no question', async () => {
  const host = mailHost()
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers: [] })
  await hooks.start(computer.$)
  const tool = (name: string, input: Record<string, unknown>) => hooks.tool(computer.$, name, input)
  expect((await writeAndSend(tool)).result).toBe('Clicked at 10,5. (tab 5)')
  expect(computer.asked.map(a => a.question)).toEqual([])
  // Nothing is held, so nothing is asked of the extension either.
  expect(host.calls.filter(c => c.method === 'fetch.held')).toEqual([])
  // The next session on this computer: no question either.
  await hooks.start(computer.$)
  expect((await writeAndSend(tool)).result).toBe('Clicked at 10,5. (tab 5)')
  expect(computer.asked).toHaveLength(0)
})

test('in Careful mode a first-time send asks twice, the site and the Send button, each with Always allow; remembered, nothing is asked', async () => {
  const host = mailHost()
  host.careful = { on: true, sites: [], actions: [] }
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers: ['Always allow yahoo.com', 'Always allow sending on mail.yahoo.com'] })
  await hooks.start(computer.$)
  const tool = (name: string, input: Record<string, unknown>) => hooks.tool(computer.$, name, input)
  expect((await writeAndSend(tool)).result).toBe('Clicked at 10,5. (tab 5)')
  expect(computer.asked.map(a => [a.question, a.options])).toEqual([
    ['Claude wants to use your tab “Yahoo Mail” on mail.yahoo.com. Allow yahoo.com?', ['Allow for this session', 'Always allow yahoo.com', 'Not now']],
    ['Claude wants to click “Gửi email này” on mail.yahoo.com, which looks like it sends or posts something. Allow this click?',
      ['Allow this click', 'Always allow sending on mail.yahoo.com', 'Not now']],
  ])
  expect(host.careful).toEqual({ on: true, sites: ['yahoo.com'], actions: [{ kind: 'send', host: 'mail.yahoo.com' }] })
  // Typing, Enter, the fill and the allowed Send press are ordinary steps: the extension holds only a form, an upload or a download.
  const steps = host.calls.filter(c => c.method === 'cdp.send' && String(c.params.method).startsWith('Input.'))
  expect(steps.every(c => c.params.step === 'ordinary')).toBe(true)
  // After ordinary steps a short settle, never the quiet window.
  expect(host.calls.filter(c => c.method === 'fetch.held').map(c => c.params.waitMs)).toEqual([300, 300, 300, 300, 300])

  await hooks.start(computer.$)
  expect((await writeAndSend(tool)).result).toBe('Clicked at 10,5. (tab 5)')
  expect(computer.asked).toHaveLength(2)
  expect((await hooks.command(computer.$, 'chrome status')).text).toContain('Always allowed in Work: yahoo.com, sending on mail.yahoo.com.')
})

test('in Careful mode a payment or an account-security click always asks, whatever is remembered', async () => {
  const host = shopHost()
  host.careful = { on: true, sites: ['shop.example'], actions: [{ kind: 'pay', host: 'shop.example' }] }
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers: ['Allow this click', 'Allow this click'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_read', { tabId: 9 })
  for (let i = 0; i < 2; i++) expect((await hooks.tool(computer.$, 'browser_act', { tabId: 9, action: 'click', ref: 'e1' })).result).toBe('Clicked at 10,5. (tab 9)')
  // The site was remembered, so only the clicks asked, each time, with no Always allow.
  expect(computer.asked.map(a => a.options)).toEqual([['Allow this click', 'Not now'], ['Allow this click', 'Not now']])
  // A payment waits for the page to go quiet, so what it sends is all asked about.
  expect(host.calls.filter(c => c.method === 'fetch.held').map(c => c.params.waitMs)).toEqual([11_000, 11_000])
})

test('an extension older than Afar refuses every step with one clear line, sending the person to /afar chrome connect when Afar has no setup to update', async () => {
  const host = mailHost()
  host.methods!['careful.get'] = () => { throw { code: 'unknown-method', message: 'no method careful.get' } }
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [host], answers: [] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_read', { tabId: 5 })
  expect((await hooks.tool(computer.$, 'browser_act', { tabId: 5, action: 'click', ref: 'e3' })).deny).toBe(OLDER_CONNECT_TEXT)
})
