import { expect, test } from 'claude-code/testing'

import { noteOnComputer } from '../src/mirror/notices'
import { noticeHost } from './notices-fakes'

// Up to 2.1.335 the terminal draws a mod's notice; 2.1.339 is in mirror-notices-339.test.ts.

test('before 2.1.339 a note is one dim notice under afar\'s name, never a logged line too', async () => {
  const { $, rows, types, logged, drawn } = noticeHost('2.1.335')
  await noteOnComputer($, 'allowed on iPhone')
  await noteOnComputer($, 'sent from iPad')
  expect(rows).toEqual(['afar: allowed on iPhone', 'afar: sent from iPad'])
  expect(types).toEqual(['system', 'system'])
  expect(logged).toEqual([])
  expect(drawn()).toEqual(['afar: allowed on iPhone', 'afar: sent from iPad'])
})

test('a notice the host refuses costs the note, not the action it describes', async () => {
  const { $ } = noticeHost('2.1.335')
  const refusing = { ...$, session: { ...$.session, append: async () => { throw new Error('refused') } } } as typeof $
  expect(await noteOnComputer(refusing, 'denied on iPhone')).toBeUndefined()
})
