import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { CHOICES, firstWays } from '../src/own-relay/flow'
import { KEEP_OFFER } from '../src/ui/devices-pane'
import { ANOTHER_WAY, FIRST_QUESTION, HOME_NEEDS, QUICK_FOR_NOW, QUICK_INSTEAD, SWITCH_LATER, WAYS } from '../src/ui/first-pane'
import { LINK_COPIED, LINK_HEADING, LINK_SELECT, qrPlace, QR_NEEDS_ROOM, QR_NEEDS_WINDOW, SCAN_HEADING } from '../src/ui/pair-pane'
import { openPane } from '../src/ui/open-pane'
import { qrRaster } from '../src/ui/qr'

// Mounted panes render through the engine. On 2.1.287 a cold mount under load can take most of the default 5 s.
const PANE_TIMEOUT = { timeoutMs: 20_000 }

const PANE = {
  plugin: 'afar',
  component: 'Pane',
  requestId: 'afar-pair',
  props: {
    title: 'Afar',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const NOW = 1_800_000_000_000

const SCAN = {
  step: 'scan',
  url: 'https://app.example.dev/#t=demo',
  expiresAt: NOW + 120_000,
  computer: 'DEV-LAPTOP',
  fingerprint: '7F3A 91C2 0B4E',
}

const CODE = { step: 'code', phone: 'iPhone · Safari', expiresAt: NOW + 90_000, triesLeft: 2, isWrong: true }

type TestBodyFn = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type On = Parameters<TestBodyFn>[1]

type Seed = {
  pair?: object; tab?: string; phones?: object[]; ask?: object; note?: object; relay?: object; first?: object; privacy?: object; copied?: object; keep?: object
}

function seed(on: On, pair: object, more: Omit<Seed, 'pair'> = {}) {
  const state = { pair, tab: 'pair', phones: [], ask: { kind: 'none' }, note: { kind: 'none' }, ...more }
  on('state.get', (_, e) => {
    const key = (e as { key?: string; ref?: { key?: string } }).ref?.key ?? (e as { key?: string }).key
    // Shaped values are stored as { shape, value } under the atom's tag.
    if (key === 'pair') return { value: { value: { shape: 'pair-1', value: state.pair }, version: 1 } }
    if (key === 'phones') return { value: { value: { shape: 'phones-2', value: state.phones }, version: 1 } }
    if (key === 'ask') return { value: { value: { shape: 'ask-1', value: state.ask }, version: 1 } }
    if (key === 'note') return { value: { value: { shape: 'note-1', value: state.note }, version: 1 } }
    if (key === 'tab') return { value: { value: state.tab, version: 1 } }
    if (key === 'relay' && 'relay' in state) return { value: { value: { shape: 'relay-3', value: state.relay }, version: 1 } }
    if (key === 'first' && 'first' in state) return { value: { value: { shape: 'first-1', value: state.first }, version: 1 } }
    if (key === 'privacy' && 'privacy' in state) return { value: { value: { shape: 'privacy-1', value: state.privacy }, version: 1 } }
    if (key === 'pairCopy' && 'copied' in state) return { value: { value: { shape: 'pair-copy-1', value: state.copied }, version: 1 } }
    if (key === 'keep' && 'keep' in state) return { value: { value: { shape: 'keep-1', value: state.keep }, version: 1 } }
    if (key === 'clock') return { value: { value: NOW, version: 1 } }
    return { value: { value: undefined, version: 1 } }
  })
}

const PHONES = [
  { deviceId: 'd1', label: 'Pixel 8 · Chrome', addedAt: NOW - 3 * 86_400_000, lastSeen: NOW - 5 * 60_000 },
  { deviceId: 'd2', label: 'iPhone · Safari', addedAt: NOW - 86_400_000 },
  { deviceId: 'd3', label: 'Galaxy · Chrome', addedAt: NOW - 86_400_000, lastSeen: NOW - 10_000, isConnected: true },
]

test('the Devices tab lists each phone as connected now, or with when it was last seen', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'devices', phones: PHONES })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = (await ui.findAll({ type: 'Text' })).map(node => node.text)
  for (const [label, status] of [
    ['Pixel 8 · Chrome', /^Not connected · seen 5 min ago · added /],
    ['iPhone · Safari', /^Not connected · not seen yet · added /],
    ['Galaxy · Chrome', /^Connected now · added /],
  ] as const) {
    const row = text.indexOf(label)
    expect(row).toBeGreaterThanOrEqual(0)
    expect(text[row + 1]).toMatch(status)
  }
  const buttons = (await ui.findAll({ type: 'Button' })).map(button => button.key)
  for (const key of ['revoke-d1', 'revoke-d2', 'revoke-d3', 'revoke-all', 'tab-devices']) expect(buttons).toContain(key)
  await ui.unmount()
})

