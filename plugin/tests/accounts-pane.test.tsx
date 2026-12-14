import { expect, test } from 'claude-code/testing'

import type { AccountRow, AccountsView, OtherSession } from '../types'
import { AccountsPane } from '../src/ui/accounts-pane'

// Plain stand-ins for the engine's elements, as in compat-panes.test.tsx.
const el = (type: string) => Object.assign((_props?: object) => null, { type })
const TABLE = { Box: el('Box'), Text: el('Text'), Button: el('Button'), Input: el('Input') }
const { Input: _input, ...WITHOUT_INPUT } = TABLE
const OLD_TEXT_PROPS = new Set(['children', 'color', 'dimColor', 'bold', 'italic', 'underline', 'strikethrough', 'inverse', 'wrap'])
const now = Date.now()

type Node = { type: { type?: string } & ((props: object) => unknown); props: Record<string, unknown>; children: unknown[] }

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

/** A node's own words, as the terminal would run them together. */
const flat = (c: unknown): string => (Array.isArray(c) ? c.map(flat).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '')

function walk(node: unknown, out: { type: string; props: Record<string, unknown>; text: string }[] = []) {
  if (Array.isArray(node)) node.forEach(child => walk(child, out))
  else if (node && typeof node === 'object') {
    const { type, props, children } = node as Node
    if (type.type) out.push({ type: type.type, props, text: flat(children) })
    else walk(draw(() => type({ ...props, children })), out)
    walk(children, out)
  }
  return out
}

const ROWS: AccountRow[] = [
  { id: 'default', label: 'Default', email: 'dev@northwind.example', organization: 'Northwind Studio', folder: '~/.claude', isDefault: true,
    isCurrent: false },
  { id: 'personal', label: 'Personal', folder: '~/.claude-profiles/personal', isDefault: false, isCurrent: true },
  { id: 'side', label: 'Side', email: 'side@example.com', folder: '~/.claude-profiles/side', isDefault: false, isCurrent: false },
]
const SESSION: OtherSession = { sessionId: 's', accountId: 'default', account: 'Default', organization: 'Northwind Studio', isOrganization: true,
  title: 'Cart rounding', folder: '~/code/shop', usedAt: now - 120_000 }
const NO_ACTIONS = {
  onAdd() {}, onName() {}, onSwitch() {}, onForget() {}, onConfirmForget() {}, onDesktop() {}, onSessions() {}, onPick() {}, onBring() {},
  onConfirm() {}, onRestart() {}, onBack() {},
}
const VIEWS: AccountsView[] = [
  { step: 'list', note: 'Personal added.' }, { step: 'naming' }, { step: 'forget', accountId: 'side', label: 'Side', folder: '~/x' },
  { step: 'sessions', isLoading: false }, { step: 'picked', session: SESSION }, { step: 'confirm', session: SESSION, mode: 'move' },
  { step: 'working', text: 'Moving…' }, { step: 'restart', session: SESSION, note: 'Moved.', fork: false },
  { step: 'desktop', accountId: 'desktop:b', label: 'Work' }, { step: 'desktop', label: 'Personal' },
]

function tree(view: AccountsView, isRich = false, els: object = TABLE) {
  return walk(draw(() => AccountsPane({ els: els as never, rows: ROWS, others: [SESSION], view, now, actions: NO_ACTIONS, isRich })))
}
const words = (nodes: ReturnType<typeof walk>) => nodes.map(n => n.text).join(' ')

test('every step of the Accounts tab draws with Text props an older build knows', () => {
  for (const view of VIEWS) {
    for (const { type, props } of tree(view)) {
      if (type === 'Text') for (const name of Object.keys(props)) expect([view.step, name, OLD_TEXT_PROPS.has(name)]).toEqual([view.step, name, true])
    }
  }
})

test('the list marks this session account, shows what Claude Code recorded, and offers Switch and Remove where they apply', () => {
  const nodes = tree({ step: 'list' })
  const text = words(nodes)
  expect(text).toContain('Personal · this session')
  expect(text).toContain('dev@northwind.example · Northwind Studio')
  expect(text).toContain('No Claude account recorded yet')
  const buttons = nodes.filter(n => n.type === 'Button').map(n => n.props.key)
  // No Switch to the account in use, and neither it nor the default can be removed.
  expect(buttons).toEqual(['switch-default', 'switch-side', 'forget-side', 'add-account', 'other-sessions'])
})

test('moving out of an organization names it and the account it goes to', () => {
  expect(words(tree({ step: 'confirm', session: SESSION, mode: 'move' }))).toContain('This conversation belongs to Northwind Studio. Move it to Personal?')
})

test('a build without Input is told to type the label as a command', () => {
  const nodes = tree({ step: 'naming' }, false, WITHOUT_INPUT)
  expect(nodes.some(n => n.type === 'Input')).toBe(false)
  expect(words(nodes)).toContain('/afar account add')
  expect(tree({ step: 'naming' }).some(n => n.type === 'Input')).toBe(true)
})

const DESKTOP_ROWS: AccountRow[] = [
  { id: 'desktop:a', label: 'Home', email: 'me@example.com', folder: 'saved-home', kind: 'desktop', isDefault: false, isCurrent: true },
  { id: 'desktop:b', label: 'Work', folder: 'saved-work', kind: 'desktop', isDefault: false, isCurrent: false },
]

function desktopTree(view: AccountsView) {
  return walk(draw(() => AccountsPane({ els: TABLE as never, rows: DESKTOP_ROWS, others: [], view, now, actions: NO_ACTIONS })))
}

test('in Claude Desktop the list offers Switch on the other accounts, says when an email is not known yet, and no terminal sessions', () => {
  const nodes = desktopTree({ step: 'list' })
  const text = words(nodes)
  expect(text).toContain('Home · this session')
  expect(text).toContain('Its email shows after you switch to it')
  expect(text).not.toContain('Sessions from other accounts')
  expect(nodes.filter(n => n.type === 'Button').map(n => n.text)).toEqual(['Switch', 'Remove', 'Add account'])
})

test('a Claude Desktop switch or add is asked about first, saying Desktop closes and nothing is deleted', () => {
  const asked = words(desktopTree({ step: 'desktop', accountId: 'desktop:b', label: 'Work' }))
  expect(asked).toContain('Switch Claude Desktop to Work?')
  expect(asked).toContain('this conversation reopens there')
  expect(asked).toContain('Nothing is deleted.')
  const adding = words(desktopTree({ step: 'desktop', label: 'Personal' }))
  expect(adding).toContain('Add Personal to Claude Desktop?')
  expect(adding).toContain('opens again signed out')
  const naming = words(desktopTree({ step: 'naming' }))
  expect(naming).toContain('Claude Desktop closes and opens again signed out')
  expect(naming).not.toContain('/login')
})
