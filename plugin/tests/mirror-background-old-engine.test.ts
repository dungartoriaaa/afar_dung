import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { OUTPUT_MOST, backgroundCall, backgroundOutput, forgetBackground } from '../src/mirror/background'

// Before 2.1.328 `$.fs.read` takes no range (compat/features.ts rangedRead): a long output file is read whole and its
// end kept, never its start. In a file of its own, as the engine's features are read once per process.

test('on a build without ranged reads, an opened command shows the end of a long output file', async () => {
  const file = '/tmp/t/old.output'
  const text = 'x'.repeat(OUTPUT_MOST) + '\nlast line\n'
  const reads: unknown[] = []
  const $ = {
    session: { async version() { return { version: '2.1.287' } } },
    tool: { async check() { return { decision: 'allow' } } },
    fs: {
      async stat() { return { kind: 'file', realPath: file, isLink: false, size: new TextEncoder().encode(text).length } },
      async read(path: string, range?: unknown) {
        reads.push(range)
        return path === file ? text : ''
      },
    },
  } as unknown as EngineInterface
  backgroundCall('bg-old', { tool_use_id: 'b-1', tool: 'Bash', input: { command: 'npm test' },
    result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'old', backgroundOutputPath: file } }, 1_000)
  expect(await backgroundOutput($, 'bg-old', 'old')).toEqual({ text: 'last line\n', isCut: true })
  expect(reads).toEqual([undefined])
  forgetBackground('bg-old')
})
