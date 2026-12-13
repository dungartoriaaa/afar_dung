import { expect, test } from 'claude-code/testing'

import { CHOICES, firstWays } from '../src/own-relay/flow'
import { DevicesPane } from '../src/ui/devices-pane'
import { ANOTHER_WAY, FirstPane, GO_AHEAD, QUICK_INSTEAD } from '../src/ui/first-pane'
import { PairPane } from '../src/ui/pair-pane'
import { HelperRow, RelayQuestionRow } from '../src/ui/setup-rows'
import { lookFor } from '../src/ui/look'

// Plain stand-ins for the engine's elements: calling one is how the tree learns its props.
const el = (type: string) => Object.assign((_props?: object) => null, { type })
const TABLE = { Box: el('Box'), Text: el('Text'), Button: el('Button'), Input: el('Input'), Raster: el('Raster') }
// What $.ui.resolve(e) holds at run time on any surface: every element, drawn there or not.
const EVERY = { ...TABLE, Svg: el('Svg') }
const { Input: _input, ...WITHOUT_INPUT } = TABLE

const NO_ACTIONS = { onCode() {}, onNewCode() {}, onCancel() {} }
const NO_DEVICE_ACTIONS = { onPairAnother() {}, onRevoke() {}, onRevokeAll() {}, onConfirm() {}, onKeep() {} }
const now = Date.now()
const VIEWS = [
  { step: 'scan', url: 'https://app.example.dev/#t=demo', expiresAt: now + 60_000, computer: 'DEV', fingerprint: '7F3A' },
  { step: 'code', phone: 'iPhone', expiresAt: now + 60_000, triesLeft: 2, isWrong: true },
  { step: 'done', phone: 'iPhone' },
] as const
const PHONES = [{ deviceId: 'd1', label: 'Pixel 8', addedAt: now - 86_400_000, lastSeen: now - 60_000 }]
const WAYS = firstWays({ docker: true })
const FIRST_VIEWS = [
  { step: 'choose', ways: WAYS },
  { step: 'address', ways: WAYS },
  { step: 'working', ways: WAYS, way: CHOICES.cloudflare },
  { step: 'failed', ways: WAYS, way: CHOICES.home, text: 'Tailscale is not on this computer.' },
  { step: 'confirm', ways: WAYS, way: CHOICES.home, text: 'Afar will run its relay with the program at /opt/afar-core (AFAR_CORE_BIN). Go ahead?' },
] as const
const NO_FIRST_ACTIONS = { onPick() {}, onType() {}, onBack() {}, onConfirm() {} }
const SHARED = { kind: 'shared', host: '', level: 'ok', isAsking: true, progress: 'Deploying your relay…',
  steps: { names: ['Sign in to Cloudflare (yours)', 'Deploy the relay', 'Show the QR'], at: 1, waitedS: 75 } } as const

type Node = { type: { type?: string } & ((props: object) => unknown); props: Record<string, unknown>; children: unknown[] }

/**
 * Outside an engine render the JSX factory builds nothing, so a plain one stands in
 * while a pane is drawn; the global is put back after.
 */
function draw(pane: () => unknown): unknown {
  const scope = globalThis as { h?: unknown }
  const engineH = scope.h
  scope.h = (type: Node['type'], props: Node['props'] | null, ...children: unknown[]) => ({ type, props: props ?? {}, children })
  try {
    return pane()
  } finally {
    scope.h = engineH
  }
}

/** Every element in a tree with its type and props, own components expanded. */
function walk(node: unknown, out: { type: string; props: Record<string, unknown>; text: string }[] = []) {
  if (Array.isArray(node)) node.forEach(child => walk(child, out))
  else if (node && typeof node === 'object') {
    const { type, props, children } = node as Node
    if (type.type) out.push({ type: type.type, props, text: JSON.stringify(children) })
    else walk(draw(() => type({ ...props, children })), out)
    walk(children, out)
  }
  return out
}

// What Text accepts before 2.1.305 (its own declarations): no weight, mono or tabular.
const OLD_TEXT_PROPS = new Set(['children', 'color', 'dimColor', 'bold', 'italic', 'underline', 'strikethrough', 'inverse', 'wrap'])

function panes(isRich: boolean, els: typeof TABLE | typeof WITHOUT_INPUT) {
  const pair = VIEWS.map(view => draw(() => PairPane({ els: els as never, view, now, actions: NO_ACTIONS, isRich })))
  const devices = draw(() => DevicesPane({
    els: els as never, phones: PHONES, ask: { kind: 'none' }, note: { kind: 'none' }, now, actions: NO_DEVICE_ACTIONS, isRich,
  }))
  const first = FIRST_VIEWS.map(view => draw(() => FirstPane({ els: els as never, view, actions: NO_FIRST_ACTIONS, relay: SHARED, isRich })))
  return [...pair, devices, ...first]
}

test('the plain look uses only Text props an older build knows', () => {
  const texts = panes(false, TABLE).flatMap(tree => walk(tree)).filter(node => node.type === 'Text')
  expect(texts.length).toBeGreaterThan(5)
  for (const { props } of texts) for (const name of Object.keys(props)) expect([name, OLD_TEXT_PROPS.has(name)]).toEqual([name, true])
})

