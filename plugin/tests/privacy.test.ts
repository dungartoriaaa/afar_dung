import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import {
  isAlsoVisible, remoteControlLine, remoteControlState, ROW_KEY, SETTING, TURN_OFF_ACTION, turnOffQuestion, turnOffRemoteControl,
  withSetting, type RemoteControlState,
} from '../src/privacy/remote-control'
import { isSshWithoutTmux, SSH_WARNING } from '../src/privacy/ssh'

// What Afar reads of Claude Code's Remote Control (the merged settings, the
// /config row, the surfaces drawing the session) and the one change it makes,
// after a yes on this computer. Settings paths are placeholders.

const HOME = '/home/someone'
const FILE = `${HOME}/.claude/settings.json`

type Fake = {
  settings?: Record<string, unknown>
  /** The /config rows; absent, the call is missing. */
  rows?: { key: string; value: unknown; isLocked?: boolean }[]
  surfaces?: string[]
  env?: Record<string, string>
  files?: Record<string, string>
  answer?: string
}

function engine(fake: Fake) {
  const files = new Map(Object.entries(fake.files ?? {}))
  const asked: { question: string; options: string[] }[] = []
  const $ = {
    settings: { read: async () => fake.settings ?? {} },
    ...(fake.rows && { config: { list: async () => fake.rows!.map(row => ({ label: row.key, kind: 'choice', isLocked: false, ...row })) } }),
    session: { surfaces: async () => fake.surfaces ?? ['terminal'] },
    env: { get: async (name: string) => ({ HOME, TEMP: '/tmp', ...fake.env } as Record<string, string>)[name] },
    fs: {
      read: async (path: string) => { if (!files.has(path)) throw new Error('ENOENT'); return files.get(path)! },
      write: async (path: string, text: string) => { files.set(path, text) },
    },
    ui: {
      ask: async (question: string, options: { options: string[] }) => {
        asked.push({ question, options: options.options })
        if (fake.answer === undefined) throw new Error('dismissed')
        return fake.answer
      },
    },
  } as unknown as EngineInterface
  return { $, files, asked }
}

const row = (value: unknown) => [{ key: 'theme', value: 'dark' }, { key: ROW_KEY, value }]

test('Remote Control reads off from disableRemoteControl, before any /config row', async () => {
  expect(await remoteControlState(engine({ settings: { [SETTING]: true }, rows: row('true') }).$)).toBe('off')
})

test('the /config row says whether every session connects, it can still be connected, or the organization turned it off', async () => {
  const cases: [unknown, RemoteControlState][] = [['true', 'every'], ['false', 'allowed'], ['default', 'allowed'], ['disabled', 'org-off']]
  for (const [value, state] of cases) expect(await remoteControlState(engine({ rows: row(value) }).$)).toBe(state)
})

test('no Remote Control row means this sign-in cannot use it, and a Claude Code without /config rows cannot say', async () => {
  expect(await remoteControlState(engine({ rows: [{ key: 'theme', value: 'dark' }] }).$)).toBe('unavailable')
  expect(await remoteControlState(engine({}).$)).toBe('unknown')
})

test('a session is also visible when every session connects, or a Claude app draws it now, and never once it is off', async () => {
  expect(await isAlsoVisible(engine({ rows: row('true') }).$)).toBe(true)
  expect(await isAlsoVisible(engine({ rows: row('false'), surfaces: ['terminal', 'mobile'] }).$)).toBe(true)
  expect(await isAlsoVisible(engine({ rows: row('false') }).$)).toBe(false)
  expect(await isAlsoVisible(engine({ settings: { [SETTING]: true }, surfaces: ['mobile'] }).$)).toBe(false)
  expect(await isAlsoVisible(engine({ rows: [] }).$)).toBe(false)
})

test('only every session connecting by itself is a line to fix; Claude Code default, /remote-control by hand, is a note', () => {
  expect(remoteControlLine('every').level).toBe('fix')
  expect(remoteControlLine('every').sentence).toContain('also visible in the Claude app and on claude.ai')
  expect(remoteControlLine('allowed')).toMatchObject({ level: 'note', text: expect.stringContaining('/remote-control') })
  expect(remoteControlLine('allowed').sentence).toContain('/remote-control')
  for (const state of ['off', 'org-off', 'unavailable', 'unknown'] as const) expect(remoteControlLine(state).level).toBe('ok')
  // The doctor puts the name before `text`, so it never starts with it again; the pane's sentence names it.
  for (const state of ['off', 'org-off', 'unavailable', 'every', 'allowed', 'unknown'] as const) {
    expect(remoteControlLine(state).text).not.toMatch(/^Remote Control/)
    expect(remoteControlLine(state).sentence).toContain('Remote Control')
  }
})

test('turning it off asks on this computer first, Not now first, and writes nothing without the yes', async () => {
  const { $, files, asked } = engine({ files: { [FILE]: '{ "theme": "dark" }' } })
  const done = await turnOffRemoteControl($)
  expect(done.isOff).toBe(false)
  expect(asked).toEqual([{ question: turnOffQuestion(FILE), options: ['Not now', TURN_OFF_ACTION] }])
  expect(files.get(FILE)).toBe('{ "theme": "dark" }')
})

test('after the yes it adds disableRemoteControl to the person settings file and keeps every other key', async () => {
  const { $, files } = engine({ files: { [FILE]: '{ "theme": "dark", "permissions": { "allow": ["Bash(ls)"] } }' }, answer: TURN_OFF_ACTION })
  const done = await turnOffRemoteControl($)
  expect(done).toEqual({ isOff: true, text: expect.stringContaining('Remote Control is off for every session') })
  expect(JSON.parse(files.get(FILE)!)).toEqual({ theme: 'dark', permissions: { allow: ['Bash(ls)'] }, [SETTING]: true })
})

test('a settings file that is not a JSON object is left alone, with the key to add by hand', async () => {
  const { $, files } = engine({ files: { [FILE]: '{ "theme": ' }, answer: TURN_OFF_ACTION })
  const done = await turnOffRemoteControl($)
  expect(done.isOff).toBe(false)
  expect(done.text).toContain(`Add "${SETTING}": true`)
  expect(files.get(FILE)).toBe('{ "theme": ')
  expect(withSetting(undefined)).toBe(`{\n  "${SETTING}": true\n}\n`)
  expect(withSetting('[1]')).toBeUndefined()
})

test('the tmux warning applies over SSH outside tmux or screen, and nowhere else', async () => {
  const over = (env: Record<string, string>) => isSshWithoutTmux(engine({ env }).$)
  expect(await over({ SSH_CONNECTION: '192.0.2.10 50000 192.0.2.20 22' })).toBe(true)
  expect(await over({ SSH_TTY: '/dev/pts/1' })).toBe(true)
  expect(await over({ SSH_CONNECTION: '192.0.2.10 50000 192.0.2.20 22', TMUX: '/tmp/tmux-1000/default,1,0' })).toBe(false)
  expect(await over({ SSH_TTY: '/dev/pts/1', STY: '1234.pts-1.server' })).toBe(false)
  expect(await over({})).toBe(false)
  expect(SSH_WARNING).toContain('tmux new -s claude')
})
