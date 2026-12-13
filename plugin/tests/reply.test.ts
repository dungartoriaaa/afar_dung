import { expect, test } from 'claude-code/testing'
import { replyEnd } from '../src/views/reply'

test('the session list gets the last line of an answer that has words in it, without markdown', () => {
  expect(replyEnd('Found it.\n\n- Fixed **rounding** in `cart.ts`\n')).toBe('Fixed rounding in cart.ts')
  expect(replyEnd('Done:\n```ts\nconst a = 1\n```\n')).toBe('Done:')
  expect(replyEnd('See [the PR](https://example.test/pr/1).')).toBe('See the PR.')
  expect(replyEnd('1. Ran the tests\n2. All 12 pass')).toBe('All 12 pass')
  expect(replyEnd('---\n\n')).toBe(undefined)
  expect(replyEnd('x'.repeat(400))?.length).toBe(160)
})
