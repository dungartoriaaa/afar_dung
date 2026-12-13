import { describe, expect, test } from 'claude-code/testing'

import { isAtLeast } from '../src/engine'

describe('engine version gate', () => {
  test('compares the numeric core only', () => {
    expect(isAtLeast('2.1.335', '2.1.335')).toBe(true)
    expect(isAtLeast('2.1.340-dev.20261210.t101500.sha1a2b3c4', '2.1.335')).toBe(true)
    expect(isAtLeast('2.2.0', '2.1.335')).toBe(true)
    expect(isAtLeast('2.1.332', '2.1.335')).toBe(false)
    expect(isAtLeast('garbage', '2.1.335')).toBe(false)
  })
})
