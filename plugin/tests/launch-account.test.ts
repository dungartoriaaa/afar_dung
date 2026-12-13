import { expect, test } from 'claude-code/testing'

import { openSession, startHere } from '../src/launch'
import { serveDelegated } from '../src/launch/delegate'
import { BUILD_ID } from '../src/build'
import { DEFAULT, fakeComputer, HOME, PROFILES } from './accounts-fakes'

const SHOP = HOME + '/code/shop'

function computer() {
  const pc = fakeComputer({
    version: '2.1.335',
    env: { CLAUDE_CODE_PLUGIN_CACHE_DIR: DEFAULT + '/plugins', TMUX: '/tmp/tmux,1,0' },
    files: { [HOME + '/.claude.json']: '{}', [PROFILES + '/personal/.claude.json']: '{}' },
  })
  return pc
}

const ask = (requestId: string, fields: { account?: string; trust?: boolean; path?: string } = {}) =>
  ({ v: 1 as const, type: 'session.new' as const, requestId, path: fields.path ?? SHOP,
    ...(fields.account !== undefined && { account: fields.account }), ...(fields.trust !== undefined && { trust: fields.trust }) })

test('a phone starts a new session under the account it picked, asking about the folder as that account would', async () => {
  const pc = computer()
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  // That account never trusted the folder: the phone asks first.
  expect(await openSession(pc.$, ask('a', { account: 'personal' }))).toEqual({ reason: 'not-trusted' })
  const opened = await openSession(pc.$, ask('b', { account: 'personal', trust: true }))
  expect(opened && 'sessionId' in opened).toBe(true)
  expect(pc.launched()).toMatch(/exec 'env' 'CLAUDE_CONFIG_DIR=\/home\/me\/\.claude-profiles\/personal' 'CLAUDE_CODE_PLUGIN_CACHE_DIR=\/home\/me\/\.claude\/plugins' '\/usr\/local\/bin\/claude' --session-id /)
  // The yes is that account's, recorded in its own settings; the default profile's stay as they were.
  expect(JSON.parse(pc.text(PROFILES + '/personal/.claude.json')!).projects[SHOP].hasTrustDialogAccepted).toBe(true)
  expect(pc.text(HOME + '/.claude.json')).toBe('{}')
})

test('the default account, this session own, starts as a session with no account named does', async () => {
  const pc = computer()
  const opened = await openSession(pc.$, ask('c', { account: 'default', trust: true }))
  expect(opened && 'sessionId' in opened).toBe(true)
  expect(pc.launched()).toMatch(/exec '\/usr\/local\/bin\/claude' --session-id /)
  expect(JSON.parse(pc.text(HOME + '/.claude.json')!).projects[SHOP].hasTrustDialogAccepted).toBe(true)
})

test('an account the computer does not have, or the home folder under another account, opens nothing', async () => {
  const pc = computer()
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  expect(await openSession(pc.$, ask('d', { account: 'gone', trust: true }))).toEqual({ reason: 'no-account' })
  expect(await openSession(pc.$, ask('e', { account: 'personal', trust: true, path: HOME }))).toEqual({ reason: 'home-folder' })
  expect(pc.launched()).toBeUndefined()
})

