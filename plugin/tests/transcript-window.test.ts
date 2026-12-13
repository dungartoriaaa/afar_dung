import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { readWindow } from '../src/views/transcript-window'

test('two phones growing the same transcript window each get a contiguous range of rows', async () => {
  const entries = Array.from({ length: 80 }, (_, i) => JSON.stringify({ type: 'user', uuid: 'u' + i,
    parentUuid: i ? 'u' + (i - 1) : null, message: { content: 'x'.repeat(100_000) } }))
  const text = entries.join('\n')
  const file = { file: '/project/session.jsonl', size: text.length, mtimeMs: 4 }
  const host = { fs: { read: async (_: string, range: { offset: number; length: number }) =>
    text.slice(range.offset, range.offset + range.length) } } as unknown as EngineInterface
  const read = (last: number) => readWindow(host, 'concurrent', file, last, true)
  await read(1)
  for (const part of await Promise.all([read(40), read(80)])) {
    const ids = part!.rows.map(row => Number(row.uuid!.slice(1)))
    expect(ids).toEqual(Array.from({ length: 80 - ids[0]! }, (_, i) => ids[0]! + i))
  }
  expect((await read(80))!.rows).toHaveLength(80)
})
