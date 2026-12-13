import { expect, test } from 'claude-code/testing'
import { installBrowser } from '../src/browser/index'
import { browserHooks, fakeComputer, fakeHost } from './browser-fakes'

// Claude Desktop drives Claude Code through the SDK, so its sessions start
// with isInteractive false while a person sits in them. Any other session
// that is not interactive (a `-p` run, an SDK program, an Action, an MCP
// server) may have nobody there, or a program that answers the profile and
// site questions by itself, so it gets no browser tools.

const V = '2.1.335'

test('a Claude Desktop session, not interactive by the engine, gets the browser tools', async () => {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, hosts: [fakeHost(5001, 'Work')], env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  await hooks.start(computer.$, false)
  expect(computer.registered.length).toBeGreaterThan(0)
})

test('a session that is not interactive and not Claude Desktop or VS Code gets no browser tools, nor one that names no entry point', async () => {
  const others = ['sdk-cli', 'sdk-ts', 'sdk-py', 'github-action', 'mcp', 'something-new']
  for (const env of [...others.map(entry => ({ CLAUDE_CODE_ENTRYPOINT: entry })), {}] as Record<string, string>[]) {
    const hooks = browserHooks(installBrowser)
    const computer = fakeComputer({ version: V, env })
    await hooks.start(computer.$, false)
    expect(computer.registered).toHaveLength(0)
    expect(hooks.passed).toEqual(['session.start'])
  }
})

test('a VS Code session, which starts as not interactive, gets the browser tools: a person is there', async () => {
  const hooks = browserHooks(installBrowser)
  const computer = fakeComputer({ version: V, env: { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' } })
  await hooks.start(computer.$, false)
  expect(computer.registered.length > 0).toBe(true)
})

test('an interactive session gets the browser tools whatever its entry point says', async () => {
  for (const env of [{ CLAUDE_CODE_ENTRYPOINT: 'cli' }, { CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }, {}] as Record<string, string>[]) {
    const hooks = browserHooks(installBrowser)
    const computer = fakeComputer({ version: V, env })
    await hooks.start(computer.$, true)
    expect(computer.registered.length).toBeGreaterThan(0)
  }
})
