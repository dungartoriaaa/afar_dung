import type { EngineInterface, ToolUseSummary } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { findStepDetail, forgetDetails, keepDetail, stepDetail } from '../src/views/step-detail'

const use = (tool: string, input: Record<string, unknown>, text?: string, more: Partial<ToolUseSummary> = {}) =>
  ({ tool_use_id: 'toolu_1', tool, input, text, ...more }) as ToolUseSummary
const short = (lines: { kind: string; text: string; line?: number }[]) =>
  lines.map(l => (l.kind === 'gap' ? '~' : l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ') + (l.line ?? '') + ' ' + l.text)

test('a command keeps the end of a long output, a read keeps the start, both say they were cut', () => {
  const long = Array.from({ length: 4000 }, (_, i) => 'row ' + i).join('\n')
  const bash = stepDetail(use('Bash', { command: 'make' }, long))
  expect([bash.truncated, bash.text!.length, bash.text!.endsWith('row 3999')]).toEqual([true, 16_000, true])
  const read = stepDetail(use('Read', { file_path: 'a.ts' }, long))
  expect([read.truncated, read.text!.startsWith('row 0\n')]).toEqual([true, true])
  expect(stepDetail(use('Grep', { pattern: 'x' }, 'one match'))).toEqual({ text: 'one match', truncated: false })
})

test('an Edit shows in place with real line numbers once the new text stands once in the file', () => {
  const now = ['a', 'b', 'c', 'd', 'NEW', 'f', 'g', 'h', 'i'].join('\n')
  const placed = stepDetail(use('Edit', { file_path: 'f.ts', old_string: 'e', new_string: 'NEW' }, 'ok'), now)
  expect(short(placed.diff!.lines)).toEqual([' 2 b', ' 3 c', ' 4 d', '-5 e', '+5 NEW', ' 6 f', ' 7 g', ' 8 h'])
  // Twice in the file, or gone from it: the two strings alone, without numbers.
  for (const current of [now + '\nNEW', 'other text', undefined]) {
    const alone = stepDetail(use('Edit', { file_path: 'f.ts', old_string: 'e', new_string: 'NEW' }, 'ok'), current)
    expect(short(alone.diff!.lines)).toEqual(['- e', '+ NEW'])
  }
})

test('a Write lists what it wrote, and a failed change shows its error instead of a diff', () => {
  const written = stepDetail(use('Write', { file_path: 'n.ts', content: 'x\ny\n' }, 'ok'))
  expect([written.diff!.added, short(written.diff!.lines)]).toEqual([2, ['+ x', '+ y']])
  const failed = stepDetail(use('Edit', { file_path: 'f.ts', old_string: 'a', new_string: 'b' },
    'String to replace not found', { isError: true }))
  expect(failed).toEqual({ text: 'String to replace not found', truncated: false })
})

test('the call is found among the newest rows; one in flight or not there gives nothing', async () => {
  const rows = [
    { role: 'assistant', toolUses: [use('Bash', { command: 'ls' }, 'a.ts')] },
    { role: 'assistant', toolUses: [{ tool_use_id: 'toolu_2', tool: 'Bash', input: {} }] },
  ]
  let read = 0
  const host = {
    session: { messages: async () => rows },
    fs: { read: async () => { read++; return '' } },
  } as unknown as EngineInterface
  expect(await findStepDetail(host, 's1', 'toolu_1')).toEqual({ text: 'a.ts', truncated: false })
  expect(await findStepDetail(host, 's1', 'toolu_2')).toBe(undefined)
  expect(await findStepDetail(host, 's1', 'toolu_9')).toBe(undefined)
  // Only an Edit reads its file.
  expect(read).toBe(0)
})

test('a copy of the call without its answer does not hide an older answered one', async () => {
  const rows = [
    { role: 'assistant', toolUses: [use('Bash', { command: 'ls' }, 'a.ts')] },
    { role: 'assistant', toolUses: [{ tool_use_id: 'toolu_1', tool: 'Bash', input: {} }] },
  ]
  const host = { session: { messages: async () => rows } } as unknown as EngineInterface
  expect(await findStepDetail(host, 's1', 'toolu_1')).toEqual({ text: 'a.ts', truncated: false })
})

test('a Write that changed only line endings opens to nothing, and a Write shows what was really written', () => {
  const base = { tool_use_id: 'w', tool: 'Write', text: 'ok' }
  const same = stepDetail({ ...base, input: { file_path: 'a.txt', content: 'one\ntwo\n' },
    result: { type: 'update', structuredPatch: [], originalFile: 'one\r\ntwo\r\n', content: 'one\ntwo\n' } })
  expect(same).toEqual({})
  const edited = stepDetail({ ...base, input: { file_path: 'b.txt', content: 'model' },
    result: { type: 'create', structuredPatch: [], originalFile: null, content: 'person' } })
  expect(edited.diff?.lines.map(l => l.text)).toEqual(['person'])
})

test('a kept subagent diff opens only for its own session, and goes when that session stops', async () => {
  const host = { session: { messages: async () => [] } } as unknown as EngineInterface
  keepDetail('s1', 'sub', { text: 'kept', truncated: false })
  expect(await findStepDetail(host, 's2', 'sub')).toBe(undefined)
  expect(await findStepDetail(host, 's1', 'sub')).toEqual({ text: 'kept', truncated: false })
  forgetDetails('s1')
  expect(await findStepDetail(host, 's1', 'sub')).toBe(undefined)
})
