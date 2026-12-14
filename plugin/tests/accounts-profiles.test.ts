import { expect, test } from 'claude-code/testing'

import { sessionAccount } from '../src/accounts/index'
import { accountRows, addAccount, forgetAccount, switchAccount } from '../src/accounts/actions'
import { accountsList, addProfile, cleanLabel, listProfiles, recordedAccount, settingsForProfile } from '../src/accounts/profiles'
import { accountRoots } from '../src/accounts/roots'
import { hiddenText, setAccountStatus, statusText } from '../src/ui/status'
import { parseMessage } from '../src/vendor/deps.js'
import { DEFAULT, fakeComputer, HOME, PROFILES, signedIn } from './accounts-fakes'

const VERSION = '2.1.335'

test('the account Claude Code recorded: a personal plan has no organization, a named organization or a seat does', () => {
  expect(recordedAccount(JSON.parse(signedIn('me@example.com', "me@example.com's Organization"))))
    .toEqual({ email: 'me@example.com', isOrganization: false })
  expect(recordedAccount(JSON.parse(signedIn('dev@northwind.example', 'Northwind Studio'))))
    .toEqual({ email: 'dev@northwind.example', organization: 'Northwind Studio', isOrganization: true })
  // Before Claude Code fetched the roles a Team seat may have no name yet; it is still an organization's.
  expect(recordedAccount(JSON.parse(signedIn('dev@northwind.example', undefined, { seatTier: 'standard' }))))
    .toEqual({ email: 'dev@northwind.example', isOrganization: true })
  // An API key or a cloud provider records no account.
  expect(recordedAccount({ projects: {} })).toEqual({ isOrganization: false })
  expect(recordedAccount(null)).toEqual({ isOrganization: false })
})

test('a new profile gets the person settings it can use, and nothing that runs a command or carries a sign-in', () => {
  const kept = {
    model: 'opus', theme: 'dark', outputStyle: 'Explanatory', enabledPlugins: { 'afar@market': true },
    permissions: { allow: ['Bash(npm test)'], deny: ['Read(./.env)'], defaultMode: 'acceptEdits' }, sandbox: { enabled: true },
  }
  const copied = settingsForProfile(JSON.stringify({
    ...kept,
    apiKeyHelper: '/bin/key', awsAuthRefresh: 'aws sso login', awsCredentialExport: '/bin/aws-creds', otelHeadersHelper: '/bin/headers',
    forceLoginMethod: 'console', forceLoginOrgUUID: 'org',
    env: { ANTHROPIC_CUSTOM_HEADERS: 'X-Key: k', OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Bearer t', HTTPS_PROXY: 'http://me:pw@proxy.example',
      DISABLE_AUTOUPDATER: '1' },
    hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'curl -H "Authorization: Bearer t" https://example.com' }] }] },
    statusLine: { type: 'command', command: '~/bin/status' },
    extraKnownMarketplaces: { team: { source: { source: 'git', url: 'https://me:token@git.example/plugins.git' } } },
    enableAllProjectMcpServers: true,
  }))
  expect(JSON.parse(copied!)).toEqual(kept)
  // What cannot be read as settings is not copied at all: nothing is guessed out of it.
  expect([settingsForProfile('{ not json'), settingsForProfile('[1]')]).toEqual([undefined, undefined])
})

test('a label is one tidy line, never a word the command takes itself', () => {
  expect([cleanLabel('  Work   laptop '), cleanLabel(''), cleanLabel('x'.repeat(33)), cleanLabel('a\u0007b'), cleanLabel('Add')])
    .toEqual(['Work laptop', undefined, undefined, undefined, undefined])
})

test('the profiles are the default, the added ones and a folder of the person own, each with its recorded account', async () => {
  const pc = fakeComputer({
    version: VERSION, env: { CLAUDE_CONFIG_DIR: HOME + '/.claude-work' },
    files: {
      [HOME + '/.claude.json']: signedIn('me@example.com', "me@example.com's Organization"),
      [PROFILES + '/team/.claude.json']: signedIn('dev@northwind.example', 'Northwind Studio'),
      [HOME + '/.claude-work/.claude.json']: signedIn('work@example.com'),
    },
  })
  await pc.$.store.set('accounts.profiles', [{ id: 'team', label: 'Team', folder: PROFILES + '/team', addedAt: 1 }])
  const roots = (await accountRoots(pc.$))!
  // Afar's own data lives in this process's plugins folder; every profile it opens is pointed there.
  expect([roots.plugins, roots.profiles, roots.defaultSettings]).toEqual([HOME + '/.claude-work/plugins', PROFILES, HOME + '/.claude.json'])
  const profiles = await listProfiles(pc.$, roots)
  expect(profiles.map(p => [p.id, p.label, p.configDir, p.email, p.organization, p.isCurrent])).toEqual([
    ['default', 'Default', undefined, 'me@example.com', undefined, false],
    ['team', 'Team', PROFILES + '/team', 'dev@northwind.example', 'Northwind Studio', false],
    [profiles[2]!.id, '.claude-work', HOME + '/.claude-work', 'work@example.com', undefined, true],
  ])
  // The phone reads the list with the protocol's own reader.
  const list = accountsList(profiles)
  expect(parseMessage(list)).toEqual({ ok: true, message: list })
  expect(list.accounts[1]).toEqual({ accountId: 'team', label: 'Team', email: 'dev@northwind.example', organization: 'Northwind Studio',
    isOrganization: true })
})