test('a terminal can authorize Auto and Bypass only for its own account and project', async () => {
  for (const permissionMode of ['auto', 'bypassPermissions']) {
    const pc = computer()
    const folder = PROFILES + '/personal'
    await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder, addedAt: 1 }])
    Object.assign(pc.$, { settings: { read: async () => ({ skipAutoPermissionPrompt: true, skipDangerousModePermissionPrompt: true }) } })
    const request = { ...ask('no-target', { account: 'personal', trust: true }), permissionMode }
    expect(await openSession(pc.$, request)).toEqual({ reason: 'bad-setting' })
    expect(pc.launched()).toBeUndefined()
    expect(pc.text(folder + '/.claude.json')).toBe('{}')

    // A live target shares the store, but reads settings as its own engine.
    let consent = false
    let effective: object | undefined = {}
    let cwd = SHOP
    const target = { ...pc.$,
      env: { ...pc.$.env, get: async (key: string) => key === 'CLAUDE_CONFIG_DIR' ? folder : pc.env[key] },
      session: { ...pc.$.session, cwd: async () => cwd },
      settings: { read: async (options?: { source?: string }) => {
        if (options?.source === 'user') return { skipAutoPermissionPrompt: consent, skipDangerousModePermissionPrompt: consent }
        if (options?.source === 'policy') return {}
        if (!effective) throw Error('unreadable')
        return effective
      } },
    } as unknown as typeof pc.$
    await pc.$.store.set('mirror.sessions', [{ owner: 'target', build: BUILD_ID, summary: { sessionId: 'live', title: '', folder: '~/code/shop',
      status: 'idle', surface: 'cli', account: 'personal' }, seen: Date.now(), activity: 0, decisionPending: false }])
    Object.assign(pc.$.clock, { sleep: async () => {
      await serveDelegated(pc.$, 'cli', 'other', async () => { throw Error('wrong profile claimed the request') })
      await serveDelegated(target, 'cli', 'target', message => {
        if (message.type !== 'session.new') throw Error('unexpected resume')
        return startHere(target, message, 'cli')
      })
    } })
    expect(await openSession(pc.$, { ...request, requestId: 'no-consent' })).toEqual({ reason: 'bad-setting' })
    consent = true
    cwd = HOME
    expect(await openSession(pc.$, { ...request, requestId: 'stale-project' })).toEqual({ reason: 'bad-setting' })
    cwd = SHOP
    effective = undefined
    expect(await openSession(pc.$, { ...request, requestId: 'unreadable' })).toEqual({ reason: 'bad-setting' })
    effective = { permissions: { disableBypassPermissionsMode: 'disable', disableAutoMode: 'disable' } }
    expect(await openSession(pc.$, { ...request, requestId: 'policy' })).toEqual({ reason: 'bad-setting' })
    expect(pc.launched()).toBeUndefined()
    if (permissionMode === 'auto') {
      effective = { disableAutoMode: 'disable' }
      expect(await openSession(pc.$, { ...request, requestId: 'top-level-policy' })).toEqual({ reason: 'bad-setting' })
    }
    effective = {}
    Object.assign(pc.$, { settings: { read: async () => ({}) } })
    const opened = await openSession(pc.$, { ...request, requestId: 'target-accepted' })
    expect(opened && 'sessionId' in opened).toBe(true)
    expect(pc.launched()).toContain('--permission-mode ' + permissionMode)
  }
})

test('the destination terminal checks wide modes even when the phone keeps the current account', async () => {
  for (const account of ['personal', undefined]) {
    for (const permissionMode of ['auto', 'bypassPermissions']) {
      const pc = computer()
      const folder = PROFILES + '/personal'
      pc.env.CLAUDE_CONFIG_DIR = folder
      await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder, addedAt: 1 }])
      const consent = { skipAutoPermissionPrompt: true, skipDangerousModePermissionPrompt: true }
      Object.assign(pc.$, { settings: { read: async () => consent } })
      const path = HOME + '/code/other'
      pc.put(path + '/README', '')
      const request = { ...ask('restricted', { account, path, trust: true }), permissionMode }
      let restricted = true
      const target = { ...pc.$, session: { ...pc.$.session, cwd: async () => path },
        settings: { read: async (options?: { source?: string }) => options?.source === 'user' ? consent :
          restricted ? { permissions: { disableAutoMode: 'disable', disableBypassPermissionsMode: 'disable' } } : {} },
      } as unknown as typeof pc.$
      await pc.$.store.set('mirror.sessions', [{ owner: 'target', build: BUILD_ID, summary: { sessionId: 'live', title: '',
        folder: '~/code/other', status: 'idle', surface: 'cli', account: 'personal' }, seen: Date.now(), activity: 0, decisionPending: false }])
      Object.assign(pc.$.clock, { sleep: async () => {
        await serveDelegated(target, 'cli', 'target', message => {
          if (message.type !== 'session.new') throw Error('unexpected resume')
          return startHere(target, message, 'cli')
        })
      } })
      expect(await openSession(pc.$, request)).toEqual({ reason: 'bad-setting' })
      expect(pc.launched()).toBeUndefined()
      expect(pc.text(folder + '/.claude.json')).toBe('{}')
      restricted = false
      const opened = await openSession(pc.$, { ...request, requestId: 'accepted' })
      expect(opened && 'sessionId' in opened).toBe(true)
      expect(pc.launched()).toContain('--permission-mode ' + permissionMode)
    }
  }
})