test('a revoke asks once, in words, before it happens', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'devices', phones: PHONES, ask: { kind: 'one', deviceId: 'd1', label: 'Pixel 8 · Chrome' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Revoke Pixel 8/ }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /pair again with \/afar/ }))?.text).toBeTruthy()
  expect(await ui.find({ key: 'confirm' })).toBeTruthy()
  expect(await ui.find({ key: 'revoke-d1' })).toBeFalsy()
  await ui.unmount()
})

test('with no phone paired the Devices tab offers to pair one', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'devices', note: { kind: 'revoked', text: '2 phones removed.', isRelayLate: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /No phone is paired/ }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /2 phones removed/ }))?.text).toContain('next time Claude Code starts')
  expect(await ui.find({ key: 'revoke-all' })).toBeFalsy()
  await ui.unmount()
})

test('the scan step draws a QR and its whole link on every surface, the link as plain as the code', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Scan with your phone/ }))?.text).toBe(SCAN_HEADING)
    expect(SCAN_HEADING).toBe('Scan with your phone, or open this link on any device')
    // Shown before any Copy: the QR's own link, the same ticket.
    expect((await ui.find({ type: 'Text', text: SCAN.url }))?.text).toBe(SCAN.url)
    expect((await ui.find({ type: 'Text', text: /DEV-LAPTOP/ }))?.text).toContain('7F3A 91C2 0B4E')
    // The terminal draws the QR as a black-and-white cell grid (a Raster keyed "qr").
    if (surface === 'terminal') expect(await ui.find({ key: 'qr' })).toBeTruthy()
    await ui.unmount()
  }
})

// A pairing link as long as a real one: its QR code takes 35 rows and 69 columns.
const LONG = { ...SCAN, url: 'https://afar.example-tailnet.ts.net/#v=1&relay=https%3A%2F%2Fafar.example-tailnet.ts.net&room=' + 'ab'.repeat(16) +
  '&ticketId=' + 'T'.repeat(22) + '&secret=' + 's'.repeat(43) + '&fp=34C7+422A+0B0C&expiresAt=1796997634802&mk=' + 'k'.repeat(87) + '&cn=DEV-LAPTOP' }

/** A press answers before what it starts is done. */
const until = async (isDone: () => boolean) => { for (let i = 0; i < 5000 && !isDone(); i++) await Promise.resolve() }

/** The pane as a terminal seats it, with what the window is. */
const seated = (placement: 'inline' | 'full' | 'dock', bodyRows: number, bodyColumns = 97, isFullscreen = true) => ({
  ...PANE, surface: 'terminal' as const, props: { ...PANE.props, placement, bodyColumns, scroll: { offset: 0, bodyRows } },
  viewport: { columns: bodyColumns + 2, rows: 51, isFullscreen },
})

/** The keys of the buttons and the QR code as drawn, top to bottom. */
const drawnKeys = (tree: unknown): string[] => {
  const keys: string[] = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    const { type, props, children } = node as { type?: string; props?: { key?: string }; children?: unknown }
    const key = props?.key ?? (node as { key?: string }).key
    if ((type === 'Button' || type === 'Raster') && key) keys.push(key)
    walk(children)
  }
  walk(tree)
  return keys
}

