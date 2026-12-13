import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { firstInput } from '../src/launch/headless'
import { launchSettings, modeRows, newSessionRows, settingArguments } from '../src/launch/settings'
import { claudeArguments } from '../src/launch/terminal'
import { desktopLaunchChoices, launchModeChoices } from '../src/mirror/modes'

// What a new session from the phone may start with (launch/settings.ts): the
// rows offered with the projects, the check when the ask comes, the flags.

const S = '11111111-1111-4111-8111-111111111111'

/** An engine whose model menu, built-ins and settings are as given. */
function engine(options: {
  models?: string[]; isLocked?: boolean; effort?: boolean; defaultMode?: string; bypassOff?: boolean
  /** The source whose settings hold the person's yes to Bypass permissions; `local` does not count for Claude Code. */
  bypassYes?: 'user' | 'policy' | 'local'; autoYes?: boolean
} = {}) {
  const { models = ['default', 'opus', 'sonnet[1m]', 'bad name'], isLocked = false, effort = true } = options
  const permissions = {
    ...(options.defaultMode && { defaultMode: options.defaultMode }),
    ...(options.bypassOff && { disableBypassPermissionsMode: 'disable' }),
  }
  const sources: Record<string, Record<string, unknown>> = {
    user: { ...(options.bypassYes === 'user' && { skipDangerousModePermissionPrompt: true }), ...(options.autoYes && { skipAutoPermissionPrompt: true }) },
    policy: options.bypassYes === 'policy' ? { skipDangerousModePermissionPrompt: true } : {},
  }
  return {
    config: { list: async () => [{ key: 'model', label: 'Model', kind: 'choice', value: 'default', options: models, isLocked }] },
    command: { list: async () => (effort ? [{ name: 'effort', source: 'builtin', description: '' }] : []) },
    settings: { read: async (args?: { source?: string }) => (args?.source ? sources[args.source] ?? {} : {
      permissions, ...(options.bypassYes && { skipDangerousModePermissionPrompt: true }), ...(options.autoYes && { skipAutoPermissionPrompt: true }),
    }) },
    // A terminal host: a Desktop one would read the build, which a process reads once (compat/features.ts).
    env: { get: async () => undefined },
  } as unknown as EngineInterface
}

const ALLOWED = { isBypassOff: false, isBypassAccepted: true, isAutoAccepted: true }
const FRESH = { isBypassOff: false, isBypassAccepted: false, isAutoAccepted: false }

