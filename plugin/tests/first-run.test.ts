import { expect, test } from 'claude-code/testing'

import { welcomeOnce } from '../src/mirror/notices'
import { noticeHost } from './notices-fakes'

// On 2.1.335, which draws a mod's notices; 2.1.339 is in mirror-notices-339.test.ts.

test('the first session with no phone says once how to pair, and never again on that computer', async () => {
  const { $, rows, logged } = noticeHost('2.1.335')
  await welcomeOnce($, false)
  await welcomeOnce($, false)
  expect(rows).toEqual(['afar: ready. Type /afar to pair your phone.'])
  expect(logged).toEqual([])
})

test('a computer that already has a phone is not told how to pair', async () => {
  const { $, rows, logged } = noticeHost('2.1.335')
  await welcomeOnce($, true)
  expect([rows, logged]).toEqual([[], []])
})