test('a QR code the pane would cut is never drawn: its place takes what it needs, or a button, or a line', PANE_TIMEOUT, async ($, on) => {
  const { rows, columns } = qrRaster(LONG.url)
  expect([rows, columns]).toEqual([35, 69])
  // As two people had it on 2026-12-13: an inline pane of 15 rows, a third of a window of 51.
  expect(qrPlace(LONG.url, { rows: 15, columns: 97 })).toBe('none')
  // Docked beside the transcript it is tall enough, and too narrow.
  expect(qrPlace(LONG.url, { rows: 49, columns: 49 })).toBe('none')
  expect(qrPlace(LONG.url, { rows: 41, columns: 69 })).toBe('under')
  expect(qrPlace(LONG.url, { rows: 40, columns: 69 })).toBe('first')
  expect(qrPlace(LONG.url, { rows: 36, columns: 69 })).toBe('first')
  expect(qrPlace(LONG.url, { rows: 35, columns: 69 })).toBe('none')
  expect(qrPlace(LONG.url, { rows: 49, columns: 97 }, true)).toBe('first')
  // Desktop, the editor and phones scroll a page.
  expect(qrPlace(LONG.url, undefined)).toBe('page')

  seed(on, LONG)
  const inline = await $.ui.mount(seated('inline', 15))
  expect(await inline.find({ key: 'qr' })).toBeFalsy()
  expect(await inline.find({ key: 'whole-window' })).toBeTruthy()
  expect(await inline.find({ type: 'Text', text: QR_NEEDS_WINDOW })).toBeTruthy()
  // The link stays, whole.
  expect(await inline.find({ type: 'Text', text: LINK_HEADING })).toBeTruthy()
  expect((await inline.find({ type: 'Text', text: LONG.url }))?.text).toBe(LONG.url)
  await inline.unmount()
  // The whole window is still too small, or (the main screen, as in tmux) the pane has all it can get.
  for (const small of [seated('full', 29), seated('inline', 25, 97, false)]) {
    const ui = await $.ui.mount(small)
    expect(await ui.find({ key: 'qr' })).toBeFalsy()
    expect(await ui.find({ key: 'whole-window' })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: QR_NEEDS_ROOM })).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: LONG.url }))?.text).toBe(LONG.url)
    await ui.unmount()
  }
})

test('in a terminal the buttons stand above the QR code, so the one that has the keys never scrolls it away', PANE_TIMEOUT, async ($, on) => {
  seed(on, LONG)
  for (const [rows, above] of [[49, ['tab-pair', 'tab-devices', 'tab-setup', 'tab-accounts', 'new', 'copy-link', 'cancel']],
    [37, ['new', 'copy-link', 'cancel']]] as const) {
    const ui = await $.ui.mount(seated('full', rows))
    const keys = drawnKeys(await ui.drawn())
    expect(keys.slice(0, keys.indexOf('qr'))).toEqual([...above])
    await ui.unmount()
  }
})

test('a press that leads to the QR code opens the pane again, for the rows it can fill', PANE_TIMEOUT, async ($, on) => {
  seed(on, LONG)
  const opened: object[] = []
  on('ui.open', (_, e) => { opened.push(e); return { value: { isPlaced: true } } })
  on('session.surface', () => ({ value: 'terminal' }))
  on('state.set', () => ({ value: { isSet: true, version: 2 } }))
  const ui = await $.ui.mount(seated('inline', 15))
  await ui.press({ key: 'whole-window' })
  await ui.press({ key: 'tab-pair' })
  await until(() => opened.length === 2)
  for (const open of opened) expect(open).toMatchObject({ id: PANE.requestId, focus: true, rows: 60 })
  await ui.unmount()
})

test('only a terminal is asked for its whole window, and only for a step with a QR code', async () => {
  const opened: { placement?: string; rows?: number }[] = []
  const host = (surface: string | null) => ({
    session: { surface: async () => surface }, ui: { open: async (pane: object) => { opened.push(pane); return { isPlaced: true } } },
  }) as unknown as EngineInterface
  await openPane(host('terminal'), 'whole-window')
  await openPane(host('terminal'))
  for (const surface of ['desktop', 'vscode', null]) await openPane(host(surface), 'whole-window')
  expect(opened.map(pane => pane.placement)).toEqual(['full', undefined, undefined, undefined, undefined])
  expect(opened.every(pane => pane.rows === 60)).toBe(true)
  // A press is the person's only while its handler runs, so the open goes out with no wait before it.
  void openPane(host('desktop'), 'whole-window', 'terminal')
  expect(opened.at(-1)?.placement).toBe('full')
  expect(opened).toHaveLength(6)
})

test('the scan step offers Copy link, with no note about the link of an earlier code', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { copied: { url: 'https://app.example.dev/#t=older', isCopied: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'copy-link' }))?.props).toMatchObject({ hotkey: 'c' })
  expect(await ui.find({ type: 'Text', text: LINK_COPIED })).toBeFalsy()
  await ui.unmount()
})

test('once its link is copied, the scan step says where it goes and that the 6-digit code still follows', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { copied: { url: SCAN.url, isCopied: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Link copied/ }))?.text).toBe(LINK_COPIED)
  await ui.unmount()
})