test('a new terminal session may start in every mode Claude Code takes, Bypass and Auto once accepted on the computer', () => {
  expect(launchModeChoices('default', ALLOWED)).toEqual([
    { value: 'default' }, { value: 'acceptEdits' }, { value: 'plan' }, { value: 'auto' }, { value: 'bypassPermissions' },
  ])
  // Never accepted here: Claude Code would ask the person at the computer first, so the phone cannot.
  expect(launchModeChoices('default', FRESH)).toEqual([
    { value: 'default' }, { value: 'acceptEdits' }, { value: 'plan' }, { value: 'auto', disabled: 'consent' },
    { value: 'bypassPermissions', disabled: 'consent' },
  ])
  // An explicit start needs consent even when the settings name that mode as the default.
  expect(launchModeChoices('acceptEdits', { ...ALLOWED, isBypassOff: true }).at(-1)).toEqual({ value: 'bypassPermissions', disabled: 'settings' })
  expect(launchModeChoices('bypassPermissions', FRESH).at(-1)).toEqual({ value: 'bypassPermissions', disabled: 'consent' })
  expect(launchModeChoices('auto', FRESH).find(c => c.value === 'auto')).toEqual({ value: 'auto', disabled: 'consent' })
  expect(launchModeChoices('dontAsk', FRESH).map(c => c.value)).toEqual(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions', 'dontAsk'])
})

test('a new Desktop session lists Desktop\'s menu, capped at the mode of the session Afar runs in', () => {
  expect(desktopLaunchChoices('default', 'bypassPermissions', false)).toEqual([
    { value: 'auto', recommended: true }, { value: 'default' }, { value: 'acceptEdits' }, { value: 'plan' }, { value: 'bypassPermissions' },
  ])
  // Desktop's start tool refuses a mode above the calling session's.
  expect(desktopLaunchChoices('default', 'acceptEdits', false).map(c => [c.value, c.disabled]))
    .toEqual([['auto', 'host'], ['default', undefined], ['acceptEdits', undefined], ['plan', undefined], ['bypassPermissions', 'host']])
  // Don't ask is not Desktop's: listed greyed where it is the computer's default; Bypass turned off says so.
  expect(desktopLaunchChoices('dontAsk', undefined, true).map(c => [c.value, c.disabled]))
    .toEqual([['auto', undefined], ['default', undefined], ['acceptEdits', undefined], ['plan', undefined], ['bypassPermissions', 'settings'],
      ['dontAsk', 'desktop']])
})

test('the rows offered: the model menu in plain words, effort where /effort is the built-in, and the modes', async () => {
  expect(await newSessionRows(engine())).toEqual([
    { key: 'model', label: 'Model', kind: 'choice', value: 'default', options: ['default', 'opus', 'sonnet[1m]'],
      choices: [{ value: 'default' }, { value: 'opus' }, { value: 'sonnet[1m]', group: 'more' }] },
    { key: 'effort', label: 'Effort', kind: 'choice', value: '', options: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', environment: 'terminal',
      options: ['default', 'acceptEdits', 'plan'], choices: launchModeChoices('default', FRESH) },
    { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', environment: 'desktop',
      options: ['auto', 'default', 'acceptEdits', 'plan', 'bypassPermissions'], choices: desktopLaunchChoices('default', undefined, false) },
  ])
  // A locked model and no /effort: neither is offered.
  expect((await newSessionRows(engine({ isLocked: true, effort: false }))).map(r => r.key)).toEqual(['permissionMode', 'permissionMode'])
  // An engine that cannot say anything still offers the modes Claude Code starts in by default.
  expect((await newSessionRows({} as EngineInterface)).map(r => [r.key, r.value, r.environment]))
    .toEqual([['permissionMode', 'default', 'terminal'], ['permissionMode', 'default', 'desktop']])
})

test('Bypass and Auto open once the person accepted them in the settings Claude Code counts, and Desktop\'s row comes first in Desktop', async () => {
  const terminal = async ($: EngineInterface) => (await newSessionRows($)).find(r => r.key === 'permissionMode' && r.environment === 'terminal')
  expect((await terminal(engine({ bypassYes: 'user', autoYes: true })))?.options).toEqual(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'])
  expect((await terminal(engine({ bypassYes: 'policy' })))?.options).toContain('bypassPermissions')
  // A yes kept in the folder's local settings does not count for Claude Code, so it does not here.
  expect((await terminal(engine({ bypassYes: 'local' })))?.options).not.toContain('bypassPermissions')
  // In Claude Desktop its row comes first; the computer's default stands where the session Afar runs in allows it.
  const desktop = modeRows('desktop', 'default', FRESH, 'acceptEdits')
  expect(desktop.map(r => [r.environment, r.value])).toEqual([['desktop', 'default'], ['terminal', 'default']])
  expect(desktop[0]?.options).toEqual(['default', 'acceptEdits', 'plan'])
  // A default above it starts at the session's own mode, which Desktop would give without the field.
  expect(modeRows('desktop', 'bypassPermissions', FRESH, 'acceptEdits')[0]?.value).toBe('acceptEdits')
})

test('the phone choices are checked again when the ask comes; one not offered refuses the start', async () => {
  const $ = engine({ defaultMode: 'acceptEdits' })
  expect(await launchSettings($, {})).toEqual({})
  expect(await launchSettings($, { model: 'opus', effort: 'high', permissionMode: 'plan' }))
    .toEqual({ model: 'opus', effort: 'high', permissionMode: 'plan' })
  // The target folder can have a different default, so carry even a pick matching this computer's default.
  expect(await launchSettings($, { permissionMode: 'acceptEdits' })).toEqual({ permissionMode: 'acceptEdits' })
  for (const stale of [{ model: 'haiku' }, { model: 'bad name' }, { effort: 'auto' }, { permissionMode: 'bypassPermissions' },
    { permissionMode: 'auto' }, { permissionMode: 'dontAsk' }]) {
    expect(await launchSettings($, stale)).toBe(false)
  }
  expect(await launchSettings(engine({ effort: false }), { effort: 'high' })).toBe(false)
  // Accepted on the computer, a terminal start takes Bypass as Claude Code's flag.
  expect(await launchSettings(engine({ bypassYes: 'user' }), { permissionMode: 'bypassPermissions' }, 'cli'))
    .toEqual({ permissionMode: 'bypassPermissions' })
  // Desktop's row: always carried, since Desktop would otherwise inherit the calling session's mode; Don't ask refused.
  expect(await launchSettings($, { permissionMode: 'acceptEdits' }, 'desktop')).toEqual({ permissionMode: 'acceptEdits' })
  expect(await launchSettings($, { permissionMode: 'bypassPermissions' }, 'desktop')).toEqual({ permissionMode: 'bypassPermissions' })
  expect(await launchSettings(engine({ defaultMode: 'dontAsk' }), { permissionMode: 'dontAsk' }, 'desktop')).toBe(false)
})

test('a Desktop launch rechecks the calling session after its advertised mode changes', async () => {
  const $ = engine({ bypassYes: 'user', autoYes: true })
  let mode = 'bypassPermissions'
  Object.assign($, {
    env: { get: async (key: string) => key === 'CLAUDE_CODE_ENTRYPOINT' ? 'claude-desktop' : undefined },
    state: { get: async (ref: { plugin: string; key: string }) => ({
      value: ref.plugin === 'engine' && ref.key === 'mode' ? mode : undefined, version: 1,
    }) },
  })
  const offered = (await newSessionRows($)).find(row => row.environment === 'desktop')
  expect(offered?.options).toContain('auto')
  mode = 'plan'
  expect(await launchSettings($, { permissionMode: 'auto' }, 'desktop')).toBe(false)
  expect(await launchSettings($, { permissionMode: 'default' }, 'desktop')).toBe(false)
  expect(await launchSettings($, { permissionMode: 'plan' }, 'desktop')).toEqual({ permissionMode: 'plan' })
  expect(await launchSettings($, { permissionMode: 'auto' }, 'cli')).toEqual({ permissionMode: 'auto' })
})

test('Auto and Bypass each require their own consent at a terminal launch', async () => {
  const bypassOnly = engine({ bypassYes: 'policy' })
  const autoOnly = engine({ autoYes: true })
  expect(await launchSettings(bypassOnly, { permissionMode: 'auto' }, 'cli')).toBe(false)
  expect(await launchSettings(autoOnly, { permissionMode: 'bypassPermissions' }, 'cli')).toBe(false)
  expect(await launchSettings(autoOnly, { permissionMode: 'auto' }, 'cli')).toEqual({ permissionMode: 'auto' })
  expect(await launchSettings(engine({ bypassYes: 'user', bypassOff: true }), { permissionMode: 'bypassPermissions' }, 'cli')).toBe(false)
})

test('unreadable user settings leave terminal consent unconfirmed, while readable policy consent still counts for Bypass', async () => {
  const $ = engine()
  let policyConsent = false
  Object.assign($.settings, { read: async (options?: { source?: string }) => {
    if (options?.source === 'user') throw Error('unavailable')
    if (options?.source === 'policy') return { skipDangerousModePermissionPrompt: policyConsent }
    return { skipAutoPermissionPrompt: true, skipDangerousModePermissionPrompt: true }
  } })
  const terminal = async () => (await newSessionRows($)).find(row => row.environment === 'terminal')?.options
  expect(await terminal()).toEqual(['default', 'acceptEdits', 'plan'])
  policyConsent = true
  expect(await terminal()).toEqual(['default', 'acceptEdits', 'plan', 'bypassPermissions'])
  expect(await launchSettings($, { permissionMode: 'auto' }, 'cli')).toBe(false)
})

test('the settings follow the session flags, each its own argument', () => {
  expect(settingArguments({ model: 'sonnet[1m]', effort: 'max', permissionMode: 'plan' }))
    .toEqual(['--model', 'sonnet[1m]', '--effort', 'max', '--permission-mode', 'plan'])
  expect(claudeArguments(S, undefined, { permissionMode: 'plan' })).toEqual(['--session-id', S, '--permission-mode', 'plan'])
  expect(claudeArguments(S, S, {})).toEqual(['--resume', S])
})

test('terminal Bypass requires readable effective policy, even after the warning was accepted', async () => {
  const $ = engine({ bypassYes: 'user' })
  const read = $.settings.read.bind($.settings)
  Object.assign($.settings, { read: async (options?: { source: 'user' | 'policy' }) => {
    if (!options) throw Error('effective settings unavailable')
    return read(options as never)
  } })
  expect(await launchSettings($, { permissionMode: 'bypassPermissions' }, 'cli')).toBe(false)

  const disabled = engine({ defaultMode: 'bypassPermissions', bypassYes: 'user', bypassOff: true })
  const row = (await newSessionRows(disabled)).find(r => r.environment === 'terminal')!
  expect(row.value).toBe('default')
  expect(row.options).not.toContain('bypassPermissions')
  expect(await launchSettings(disabled, { permissionMode: 'bypassPermissions' }, 'cli')).toBe(false)
})

test('the first input line of a session with no window is a stream-json user message in ASCII alone', () => {
  const line = firstInput('Sửa lỗi "giỏ hàng" 🛒\nnow')!
  expect(/^[\x20-\x7e]*$/.test(line)).toBe(true)
  expect(JSON.parse(line)).toEqual({ type: 'user', message: { role: 'user', content: 'Sửa lỗi "giỏ hàng" 🛒\nnow' } })
  // Too long for a Windows variable: the session starts without it, and the phone sends it.
  expect(firstInput('ữ'.repeat(6_000))).toBeUndefined()
})
