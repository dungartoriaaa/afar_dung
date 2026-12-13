import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { versionedStore, versionOf } from '../src/compat/store'
import { lockCommands } from './compat-lock'

// A host as Claude Code before 2.1.335 has it: plain store calls, no versions.
// Each write yields once, so two writers interleave as two processes would.
function olderHost() {
  const values = new Map<string, unknown>()
  const lock = lockCommands()
  return {
    session: { version: async () => ({ version: '2.1.300' }) },
    store: {
      get: async (key: string) => structuredClone(values.get(key)),
      async set(key: string, value: unknown) {
        await Promise.resolve()
        values.set(key, structuredClone(value))
      },
      delete: async (key: string) => { values.delete(key) },
      keys: async () => [...values.keys()],
    },
    env: { get: async () => undefined },
    process: { run: async (argv: string[]) => lock.run(argv) ?? { exitCode: 127, stdout: '', stderr: '' } },
    fs: lock.fs,
    clock: { sleep: async () => {} },
  } as unknown as EngineInterface
}

test('without versions in the store, a key never written reads version 0 and a value its fingerprint', async () => {
  const store = versionedStore(olderHost())
  expect(await store.get('k', { isVersioned: true })).toEqual({ value: undefined, version: 0 })
  expect((await store.set('k', { a: 1 }, { ifVersion: 0 })).isSet).toBe(true)
  const held = await store.get('k', { isVersioned: true })
  expect(held).toEqual({ value: { a: 1 }, version: versionOf({ a: 1 }) })
  expect(held.version).not.toBe(0)
  expect((await store.set('k', { a: 2 }, { ifVersion: 0 })).isSet).toBe(false)
  expect(await store.get('k')).toEqual({ a: 1 })
})

test('two writers adding at once lose nothing, and a delete lands only at the version read', async () => {
  const host = olderHost()
  const store = versionedStore(host)
  async function add(times: number) {
    for (let i = 0; i < times; i++) {
      for (;;) {
        const held = await store.get('count', { isVersioned: true })
        if ((await store.set('count', ((held.value as number | undefined) ?? 0) + 1, { ifVersion: held.version })).isSet) break
      }
    }
  }
  await Promise.all([add(20), add(20)])
  expect(await store.get('count')).toBe(40)

  const held = await store.get('count', { isVersioned: true })
  await store.set('count', 41)
  expect((await store.delete('count', { ifVersion: held.version })).isDeleted).toBe(false)
  const now = await store.get('count', { isVersioned: true })
  expect((await store.delete('count', { ifVersion: now.version })).isDeleted).toBe(true)
  expect(await store.get('count')).toBe(undefined)
})
