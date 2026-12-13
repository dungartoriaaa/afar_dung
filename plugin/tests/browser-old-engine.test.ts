import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { connectChrome } from '../src/browser/commands'
import { installBrowser, registerTools } from '../src/browser/index'
import { browserHooks, fakeComputer, fakeHost, sha256Hex } from './browser-fakes'

// The browser on 2.1.287: no tool.run, so no browser tools at all (a tool
// served at tool.call would skip Claude Code's permission check), and no
// helper download.

const V = '2.1.287'

test('2.1.287 offers no browser tools: without tool.run they would skip the permission check of Claude Code', async () => {
  const hooks = browserHooks(installBrowser)
  const work = fakeHost(5001, 'Work')
  const computer = fakeComputer({ version: V, hosts: [work], answers: [] })
  await hooks.start(computer.$)
  expect(computer.registered).toHaveLength(0)
  expect(work.calls).toEqual([])
})

test('an engine whose $ has no tool registration simply offers no browser tools, and the session starts', async () => {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V })
  const bare = { ...computer.$, tool: undefined } as unknown as EngineInterface
  expect(await registerTools(bare)).toBe(false)
  await hooks.start(bare)
  expect(hooks.passed).toEqual(['session.start'])
})

test('2.1.287 downloads no helper: it says which Claude Code does, and runs nothing', async () => {
  const helper = btoa('a pretend helper')
  const computer = fakeComputer({ version: V, machine: { sysname: 'Windows_NT', machine: 'x86_64' }, download: { base64: helper } })
  const pin = { version: '0.2.0', baseUrl: 'https://github.com/nk-batman21/afar/releases/download/core-v0.2.0/',
    sha256: { 'x86_64-pc-windows-msvc': await sha256Hex(helper) } }
  expect(await connectChrome(computer.$, pin)).toContain('Claude Code 2.1.328 or later, where Claude can use Chrome; this is 2.1.287')
  expect(computer.ran).toEqual([])
})
