import type { ToolUseSummary } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { patchCounts, patchDiff, patchOf } from '../src/views/diff'
import { stepDetail } from '../src/views/step-detail'
import { toolStep } from '../src/views/tool'

const short = (lines: { kind: string; text: string; line?: number }[]) =>
  lines.map(l => (l.kind === 'gap' ? '~' : l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ') + (l.line ?? '') + ' ' + l.text)

// Two hunks of an engine patch, the second ending without a newline.
const PATCH = [
  { oldStart: 12, oldLines: 3, newStart: 12, newLines: 3, lines: [' let a = 1', '-let b = 2', '+let b = 3', ' let c = 4'] },
  { oldStart: 40, oldLines: 1, newStart: 40, newLines: 2, lines: [' end()', '+done()', '\\ No newline at end of file'] },
]

test('an engine patch keeps its own line numbers, a gap between hunks, and drops the no-newline marker', () => {
  const diff = patchDiff('src/a.ts', PATCH)
  expect([diff.added, diff.removed, diff.truncated, diff.isNew]).toEqual([2, 1, false, undefined])
  expect(short(diff.lines)).toEqual([' 12 let a = 1', '-13 let b = 2', '+13 let b = 3', ' 14 let c = 4', '~ ',
    ' 40 end()', '+41 done()'])
  expect(patchCounts(PATCH)).toEqual({ added: 2, removed: 1 })
  expect(patchOf([{ oldStart: 1, newStart: 1, lines: [3] }])).toBe(undefined)
  expect(patchOf('not a patch')).toBe(undefined)
})

test('a finished Edit or Write carries what it changed; a running one, a failure or a read carries nothing', () => {
  const edit = toolStep('s', 'e1', 'Edit', 'done', { file_path: 'src/a.ts', old_string: 'x', new_string: 'y' },
    { structuredPatch: PATCH })
  expect([edit.change, edit.detail]).toEqual([{ file: 'src/a.ts', added: 2, removed: 1 }, '+2 −1'])
  const created = toolStep('s', 'w1', 'Write', 'done', { file_path: 'n.ts', content: 'a\nb\nc\n' },
    { type: 'create', structuredPatch: [] })
  expect(created.change).toEqual({ file: 'n.ts', added: 3, removed: 0 })
  // Stored without its patch (headless): the two strings are compared.
  const bare = toolStep('s', 'e2', 'Edit', 'done', { file_path: 'a.ts', old_string: 'p\nq', new_string: 'p\nr\ns' })
  expect(bare.change).toEqual({ file: 'a.ts', added: 2, removed: 1 })
  expect(toolStep('s', 'e3', 'Edit', 'running', { file_path: 'a.ts' }).change).toBe(undefined)
  expect(toolStep('s', 'e4', 'Edit', 'failed', { file_path: 'a.ts', old_string: 'x', new_string: 'y' }).change).toBe(undefined)
  expect(toolStep('s', 'r1', 'Read', 'done', { file_path: 'a.ts' }).change).toBe(undefined)
})

test('an opened Edit shows the stored patch, and a created file is all numbered additions', () => {
  const use = (tool: string, input: Record<string, unknown>, result: unknown) =>
    ({ tool_use_id: 't', tool, input, result, text: 'ok' }) as ToolUseSummary
  const edit = stepDetail(use('Edit', { file_path: 'src/a.ts', old_string: 'let b = 2', new_string: 'let b = 3' },
    { structuredPatch: PATCH }), 'the file has moved on')
  expect(short(edit.diff!.lines).slice(0, 3)).toEqual([' 12 let a = 1', '-13 let b = 2', '+13 let b = 3'])
  const created = stepDetail(use('Write', { file_path: 'n.ts', content: 'a\nb\n' }, { type: 'create', structuredPatch: [] }))
  expect([created.diff!.isNew, short(created.diff!.lines)]).toEqual([true, ['+1 a', '+2 b']])
  const updated = stepDetail(use('Write', { file_path: 'a.ts', content: 'x' }, { type: 'update', structuredPatch: PATCH }))
  expect(updated.diff!.added).toBe(2)
})

test('a Write with an empty patch is counted from the old text; unchanged or held-for-review files are not changes', () => {
  const write = (result: object) => toolStep('s', 'w', 'Write', 'done', { file_path: 'a.ts', content: 'a\nB\nc\n' }, result)
  expect(write({ type: 'update', structuredPatch: [], originalFile: 'a\nb\nc\n' }).change).toEqual({ file: 'a.ts', added: 1, removed: 1 })
  expect(write({ type: 'update', structuredPatch: [], originalFile: 'a\nB\nc\n' }).change).toBe(undefined)
  expect(write({ type: 'update', structuredPatch: [], originalFile: null }).change).toBe(undefined)
  expect(write({ type: 'create', structuredPatch: [], staged: true }).change).toBe(undefined)
  const held = toolStep('s', 'e', 'Edit', 'done', { file_path: 'a.ts', old_string: 'x', new_string: 'y' },
    { structuredPatch: PATCH, staged: true })
  expect([held.change, held.detail]).toEqual([undefined, undefined])
})

test('an opened Write with an empty patch diffs against the old text, and a held edit shows what the tool said', () => {
  const use = (tool: string, input: Record<string, unknown>, result: unknown, text = 'ok') =>
    ({ tool_use_id: 't', tool, input, result, text }) as ToolUseSummary
  const changed = stepDetail(use('Write', { file_path: 'a.ts', content: 'a\nB\n' }, { type: 'update', structuredPatch: [], originalFile: 'a\nb\n' }))
  expect(short(changed.diff!.lines)).toEqual([' 1 a', '-2 b', '+2 B'])
  expect(stepDetail(use('Write', { file_path: 'a.ts', content: 'same' }, { type: 'update', structuredPatch: [], originalFile: 'same' }))).toEqual({})
  expect(stepDetail(use('Edit', { file_path: 'a.ts', old_string: 'x', new_string: 'y' }, { staged: true }, 'Held for review')))
    .toEqual({ text: 'Held for review', truncated: false })
})

test('a headless edit is numbered where it happened, even when its old text also stands earlier in the file', () => {
  const lines = ['x = 1', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x = 2', 'j']
  const use = { tool_use_id: 't', tool: 'Edit', input: { file_path: 'a.ts', old_string: 'x = 1', new_string: 'x = 2' }, text: 'ok' } as ToolUseSummary
  const diff = stepDetail(use, lines.join('\n')).diff!
  expect(short(diff.lines)).toEqual([' 6 f', ' 7 g', ' 8 h', '-9 x = 1', '+9 x = 2', ' 10 j'])
})