test('the rich look still reaches a build that has the newer props', () => {
  const names = panes(true, TABLE).flatMap(tree => walk(tree)).filter(node => node.type === 'Text').flatMap(node => Object.keys(node.props))
  expect(names).toContain('weight')
  expect(names).toContain('tabular')
})

test('a table without Input is told to type /afar code', () => {
  const [, code] = panes(false, WITHOUT_INPUT).map(tree => walk(tree))
  expect(code?.some(node => node.type === 'Input')).toBe(false)
  expect(code?.some(node => node.type === 'Text' && node.text.includes('/afar code'))).toBe(true)
})

test('a table with Input keeps the field and does not ask for a command', () => {
  const [, code] = panes(true, TABLE).map(tree => walk(tree))
  expect(code?.some(node => node.type === 'Input')).toBe(true)
  expect(code?.some(node => node.text.includes('/afar code'))).toBe(false)
})

test('the QR is Raster cells in a terminal and Svg on the other surfaces, whatever the table holds', () => {
  const qr = (surface: string) => walk(draw(() => PairPane({ els: EVERY as never, view: VIEWS[0], now, actions: NO_ACTIONS, surface })))
    .map(node => node.type).filter(type => type === 'Raster' || type === 'Svg')
  expect(qr('terminal')).toEqual(['Raster'])
  for (const surface of ['desktop', 'vscode', 'mobile']) expect([surface, qr(surface)]).toEqual([surface, ['Svg']])
})

test('a build whose terminal draws no Input asks for /afar code even when the table holds Input', () => {
  const code = walk(draw(() => PairPane({ els: EVERY as never, view: VIEWS[1], now, actions: NO_ACTIONS, hasField: false })))
  expect(code.some(node => node.type === 'Input')).toBe(false)
  expect(code.some(node => node.type === 'Text' && node.text.includes('/afar code'))).toBe(true)
})

test("the first question's sign-in page is Raster cells in a terminal and Svg on the other surfaces", () => {
  const table = { ...EVERY, Link: el('Link') }
  const relay = { ...SHARED, progress: 'Sign in to Tailscale in your browser to publish your relay.', link: 'https://login.tailscale.com/a/abc' }
  const qr = (surface: string) => walk(draw(() => FirstPane({ els: table as never, view: FIRST_VIEWS[2], actions: NO_FIRST_ACTIONS, relay, surface })))
    .map(node => node.type).filter(type => type === 'Raster' || type === 'Svg' || type === 'Link')
  expect(qr('terminal')).toEqual(['Link', 'Raster'])
  for (const surface of ['desktop', 'vscode', 'mobile']) expect([surface, qr(surface)]).toEqual([surface, ['Link', 'Svg']])
})

test('the address field is offered where an Input is drawn, and the address question under the prompt elsewhere', () => {
  const presses: string[] = []
  const actions = { onPick: (way: string) => presses.push('pick ' + way), onType: () => presses.push('type'), onBack() {}, onConfirm() {} }
  const addressButton = (els: object, extra: object = {}) => walk(draw(() => FirstPane({ els: els as never, view: FIRST_VIEWS[0], actions, ...extra })))
    .find(node => node.type === 'Button' && node.props.key === 'way-address')!
  const press = (node: { props: Record<string, unknown> }) => (node.props.onPress as () => void)()
  press(addressButton(TABLE))
  press(addressButton(WITHOUT_INPUT))
  press(addressButton(TABLE, { hasField: false }))
  press(addressButton(TABLE, { surface: 'mobile' }))
  expect(presses).toEqual(['type', ...Array(3).fill('pick ' + CHOICES.address)])
})

test('while a way is set up, every surface offers the quick start and another way, by number, with nothing focused', () => {
  const presses: string[] = []
  const actions = { onPick: (way: string) => presses.push('pick ' + way), onType: () => presses.push('type'), onBack: () => presses.push('back'),
    onConfirm: () => presses.push('confirm') }
  const table = { ...EVERY, Link: el('Link') }
  const signIn = { ...SHARED, progress: 'Sign in to Tailscale in your browser to publish your relay.', link: 'https://login.tailscale.com/a/abc' }
  const asking = { kind: 'shared', host: '', level: 'ok', isAsking: true } as const
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) {
    for (const relay of [signIn, asking, SHARED]) {
      const buttons = walk(draw(() => FirstPane({ els: table as never, view: FIRST_VIEWS[2], actions, relay, surface })))
        .filter(node => node.type === 'Button')
      expect([surface, buttons.map(b => [b.props.key, b.props.hotkey, JSON.parse(b.text)[0]])]).toEqual([surface, [
        ['quick-instead', '1', QUICK_INSTEAD], ['first-back', '2', ANOTHER_WAY]]])
      // A stray Enter leaves no setup: a press is asked for.
      expect(buttons.some(b => b.props.autoFocus)).toBe(false)
      for (const button of buttons) (button.props.onPress as () => void)()
    }
  }
  expect(presses).toEqual(Array(12).fill(['pick ' + CHOICES.keep, 'back']).flat())
})

