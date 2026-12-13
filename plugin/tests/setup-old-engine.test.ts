import { expect, test } from 'claude-code/testing'
import { connectChrome } from '../src/browser/commands'
import { registerSetupTools, startSetup } from '../src/setup/index'
import { fakeComputer } from './browser-fakes'

// The setup tools on 2.1.287: no tool.run and no helper download, so none are
// offered, as no browser tool is. The person's commands are the whole path there.

const V = '2.1.287'

test('2.1.287 offers no setup tools, and the session starts all the same', async () => {
  const computer = fakeComputer({ version: V })
  await startSetup(computer.$, true)
  expect(computer.registered).toEqual([])
  expect(await registerSetupTools(computer.$)).toBe(false)
})

test('on 2.1.287 /afar chrome connect still answers with what to do, as before the tools', async () => {
  const computer = fakeComputer({ version: V, machine: { sysname: 'Windows_NT', machine: 'x86_64' } })
  expect(await connectChrome(computer.$)).toContain('set AFAR_CORE_BIN to the full path of afar-core')
  expect(computer.ran).toEqual([])
})
