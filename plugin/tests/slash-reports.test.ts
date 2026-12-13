import type { CommandInfo, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { phoneControls } from '../src/mirror/controls'

const styleReport: CommandInfo = { name: 'output-style', source: 'builtin', description: 'List output styles or switch to one' }

function fixture(listed: CommandInfo[]) {
  const calls: { command: string; args?: string }[] = []
  const controls = phoneControls({ command: {
    list: async () => listed,
    run: async (input: { command: string; args?: string }) => {
      calls.push(input)
      return { text: 'Output style: default\n\nAvailable styles:\n- default (current)' }
    },
  } } as unknown as EngineInterface)
  return { controls, calls }
}

test('the phone lists the output-style report and runs only its no-argument form', async () => {
  const { controls, calls } = fixture([styleReport])
  expect(await controls.commands()).toEqual([{ ...styleReport, description: 'List output styles' }])
  expect((await controls.run('output-style', '   '))?.text).toContain('Available styles:')
  for (const args of ['explanatory', '--help', ' default ']) expect(await controls.run('OUTPUT-STYLE', args)).toBeUndefined()
  expect(calls).toEqual([{ command: 'output-style' }])
})

test('a settings-panel variant or a newly shadowed report cannot run', async () => {
  const listed = [styleReport]
  const { controls, calls } = fixture(listed)
  expect((await controls.commands()).map(c => c.name)).toEqual(['output-style'])
  for (const other of [
    { ...styleReport, description: 'Output style moved to /config' },
    { ...styleReport, name: 'Output-Style', source: 'user' as const },
    { ...styleReport, source: 'plugin' as const },
  ]) {
    listed.push(other)
    expect(await controls.commands()).toEqual([])
    expect(await controls.run('output-style', undefined)).toBeUndefined()
    listed.pop()
  }
  listed[0] = { ...styleReport, description: 'Output style moved to /config' }
  expect(await controls.run('output-style', undefined)).toBeUndefined()
  expect(calls).toEqual([])
})

test('native panels, the removed agent wizard and an unverified todos builtin stay out of the picker', async () => {
  const names = ['help', 'tasks', 'btw', 'status', 'memory', 'todos', 'agents']
  const { controls, calls } = fixture(names.map(name => ({ name, source: 'builtin', description: name })))
  expect(await controls.commands()).toEqual([])
  for (const name of names) expect(await controls.run(name, 'list')).toBeUndefined()
  expect(calls).toEqual([])
})

test('no built-in that opens a screen waiting for keys at the terminal can run from a phone', async () => {
  // /usage is the Usage screen on 2.1.287 to 2.1.339, /cost and /stats its aliases; /skill-doctor the plugin
  // manager's Stats tab; /release-notes a viewer.
  const names = ['usage', 'cost', 'stats', 'skill-doctor', 'release-notes', 'plan']
  const { controls, calls } = fixture(names.map(name => ({ name, source: 'builtin', description: name })))
  expect(await controls.commands()).toEqual([])
  for (const name of names) expect(await controls.run(name, undefined)).toBeUndefined()
  expect(calls).toEqual([])
})

test('/code-review runs from a phone at any level but ultra, which asks in a launch dialog at the terminal', async () => {
  const { controls, calls } = fixture([{ name: 'code-review', source: 'builtin', description: 'Review the current diff' }])
  for (const args of ['ultra', ' ULTRA 123 ', 'ultra --post']) expect(await controls.run('code-review', args)).toBeUndefined()
  expect(await controls.run('code-review', 'high 42')).toBeDefined()
  expect(await controls.run('code-review', undefined)).toBeDefined()
  expect(calls).toEqual([{ command: 'code-review', args: 'high 42' }, { command: 'code-review' }])
})