test("a setup's checklist says which step of how many, ticks the steps done, and draws a bar only where the engine has Progress", () => {
  const texts = (els: object) => walk(draw(() => FirstPane({ els: els as never, view: FIRST_VIEWS[2], actions: NO_FIRST_ACTIONS, relay: SHARED })))
  const plain = texts(EVERY)
  expect(plain.some(node => node.type === 'Progress')).toBe(false)
  const lines = plain.filter(node => node.type === 'Text').map(node => JSON.parse(node.text)[0])
  expect(lines).toEqual(expect.arrayContaining(['Step 2 of 3', '✓ Sign in to Cloudflare (yours)', '› Deploy the relay · 1 min 15 s', '  Show the QR']))
  const bar = texts({ ...EVERY, Progress: el('Progress') }).find(node => node.type === 'Progress')
  expect(bar?.props).toMatchObject({ label: 'Step 2 of 3', value: 1, max: 3 })
})

test('a program an environment variable names is shown in the pane with Go ahead, nothing focused', () => {
  const presses: string[] = []
  const actions = { onPick: (way: string) => presses.push('pick ' + way), onType() {}, onBack: () => presses.push('back'),
    onConfirm: () => presses.push('confirm') }
  const tree = walk(draw(() => FirstPane({ els: EVERY as never, view: FIRST_VIEWS[4], actions })))
  expect(tree.some(node => node.type === 'Text' && node.text.includes('AFAR_CORE_BIN'))).toBe(true)
  const buttons = tree.filter(node => node.type === 'Button')
  expect(buttons.map(b => JSON.parse(b.text)[0])).toEqual([GO_AHEAD, QUICK_INSTEAD, ANOTHER_WAY])
  expect(buttons.some(b => b.props.autoFocus)).toBe(false)
  for (const button of buttons) (button.props.onPress as () => void)()
  expect(presses).toEqual(['confirm', 'pick ' + CHOICES.keep, 'back'])
})

test("a setup's question on the Relay row has a button per answer and Cancel, nothing focused, and a field only where it takes an address", () => {
  const answered: [number, string | undefined][] = []
  const onAnswer = (id: number, answer: string | undefined) => { answered.push([id, answer]) }
  const draw1 = (question: object, els: object = EVERY) =>
    walk(draw(() => RelayQuestionRow({ els: els as never, look: lookFor(false), question: question as never, onAnswer })))
  const plain = draw1({ id: 1, text: 'Go ahead?', options: ['No', 'Yes, set it up'] })
  expect(plain.some(node => node.type === 'Input')).toBe(false)
  const buttons = plain.filter(node => node.type === 'Button')
  expect(buttons.map(b => JSON.parse(b.text)[0])).toEqual(['No', 'Yes, set it up', 'Cancel'])
  expect(buttons.some(b => b.props.autoFocus)).toBe(false)
  for (const button of buttons) (button.props.onPress as () => void)()
  expect(answered).toEqual([[1, 'No'], [1, 'Yes, set it up'], [1, undefined]])
  const typed = draw1({ id: 2, text: 'Where should your relay run? Type its https address under Other.', options: ['Keep the shared relay'],
    isTyped: true })
  expect(typed.find(node => node.type === 'Input')?.props).toMatchObject({ label: 'Address', placeholder: 'https://relay.example.com' })
  expect(typed.some(node => node.type === 'Text' && node.text.includes('Type its https address below.'))).toBe(true)
  // A keyed relay's question takes its access key, and the field says so.
  const key = draw1({ id: 4, text: 'The relay at http://10.0.0.5:8080 needs its access key. Afar keeps it on this computer. Type it under Other.',
    options: ['Not now', 'Cancel'], isTyped: true })
  expect(key.find(node => node.type === 'Input')?.props).toMatchObject({ label: 'Access key', submitLabel: 'Save' })
  expect(key.find(node => node.type === 'Input')?.props.placeholder).not.toContain('example.com')
  expect(draw1({ id: 3, text: 'Type it under Other.', options: ['Not now'], isTyped: true }, WITHOUT_INPUT)
    .some(node => node.type === 'Input')).toBe(false)
})

test('a helper AFAR_CORE_BIN names waits on a row with Use it and No, nothing focused, and no row once it is answered', () => {
  const answered: string[] = []
  const row = walk(draw(() => HelperRow({ els: TABLE as never, look: lookFor(false), ask: { path: 'C:\Tools\afar-core.exe' }, onAnswer: a => answered.push(a) })))
  expect(row.some(node => node.type === 'Text' && node.text.includes('AFAR_CORE_BIN names C:'))).toBe(true)
  const buttons = row.filter(node => node.type === 'Button')
  expect(buttons.map(b => JSON.parse(b.text)[0])).toEqual(['Use it', 'No'])
  expect(buttons.some(b => b.props.autoFocus)).toBe(false)
  for (const button of buttons) (button.props.onPress as () => void)()
  expect(answered).toEqual(['Use it', 'No'])
  expect(draw(() => HelperRow({ els: TABLE as never, look: lookFor(false), ask: {}, onAnswer: () => {} }))).toBe(null)
})
