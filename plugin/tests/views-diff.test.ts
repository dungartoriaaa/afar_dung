import { expect, test } from 'claude-code/testing'
import { cellDiff, editDiff, writeDiff } from '../src/views/diff'

const numbered = (n: number) => Array.from({ length: n }, (_, i) => 'line ' + (i + 1))
const short = (lines: { kind: string; text: string; line?: number }[]) =>
  lines.map(l => (l.kind === 'gap' ? '~' : l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ') + (l.line ?? '') + ' ' + l.text)

test('two changes far apart become two hunks with a gap, each with three lines of context', () => {
  const before = numbered(30)
  const after = [...before]
  after[4] = 'line five'
  after.splice(20, 1)
  const diff = writeDiff('f.txt', after.join('\n') + '\n', before.join('\n') + '\n')
  expect([diff.added, diff.removed, diff.truncated, diff.isNew]).toEqual([1, 2, false, undefined])
  expect(short(diff.lines)).toEqual([
    ' 2 line 2', ' 3 line 3', ' 4 line 4', '-5 line 5', '+5 line five', ' 6 line 6', ' 7 line 7', ' 8 line 8',
    '~ ',
    ' 18 line 18', ' 19 line 19', ' 20 line 20', '-21 line 21', ' 21 line 22', ' 22 line 23', ' 23 line 24',
  ])
})

test('replace_all changes every occurrence in place; a missing or moved text compares the strings alone', () => {
  const file = ['a = old', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i = old'].join('\r\n')
  const all = editDiff('f', 'old', 'new', true, file)
  expect([all.added, all.removed]).toEqual([2, 2])
  expect(short(all.lines)).toEqual(['-1 a = old', '+1 a = new', ' 2 b', ' 3 c', ' 4 d', '~ ',
    ' 6 f', ' 7 g', ' 8 h', '-9 i = old', '+9 i = new'])
  const first = editDiff('f', 'old', 'new', false, file)
  expect(short(first.lines)).toEqual(['-1 a = old', '+1 a = new', ' 2 b', ' 3 c', ' 4 d'])
  for (const existing of [undefined, 'something else']) {
    expect(short(editDiff('f', 'x\ny', 'x\nz', false, existing).lines)).toEqual(['  x', '- y', '+ z'])
  }
})

test('a new file is all additions; a notebook cell shows its new source', () => {
  const created = writeDiff('n.ts', 'one\ntwo\n', undefined)
  expect(created).toEqual({ file: 'n.ts', added: 2, removed: 0, truncated: false, isNew: true,
    lines: [{ kind: 'add', text: 'one', line: 1 }, { kind: 'add', text: 'two', line: 2 }] })
  expect(cellDiff('a.ipynb', 'print(1)').lines).toEqual([{ kind: 'add', text: 'print(1)' }])
})

test('a big change is cut to what one decision carries, and long lines are clipped', () => {
  const huge = writeDiff('big', numbered(5000).join('\n'), undefined)
  expect([huge.added, huge.lines.length, huge.truncated]).toEqual([5000, 400, true])
  const wide = writeDiff('wide', 'x'.repeat(1000), undefined)
  expect(wide.lines[0]!.text.length).toBe(400)
  expect(wide.lines[0]!.text.endsWith('…')).toBe(true)
  // Past the edit budget, a rewrite reads as the old lines then the new ones.
  const rewrite = writeDiff('r', numbered(900).map(l => l + '!').join('\n'), numbered(900).join('\n'))
  expect([rewrite.added, rewrite.removed]).toEqual([900, 900])
  expect(rewrite.lines[0]).toEqual({ kind: 'del', text: 'line 1', line: 1 })
  expect(rewrite.truncated).toBe(true)
})

test('the shortest edit script keeps every unchanged line in order', () => {
  const a = ['a', 'b', 'c', 'a', 'b', 'b', 'a'], b = ['c', 'b', 'a', 'b', 'a', 'c']
  const diff = writeDiff('m', b.join('\n'), a.join('\n'))
  // Myers' example: edit distance 5.
  expect(diff.added + diff.removed).toBe(5)
  const kept = diff.lines.filter(l => l.kind !== 'add').map(l => l.text)
  const made = diff.lines.filter(l => l.kind !== 'del').map(l => l.text)
  expect([kept, made]).toEqual([a, b])
})
