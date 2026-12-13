import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { phoneControls } from '../src/mirror/controls'
import { modeChoices, modeName, widens } from '../src/mirror/modes'

// Every engine in this file is a build before 2.1.335, which publishes no engine
// mode. The build is read once per process, so the 2.1.335 shape is tested in
// mirror-controls.test.ts.

test('the phone lists the modes in the computer\'s order and may pick only the current one and what a built-in reaches', () => {
  const plan = new Set(['plan'])
  expect(modeChoices('default', plan, false)).toEqual([
    { value: 'default' }, { value: 'acceptEdits', disabled: 'computer' }, { value: 'plan' },
    { value: 'bypassPermissions', disabled: 'start' },
  ])
  // Bypass, once current, is shown as it is; turned off by the settings, the reason says so.
  expect(modeChoices('bypassPermissions', plan, true).map(c => [c.value, c.disabled]))
    .toEqual([['default', 'computer'], ['acceptEdits', 'computer'], ['plan', undefined], ['bypassPermissions', undefined]])
  expect(modeChoices('default', new Set(), true).at(-1)).toEqual({ value: 'bypassPermissions', disabled: 'settings' })
  // Auto only while current; a mode outside the cycle at the end.
  expect(modeChoices('auto', new Set(), false).map(c => c.value)).toEqual(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'])
  expect(modeChoices('dontAsk', new Set(), false).map(c => c.value))
    .toEqual(['default', 'acceptEdits', 'plan', 'bypassPermissions', 'dontAsk'])
  expect([modeName('acceptEdits'), modeName('bypassPermissions'), modeName('dontAsk')]).toEqual(['Accept edits', 'Bypass permissions', 'dontAsk'])
})

test('in Desktop every mode its tool takes is listed, and one that does more is confirmed on the computer', () => {
  // In Claude Desktop's own menu order: Auto (Recommended), Manual, Accept edits, Plan, Bypass permissions.
  expect(modeChoices('default', new Set(), false, true)).toEqual([
    { value: 'auto', confirm: 'computer', recommended: true }, { value: 'default' }, { value: 'acceptEdits', confirm: 'computer' },
    { value: 'plan' }, { value: 'bypassPermissions', confirm: 'computer' },
  ])
  expect(modeChoices('auto', new Set(), true, true).map(c => [c.value, c.disabled ?? c.confirm]))
    .toEqual([['auto', undefined], ['default', undefined], ['acceptEdits', undefined], ['plan', undefined], ['bypassPermissions', 'settings']])
  // A mode Desktop's tool does not take shows while current, and every mode it takes is offered from it.
  expect(modeChoices('dontAsk', new Set(), false, true).map(c => [c.value, c.confirm]))
    .toEqual([['auto', 'computer'], ['default', undefined], ['acceptEdits', 'computer'], ['plan', undefined],
      ['bypassPermissions', 'computer'], ['dontAsk', undefined]])
  // Desktop's order of what a mode does without asking; a mode it does not know counts as the most.
  expect([widens('plan', 'default'), widens('default', 'plan'), widens('acceptEdits', 'auto'), widens('bypassPermissions', 'auto')])
    .toEqual([true, false, true, false])
  expect([widens('default', 'later'), widens('later', 'plan'), widens('dontAsk', 'default')]).toEqual([true, true, false])
})

function oldEngine(answer: string | undefined) {
  const ran: string[] = []
  let stateRead = false
  const host = {
    mcp: { call: async () => { throw new Error('Desktop is not asked before 2.1.335') } },
    session: { version: async () => ({ version: '2.1.323' }) },
    state: { get: async () => { stateRead = true; return { value: 'acceptEdits', version: 1 } } },
    settings: { read: async () => ({}) },
    command: {
      list: async () => [{ name: 'plan', description: 'Turn on plan mode', source: 'builtin' }],
      run: async (input: { command: string }) => { ran.push(input.command); return answer === undefined ? {} : { text: answer } },
    },
    config: { list: async () => [] },
  } as unknown as EngineInterface
  return { controls: phoneControls(host), ran, stateRead: () => stateRead }
}

/** The built-in a change runs, run as the engine would once the session is idle; else the refusal as it came. */
async function applied(change: Promise<unknown>) {
  const queued = await change
  return typeof queued === 'object' && queued !== null && 'run' in queued ? (queued as { run(): Promise<unknown> }).run() : queued
}

test('before 2.1.335 the mode comes from the hooks alone, and the built-in\'s answer says whether plan mode came on', async () => {
  const on = oldEngine('Enabled plan mode')
  const [row] = await on.controls.rows('default')
  expect([row?.value, row?.options]).toEqual(['default', ['default', 'plan']])
  // Checked when the phone asks; nothing runs until the caller runs the built-in.
  const queued = await on.controls.set('permissionMode', 'plan', 'default')
  expect(on.ran).toEqual([])
  expect(await applied(Promise.resolve(queued))).toEqual({ command: 'plan', args: '', text: 'Enabled plan mode', mode: 'plan' })
  // Still refused from a mode the hooks report, whatever the phone believed.
  expect(await on.controls.set('permissionMode', 'bypassPermissions', 'default')).toBe(false)
  expect(await on.controls.set('permissionMode', 'acceptEdits', 'default')).toBe(false)
  expect(on.ran).toEqual(['plan'])
  expect(on.stateRead()).toBe(false)

  // An answer that does not name plan mode (a refusal) leaves the mode as it was.
  const refused = oldEngine('Not available while a dialog is open')
  expect(await applied(refused.controls.set('permissionMode', 'plan', 'acceptEdits')))
    .toEqual({ command: 'plan', args: '', text: 'Not available while a dialog is open' })
  const silent = oldEngine(undefined)
  expect(await applied(silent.controls.set('permissionMode', 'plan', 'acceptEdits'))).toEqual({ command: 'plan', args: '' })
  // No mode heard yet: nothing to judge a change by.
  expect(await silent.controls.set('permissionMode', 'plan', undefined)).toBe(false)
  expect(await silent.controls.rows(undefined)).toEqual([])
})

test('before 2.1.335 only the engine\'s own words for plan mode on count, never a refusal or a plan that names it', async () => {
  // As 2.1.287 and 2.1.335 word them; a plan already written prints instead, and a hook then says the mode.
  const answers: [string, boolean][] = [
    ['Enabled plan mode', true],
    ['Turned on plan mode', true],
    ['Already in plan mode. No plan written yet.', true],
    ['Enabled plan mode locally, but the cloud session didn’t confirm the switch in time', true],
    ['The cloud session couldn’t switch to plan mode, so your description was not sent: tidy up', false],
    ['Current Plan\n\n1. Stay in plan mode until the tests pass', false],
    ['Plan mode is not available here', false],
  ]
  for (const [answer, isOn] of answers) {
    const engine = oldEngine(answer)
    const result = await applied(engine.controls.set('permissionMode', 'plan', 'default')) as { mode?: string }
    expect([answer, result.mode]).toEqual([answer, isOn ? 'plan' : undefined])
  }
})
