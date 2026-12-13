import type { EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installMirror } from '../src/mirror/index'
import { renamedTo } from '../src/mirror/rename'
import { registry } from '../src/mirror/registry'
import { localStore } from './mirror-store'
import { fakeComputer } from './accounts-fakes'
import type { Identity } from '../src/contracts/identity'

const told = (name: string) => '<system-reminder>\nThe user named this session "' + name +
  '". This may indicate the session\'s focus or intent.\n</system-reminder>'

test('renamedTo reads the new name from either build\'s answer to /rename', () => {
  // 2.1.335: nothing printed, the model told in context.
  expect(renamedTo({ context: [told('Plans')] }, 'Plans')).toBe('Plans')
  // 2.1.345: printed, no context.
  expect(renamedTo({ text: 'Session renamed to: Plans' }, 'Plans')).toBe('Plans')
  // 2.1.345, another live session holds the name: the one this session got.
  expect(renamedTo({ text: 'Another live session on this machine goes by "Plans", so this session is now "Plans 2". Use /rename to pick a different name.' }, 'Plans'))
    .toBe('Plans 2')
  // No rename: the current name shown, an error, a refusal, or a note about another name.
  expect(renamedTo({ text: 'Session is named: Plans' }, '')).toBeUndefined()
  expect(renamedTo({ text: 'Can\'t rename a teammate session. The team leader sets teammate names.' }, 'Plans')).toBeUndefined()
  expect(renamedTo({ context: [told('Other')] }, 'Plans')).toBeUndefined()
  expect(renamedTo({}, 'Plans')).toBeUndefined()
})

test('a /rename typed at the terminal reaches the phone list on 2.1.345 as on 2.1.335', async () => {
  for (const answer of [{ text: 'Session renamed to: Plans' }, { context: [told('Plans')] }]) {
    const { $ } = fakeComputer({ version: '2.1.335' })
    const id = await $.session.id()
    Object.assign($.session, { info: async () => ({ state: { status: 'idle' } }), surface: async () => 'terminal', messages: async () => [] })
    Object.assign($, { store: localStore(), ui: { status() {} }, command: { run: async () => ({}) },
      clock: { every: () => ({ cancel() {} }), after: () => ({ cancel() {} }) } })
    const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair', label: 'Phone' }] } as unknown as Identity
    const hooks = new Map<string, (host: EngineInterface, event: object, next: (e: object) => Promise<object>) => Promise<unknown>>()
    installMirror(((name: string, match: object, hook?: unknown) => {
      if (name === 'classic.SessionStart') hooks.set(name, match as never)
      if (name === 'command.run' && 'command' in match && match.command === 'rename') hooks.set('rename', hook as never)
    }) as unknown as On, { identity, relayUrl: 'http://127.0.0.1:8787' })
    await hooks.get('classic.SessionStart')!($, { session_id: id, session_title: 'Generated title', source: 'startup' }, async () => ({}))
    expect((await registry($).list())[0]?.title).toBe('Generated title')
    await hooks.get('rename')!($, { command: 'rename', args: ' Plans ' }, async () => answer)
    for (let i = 0; i < 50; i++) await Promise.resolve()
    expect((await registry($).list())[0]?.title).toBe('Plans')
  }
})
