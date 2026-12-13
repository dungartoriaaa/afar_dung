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
  onAdd() {}, onName() {}, onSwitch() {}, onForget() {}, onConfirmForget() {}, onSessions() {}, onPick() {}, onBring() {}, onConfirm() {},
  onRestart() {}, onBack() {},
}
const VIEWS: AccountsView[] = [
  { step: 'list', note: 'Personal added.' }, { step: 'naming' }, { step: 'forget', accountId: 'side', label: 'Side', folder: '~/x' },
  { step: 'sessions', isLoading: false }, { step: 'picked', session: SESSION }, { step: 'confirm', session: SESSION, mode: 'move' },
  { step: 'working', text: 'Moving…' }, { step: 'restart', session: SESSION, note: 'Moved.', fork: false },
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