test('where the surface could not copy, the scan step shows the link to select', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { copied: { url: SCAN.url, isCopied: false } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: LINK_SELECT }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: SCAN.url }))?.text).toBe(SCAN.url)
  await ui.unmount()
})

test('the code step asks for the code and counts tries', PANE_TIMEOUT, async ($, on) => {
  seed(on, CODE)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Type the code shown on/ }))?.text).toContain('iPhone')
  expect((await ui.find({ type: 'Text', text: /doesn't match/ }))?.text).toContain('2 tries left')
  await ui.unmount()
})

test('the first scan shows the Setup rows under the QR: the relay just chosen with a plain Change, no second offer', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Relay$/ }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: 'Shared, experimental' }))?.text).toBeTruthy()
  expect((await ui.find({ key: 'relay-change' }))?.props).toMatchObject({ plain: true })
  expect(await ui.find({ key: 'relay-own' })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /^Off · / }))?.text).toBeTruthy()
  expect(await ui.find({ key: 'keep-on' })).toBeTruthy()
  expect(await ui.find({ key: 'tab-setup' })).toBeTruthy()
  await ui.unmount()
})

test('the Setup tab shows an own relay, how full its day is, and what the last change did', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'setup', phones: PHONES,
    relay: { kind: 'own', host: 'relay.example.dev', level: 'busy', note: 'Afar now uses https://relay.example.dev.' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /relay\.example\.dev · busy today/ }))?.text).toBe('Your own · relay.example.dev · busy today')
  expect((await ui.find({ type: 'Text', text: /^Afar now uses/ }))?.text).toBeTruthy()
  expect(await ui.find({ key: 'relay-change' })).toBeTruthy()
  expect(await ui.find({ key: 'relay-own' })).toBeFalsy()
  await ui.unmount()
})

test('the Relay row offers Add a path, even where AFAR_RELAY_URL names the relay in use', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'setup', phones: PHONES, relay: { kind: 'env', host: '10.0.0.5:8788', level: 'ok' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: 'relay-add-path' }))?.props).toMatchObject({ plain: true })
  expect(await ui.find({ key: 'relay-change' })).toBeFalsy()
  await ui.unmount()
})

test('during a setup the Relay row offers no Add a path', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'setup', phones: PHONES, relay: { kind: 'env', host: '10.0.0.5:8788', level: 'ok', isAsking: true, progress: 'Checking…' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'relay-add-path' })).toBeFalsy()
  await ui.unmount()
})

test('while Afar sets up a relay, the row shows the step under way and no button', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { tab: 'setup', phones: PHONES,
    relay: { kind: 'shared', host: '', level: 'ok', isAsking: true, progress: 'Deploying your relay…', note: 'old' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Deploying your relay…' })).toBeTruthy()
  expect(await ui.find({ key: 'relay-own' })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: 'old' })).toBeFalsy()
  await ui.unmount()
})

test('while a setup waits on a Tailscale sign-in, the row shows the step in full, the page as a link and a QR code', PANE_TIMEOUT, async ($, on) => {
  const login = 'https://login.tailscale.com/a/abc123'
  seed(on, { step: 'idle' }, { tab: 'setup', phones: PHONES,
    relay: { kind: 'shared', host: '', level: 'ok', isAsking: true, progress: 'Sign in to Tailscale in your browser to publish your relay.', link: login } })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: 'Sign in to Tailscale in your browser to publish your relay.' })).toBeTruthy()
    expect((await ui.find({ type: 'Link' }))?.props).toMatchObject({ href: login })
    if (surface === 'terminal') expect(await ui.find({ key: 'relay-qr' })).toBeTruthy()
    else expect(await ui.find({ type: 'Svg' })).toBeTruthy()
    expect(await ui.find({ key: 'relay-own' })).toBeFalsy()
    await ui.unmount()
  }
})

test('after pairing on the shared relay, the Relay row offers a relay of your own as its primary action', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'done', phone: 'iPhone' }, { phones: PHONES })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: 'Shared, experimental' })).toBeTruthy()
  expect((await ui.find({ key: 'relay-own' }))?.props).toMatchObject({ variant: 'primary' })
  expect(await ui.find({ key: 'relay-change' })).toBeFalsy()
  await ui.unmount()
})

