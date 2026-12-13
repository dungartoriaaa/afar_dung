import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { answerInBand, askInBand, bandRequests, BandRow } from '../src/ui/band'

// Plain stand-ins for the engine's elements: calling one is how the tree learns its props.
const el = (type: string) => Object.assign((_props?: object) => null, { type })
const TABLE = { Box: el('Box'), Text: el('Text'), Button: el('Button'), Input: el('Input'), Raster: el('Raster') }
type Node = { type: { type?: string }; props: Record<string, unknown>; children: unknown[] }

/** Outside an engine render the JSX factory builds nothing, so a plain one stands in while the row is drawn. */
function draw(row: () => unknown): unknown {
  const scope = globalThis as { h?: unknown }
  const engineH = scope.h
  scope.h = (type: Node['type'], props: Node['props'] | null, ...children: unknown[]) => ({ type, props: props ?? {}, children })
  try {
    return row()
  } finally {
    scope.h = engineH
  }
}

function walk(node: unknown, out: { type: string; props: Record<string, unknown>; text: string }[] = []) {
  if (Array.isArray(node)) node.forEach(child => walk(child, out))
  else if (node && typeof node === 'object') {
    const { type, props, children } = node as Node
    if (type.type) out.push({ type: type.type, props, text: JSON.stringify(children) })
    walk(children, out)
  }
  return out
}

function host() {
  const drawn = { count: 0 }
  const $ = { ui: { invalidate: () => { drawn.count++ } } } as unknown as EngineInterface
  return { $, drawn }
}

test('a request in the band waits for Yes or No without a dialog, and redraws as it comes and goes', async () => {
  const { $, drawn } = host()
  const first = askInBand($, 'Bash in /project: npm test. Allow this call?')
  const second = askInBand($, 'Edit in /project: notes.md. Allow this call?')
  expect(bandRequests().map(r => r.text)).toEqual(['Bash in /project: npm test. Allow this call?',
    'Edit in /project: notes.md. Allow this call?'])
  expect(drawn.count).toBe(2)
  const [oldest] = bandRequests()
  expect(answerInBand(oldest!.id, 'Yes')).toBe(true)
  expect(await first.answer).toBe('Yes')
  // Pressed twice, or after it left, nothing more happens.
  expect(answerInBand(oldest!.id, 'No')).toBe(false)
  // A phone answered the other: the band lets it go, answering nothing.
  second.close()
  expect(await second.answer).toBe(undefined)
  expect(bandRequests()).toEqual([])
  expect(drawn.count).toBe(3)
})

test('a host that cannot redraw still shows the request at its next render', async () => {
  const $ = { ui: { invalidate: () => { throw new Error('closed') } } } as unknown as EngineInterface
  const asked = askInBand($, 'Bash in /project: ls. Allow this call?')
  expect(bandRequests().length).toBe(1)
  asked.close()
  expect(bandRequests()).toEqual([])
})

test('the row reads the request, offers Yes and No by letter, and says the phone can answer', () => {
  const pressed: string[] = []
  const tree = draw(() => BandRow({ els: TABLE as never, id: 'r1', text: 'Bash in /project: npm test. Allow this call?', more: 1,
    onAnswer: (id, label) => pressed.push(id + ' ' + label) }))
  const all = walk(tree)
  const buttons = all.filter(n => n.type === 'Button')
  expect(buttons.map(b => [b.props.hotkey, b.text])).toEqual([['y', '["Yes"]'], ['n', '["No"]']])
  // Letters press only while the band holds the focus, never a digit typed into the prompt box.
  expect(buttons.every(b => !/^\d$/.test(String(b.props.hotkey)))).toBe(true)
  for (const button of buttons) (button.props.onPress as () => void)()
  expect(pressed).toEqual(['r1 Yes', 'r1 No'])
  const texts = all.filter(n => n.type === 'Text').map(n => n.text)
  expect(texts).toEqual(['["afar: Bash in /project: npm test. Allow this call?"]', '["Or answer on your phone. 1 more waiting."]'])
})

test('a long request is cut for the band; the phone card has it whole', () => {
  const { $ } = host()
  const asked = askInBand($, 'x'.repeat(1000))
  expect(bandRequests()[0]!.text.length).toBe(300)
  asked.close()
})
