import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { registerRelayTools } from '../src/own-relay/tools'

// Before 2.1.328 the relay tools are not offered, as the browser tools are not.

test('2.1.287 offers no relay tools', async () => {
  const registered: unknown[] = []
  const $ = {
    session: { version: async () => ({ version: '2.1.287' }) },
    tool: { register: async (spec: unknown) => { registered.push(spec) } },
  } as unknown as EngineInterface
  expect(await registerRelayTools($)).toBe(false)
  expect(registered).toEqual([])
})