test('once a phone is paired the pane asks whether to keep this computer reachable, on any relay, with a key of its own', PANE_TIMEOUT, async ($, on) => {
seed(on, { step: 'done', phone: 'iPhone' }, { phones: PHONES, keep: { step: 'idle', isOn: false, isRunning: false },
    relay: { kind: 'own', host: 'afar.example.dev', level: 'ok' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: KEEP_OFFER })).toBeTruthy()
  const yes = await ui.find({ key: 'keep-offer' })
  expect(yes?.props).toMatchObject({ variant: 'primary', hotkey: 'y' })
  // An Enter left over from typing the code must not turn it on.
  expect(yes?.props.autoFocus).toBeFalsy()
  expect(await ui.find({ key: 'keep-on' })).toBeFalsy()
  await ui.unmount()
})

test('a computer already kept reachable is not asked again after pairing', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'done', phone: 'iPhone' }, { phones: PHONES, keep: { step: 'idle', isOn: true, isRunning: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: KEEP_OFFER })).toBeFalsy()
  expect(await ui.find({ key: 'keep-offer' })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: 'On · your devices reach this computer whenever it is on' })).toBeTruthy()
  await ui.unmount()
})

const WAYS_HERE = firstWays({ docker: true })
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

test('before the first QR the Pair tab asks how the phone reaches this computer: own relays first, Cloudflare recommended where the relay here waits on Tailscale, the shared relay last', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'choose', ways: WAYS_HERE } })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: FIRST_QUESTION }))?.text).toBe(FIRST_QUESTION)
    const ways = (await ui.findAll({ type: 'Button' })).filter(button => button.key?.startsWith('way-'))
    expect([surface, ways.map(button => button.text)]).toEqual([surface, [
      'Your own free Cloudflare relay (about 2 minutes)', 'On this computer, no server (Tailscale Funnel)', 'Docker here',
      'Your own server (an https address)', "Afar's shared relay (experimental)"]])
    expect(ways.map(button => button.props.hotkey)).toEqual(['1', '2', '3', '4', '5'])
    // One press: the person's own Cloudflare relay is the one marked, and the focus starts on it so Enter takes it.
    expect(ways[0]!.props).toMatchObject({ variant: 'primary', autoFocus: true })
    expect(ways.slice(1).some(button => button.props.autoFocus || button.props.variant)).toBe(false)
    expect(await ui.findAll({ type: 'Text', text: 'Recommended' })).toHaveLength(1)
    // The relay on this computer cannot work here yet (no Tailscale app, no built-in node), so its line says what it needs.
    for (const way of WAYS_HERE) expect(await ui.find({ type: 'Text', text: way === CHOICES.home ? HOME_NEEDS : WAYS[way]!.line })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: SWITCH_LATER })).toBeTruthy()
    // No QR before the choice.
    expect(await ui.find({ key: 'qr' })).toBeFalsy()
    expect(await ui.find({ type: 'Svg' })).toBeFalsy()
    await ui.unmount()
  }
})

test('where the relay on this computer can work here it comes first, recommended and focused, and the shared relay last', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'choose', ways: firstWays({ docker: false }, 'ready') } })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ways = (await ui.findAll({ type: 'Button' })).filter(button => button.key?.startsWith('way-'))
  expect(ways.map(button => button.key)).toEqual(['way-home', 'way-cloudflare', 'way-address', 'way-quick'])
  expect(ways[0]!.props).toMatchObject({ variant: 'primary', autoFocus: true, hotkey: '1' })
  expect(ways.slice(1).some(button => button.props.autoFocus || button.props.variant)).toBe(false)
  expect(await ui.findAll({ type: 'Text', text: 'Recommended' })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: WAYS[CHOICES.home]!.line })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: HOME_NEEDS })).toBeFalsy()
  await ui.unmount()
})

test('without afar-core for this computer the question never offers the relay here, so no press leads to a dead end', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'choose', ways: firstWays({ docker: false }, 'no-helper') } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const ways = (await ui.findAll({ type: 'Button' })).filter(button => button.key?.startsWith('way-'))
  expect(ways.map(button => button.key)).toEqual(['way-cloudflare', 'way-address', 'way-quick'])
  expect(ways[0]!.props).toMatchObject({ variant: 'primary', autoFocus: true })
  expect(await ui.find({ type: 'Text', text: HOME_NEEDS })).toBeFalsy()
  await ui.unmount()
})

test('without Docker the question leaves Docker out and keeps the order', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'choose', ways: firstWays({ docker: false }) } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const ways = (await ui.findAll({ type: 'Button' })).filter(button => button.key?.startsWith('way-'))
  expect(ways.map(button => button.key)).toEqual(['way-cloudflare', 'way-home', 'way-address', 'way-quick'])
  await ui.unmount()
})

