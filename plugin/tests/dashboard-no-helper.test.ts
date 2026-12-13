import { expect, test } from 'claude-code/testing'

import { dashboardCommand, NO_HELPER_TEXT } from '../src/dashboard/index'
import type { DashboardActions } from '../src/dashboard/routes'
import { fakeComputer } from './browser-fakes'

// `/afar dashboard` runs in afar-core. Without it the one line back says so
// kindly and points to the pane, with no setting to chase.

test('without the helper /afar dashboard answers one friendly line that points to the pane, and starts nothing', async () => {
  const computer = fakeComputer({ version: '2.1.335' })
  const text = await dashboardCommand(computer.$, '', {} as DashboardActions)
  expect(text).toBe(NO_HELPER_TEXT)
  expect(text).toContain('/afar shows your phones, relay and accounts in the Afar pane')
  expect(text).not.toMatch(/AFAR_CORE_BIN|\n/)
  expect(computer.ran).toEqual([])
})