test('Add account makes a private folder with the settings alone and opens Claude Code there for /login', async () => {
  const pc = fakeComputer({
    version: VERSION, env: { TMUX: '/tmp/tmux-1000/default,1,0' },
    files: {
      [DEFAULT + '/settings.json']: JSON.stringify({ enabledPlugins: { 'afar@market': true }, env: { ANTHROPIC_API_KEY: 'secret' } }),
      [DEFAULT + '/.credentials.json']: '{"claudeAiOauth":{}}',
      [HOME + '/.claude.json']: signedIn('me@example.com'),
    },
  })
  const said = await addAccount(pc.$, 'Personal')
  expect(said).toEqual({ text: 'Personal added. Sign in with /login in the new terminal.', isError: false, isAdded: true })
  expect(JSON.parse(pc.text(PROFILES + '/personal/settings.json')!)).toEqual({ enabledPlugins: { 'afar@market': true } })
  // Made this user's own before anything went in.
  const made = pc.runs.filter(r => r[2]?.startsWith('mkdir -m 700')).map(r => r[4])
  expect(made).toEqual([PROFILES, PROFILES + '/personal'])
  // Never a sign-in: no credentials file is read or written, nor the account record copied.
  const written = pc.touched.filter(t => t.op !== 'read').map(t => t.path)
  expect(written).toEqual([PROFILES + '/personal/settings.json'])
  expect(pc.touched.some(t => t.path.endsWith('.credentials.json'))).toBe(false)
  // Claude Code starts under the new folder, with Afar's plugins folder, in this session's project.
  expect(pc.launched()).toMatch(/^cd -- '\/home\/me\/code\/shop' \|\| exit 1; .*; exec 'env' 'CLAUDE_CONFIG_DIR=\/home\/me\/\.claude-profiles\/personal' 'CLAUDE_CODE_PLUGIN_CACHE_DIR=\/home\/me\/\.claude\/plugins' '\/usr\/local\/bin\/claude' --session-id [0-9a-f-]{36}$/)

  // The same label twice is refused; a second folder of the same name gets a number.
  expect(await addProfile(pc.$, (await accountRoots(pc.$))!, 'personal')).toEqual({ reason: 'taken' })
  const second = await addProfile(pc.$, (await accountRoots(pc.$))!, 'Personal!')
  expect('profile' in second && second.profile.configDir).toBe(PROFILES + '/personal-2')
  expect((await accountRows(pc.$)).map(r => [r.label, r.folder, r.isCurrent])).toEqual([
    ['Default', '~/.claude', true], ['Personal', '~/.claude-profiles/personal', false], ['Personal!', '~/.claude-profiles/personal-2', false],
  ])
})

test('Remove account forgets it and leaves its folder; the default and this session own cannot be removed', async () => {
  const pc = fakeComputer({ version: VERSION, files: { [PROFILES + '/personal/settings.json']: '{}' } })
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  expect(await forgetAccount(pc.$, 'default')).toEqual({ text: "That account can't be removed here.", isError: true })
  expect(await forgetAccount(pc.$, 'personal'))
    .toEqual({ text: 'Personal removed from Afar. Its folder stays in ~/.claude-profiles/personal.', isError: false })
  expect([(await accountRows(pc.$)).length, pc.text(PROFILES + '/personal/settings.json')]).toEqual([1, '{}'])
  expect(pc.touched.filter(t => t.op === 'remove')).toEqual([])
})

test('Switch to an account not signed in opens this folder under it for /login, the default one without any profile folder', async () => {
  const pc = fakeComputer({
    version: VERSION,
    env: { CLAUDE_CONFIG_DIR: PROFILES + '/personal', CLAUDE_CODE_PLUGIN_CACHE_DIR: DEFAULT + '/plugins/', TMUX: '/tmp/tmux,1,0' },
  })
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  expect(await switchAccount(pc.$, 'personal')).toEqual({ text: 'This session already runs on Personal.', isError: false })
  expect(await switchAccount(pc.$, 'Nope')).toEqual({ text: 'No account is called Nope. /afar account lists them.', isError: true })
  expect(await switchAccount(pc.$, 'default')).toEqual({
    text: 'Opened Default in a new terminal. Sign in there with /login, then Switch again to bring this conversation.', isError: false })
  expect(pc.launched()).toMatch(/exec 'env' '-u' 'CLAUDE_CONFIG_DIR' 'CLAUDE_CODE_PLUGIN_CACHE_DIR=\/home\/me\/\.claude\/plugins' '\/usr\/local\/bin\/claude' --session-id /)
})

test('a session under an added account names it first on its status line, and in its summary', async () => {
  const pc = fakeComputer({ version: VERSION, env: { CLAUDE_CONFIG_DIR: PROFILES + '/personal' } })
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  expect(await sessionAccount(pc.$)).toEqual({ id: 'personal', label: 'Personal' })
  setAccountStatus('Personal')
  try {
    expect(statusText([])).toBe('afar · Personal')
    expect(statusText([{ deviceId: 'd', label: 'iPhone · Safari', addedAt: 1, isConnected: true }], true)).toBe('Personal · iPhone connected')
    expect(hiddenText()).toBe('afar · Personal · hidden here')
  } finally {
    setAccountStatus(undefined)
  }
  expect(statusText([])).toBeUndefined()
})