test("a server's address is typed in the pane, with a way back", PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'address', ways: WAYS_HERE } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'relay-address' }))?.props).toMatchObject({ placeholder: 'https://relay.example.com', submitLabel: 'Use' })
  expect(await ui.find({ key: 'first-back' })).toBeTruthy()
  expect(await ui.find({ key: 'way-quick' })).toBeFalsy()
  await ui.unmount()
})

test('while the picked way is set up, the pane shows its step and its sign-in page as a link and a QR code', PANE_TIMEOUT, async ($, on) => {
  const login = 'https://login.tailscale.com/a/abc123'
  seed(on, { step: 'idle' }, { first: { step: 'working', ways: WAYS_HERE, way: CHOICES.home },
    relay: { kind: 'shared', host: '', level: 'ok', isAsking: true, progress: 'Sign in to Tailscale in your browser to publish your relay.', link: login } })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: WAYS[CHOICES.home]!.label })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: 'Sign in to Tailscale in your browser to publish your relay.' })).toBeTruthy()
    expect((await ui.find({ type: 'Link' }))?.props).toMatchObject({ href: login })
    if (surface === 'terminal') expect(await ui.find({ key: 'relay-qr' })).toBeTruthy()
    else expect(await ui.find({ type: 'Svg' })).toBeTruthy()
    expect(await ui.find({ key: 'way-quick' })).toBeFalsy()
    expect(await ui.find({ key: 'qr' })).toBeFalsy()
    // A sign-in left in the browser waits minutes: the quick start and the other ways stay one press away.
    expect([surface, (await ui.find({ key: 'quick-instead' }))?.text, (await ui.find({ key: 'quick-instead' }))?.props.hotkey])
      .toEqual([surface, QUICK_INSTEAD, '1'])
    expect([(await ui.find({ key: 'first-back' }))?.text, (await ui.find({ key: 'first-back' }))?.props.hotkey]).toEqual([ANOTHER_WAY, '2'])
    await ui.unmount()
  }
})

test("while the picked way waits on Claude Code's question, the pane says to answer it there", PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'working', ways: WAYS_HERE, way: CHOICES.cloudflare },
    relay: { kind: 'shared', host: '', level: 'ok', isAsking: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: 'Answer the relay question under the prompt.' })).toBeTruthy()
  expect(await ui.find({ key: 'quick-instead' })).toBeTruthy()
  expect(await ui.find({ key: 'first-back' })).toBeTruthy()
  await ui.unmount()
})

test('a way that stopped says why and offers the quick start first, so nobody is stuck', PANE_TIMEOUT, async ($, on) => {
  seed(on, { step: 'idle' }, { first: { step: 'failed', ways: WAYS_HERE, way: CHOICES.home,
    text: 'Tailscale is not on this computer. Install it with: winget install --id Tailscale.Tailscale -e' } })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^Tailscale is not on this computer/ }))?.props).toMatchObject({ color: 'warning' })
    const quick = await ui.find({ key: 'quick-for-now' })
    expect(quick?.text).toBe(QUICK_FOR_NOW)
    expect(quick?.props).toMatchObject({ variant: 'primary', autoFocus: true })
    expect((await ui.find({ key: 'first-back' }))?.text).toBe('Choose another way')
    await ui.unmount()
  }
})

test('once the question is over, the Pair tab is the pairing again', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { first: { step: 'none' } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Scan with your phone/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: FIRST_QUESTION })).toBeFalsy()
  await ui.unmount()
})

test('under the QR the Privacy row says Remote Control connects every session and offers to turn it off, with the tmux warning over SSH', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { privacy: { remote: 'every', isSshWithoutTmux: true } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Privacy$/ }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /connects every new session/ }))?.text).toContain('also visible in the Claude app')
  expect(await ui.find({ key: 'remote-off' })).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /Closing this SSH window ends the session/ }))?.text).toContain('tmux new -s claude')
  await ui.unmount()
})

test('with Remote Control off the Privacy row only says so: no button, and no tmux line outside SSH', PANE_TIMEOUT, async ($, on) => {
  seed(on, SCAN, { privacy: { remote: 'off', isSshWithoutTmux: false } })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Remote Control is off for every session/ }))?.text).toBeTruthy()
  expect(await ui.find({ key: 'remote-off' })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /SSH window/ })).toBeFalsy()
  await ui.unmount()
})
