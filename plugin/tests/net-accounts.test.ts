import type { EngineInterface, HttpInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { PUBLIC } from '../src/config'
import { HERE_KEY } from '../src/own-relay/home'
import {
  identitiesText, identityLine, identityNames, identityOf, linkPath, linkPaths, nextName, publishIdentity, removeIdentity, settleIdentities,
} from '../src/own-relay/net-accounts'
import { installNetService, netNames, netUnit } from '../src/own-relay/net-service'
import { HOME_RELAY_PORT, type RelayPlan } from '../src/own-relay/service'
import { identitiesCheck } from '../src/setup/doctor'
import { localStore } from './mirror-store'

// Several Tailscale accounts publishing the one relay on this computer
// (own-relay/net-accounts.ts): each identity's files and service, the list,
// its lines for the person and for Claude, links through each address, and
// each address reaching this computer's one room there.

const HOME = '/home/me'
const FOLDER = HOME + '/.claude/afar-relay'
const NET = FOLDER + '/afar-net'
const ONE = 'https://afar.tail-one.ts.net'
const TWO = 'https://work.tail-two.ts.net'
const COMPANY = 'http://10.0.0.5:8788'
const LOGIN = 'https://login.tailscale.com/a/abc123'
const FUNNEL = 'https://login.tailscale.com/f/funnel?node=nAbc'
const ROOM = '0123456789abcdef0123456789abcdef'
const linux: RelayPlan = { os: 'linux', folder: FOLDER, separator: '/', home: HOME, helper: '', port: HOME_RELAY_PORT, origin: PUBLIC.appOrigin }

type Ran = { exitCode: number; stdout: string; stderr: string }

/** A Linux server: each identity's `afar-net status` answers `states[<state folder>]`; files, store and relay are fakes. */
function server(states: Record<string, object> = {}, dirs: string[] = Object.keys(states)) {
  const files = new Set<string>([NET, `${FOLDER}/data/local-secret`])
  for (const dir of dirs) files.add(`${HOME}/.config/systemd/user/${netNames(identityOf(dir)).unit}`)
  const writes = new Map<string, string>()
  const runs: string[][] = []
  const requests: { url: string; method: string; headers?: Record<string, string>; body?: unknown }[] = []
  const $ = {
    store: localStore(),
    env: { get: async (name: string) => ({ HOME, AFAR_RELAY_URL: COMPANY } as Record<string, string>)[name] },
    clock: { sleep: async () => {}, after: () => ({ cancel() {} }) },
    session: { version: async () => ({ version: '2.1.335' }) },
    fs: {
      list: async () => [...dirs.map(name => ({ name, kind: 'dir' })), { name: 'net-file', kind: 'file' }, { name: 'net-Bad', kind: 'dir' }],
      exists: async (path: string) => files.has(path),
      read: async (path: string) => (path.endsWith('local-secret') ? 'S'.repeat(43) : ''),
      write: async (path: string, text: string) => { writes.set(path, text); files.add(path) },
      stat: async () => { throw new Error('missing') },
      copy: async () => {},
    },
    process: { run: async (argv: readonly string[]): Promise<Ran> => {
      runs.push([...argv])
      if (argv[0] === 'uname') return { exitCode: 0, stdout: 'Linux\n', stderr: '' }
      if (argv[0] === NET && argv[1] === 'status') {
        const state = states[argv[3]!.slice(FOLDER.length + 1)]
        return { exitCode: 0, stdout: state ? JSON.stringify(state) + '\n' : '', stderr: '' }
      }
      return { exitCode: 0, stdout: '', stderr: '' }
    } },
    http: { async fetch(input: string, init: HttpInit = {}) {
      const url = new URL(input)
      requests.push({ url: url.origin + url.pathname, method: init.method ?? 'GET', ...(init.headers && { headers: init.headers as Record<string, string> }),
        ...(init.body !== undefined && { body: JSON.parse(String(init.body)) }) })
      const reply = (value: unknown, status = 200) => ({ ok: status < 300, status, text: JSON.stringify(value), headers: {} })
      if (url.pathname === '/v1/info') return reply({ afar: 1, version: '0.1.0', origins: [PUBLIC.appOrigin] })
      if (url.pathname === '/v1/rooms') return reply({ room: JSON.parse(String(init.body)).room ?? ROOM }, 201)
      return reply({ error: 'not-found' }, 404)
    } },
    ui: { log: () => {} },
  } as unknown as EngineInterface
  return { $, runs, writes, requests, files }
}

const FAR = '2027-06-06T00:00:00Z'

test('the first identity keeps every name it had; another has a folder, machine name and service of its own', () => {
  expect(netNames()).toMatchObject({ hostname: 'afar', state: 'net', unit: 'afar-net.service', label: 'dev.afar.net', task: 'Afar net', pid: 'net.pid' })
  expect(netNames('work')).toEqual({ hostname: 'work', state: 'net-work', unit: 'afar-net-work.service', label: 'dev.afar.net.work',
    task: 'Afar net work', settings: 'net-work.json', script: 'afar-net-work.ps1', pid: 'net-work.pid', log: 'net-work.log' })
  const unit = netUnit(linux, 'work')
  expect(unit).toContain(`ExecStart="${NET}" "up" "--relay" "127.0.0.1:8788" "--state" "${FOLDER}/net-work" "--hostname" "work"\n`)
  expect(unit).toContain('(Tailscale identity work)')
  expect(netUnit(linux)).not.toContain('identity')
  expect([identityOf('net'), identityOf('net-work'), identityOf('net-afar'), identityOf('net-Bad'), identityOf('net-'), identityOf('data')])
    .toEqual(['afar', 'work', undefined, undefined, undefined, undefined])
  expect(nextName([])).toBe('afar')
  expect(nextName(['afar', 'afar-2'])).toBe('afar-3')
})

test('another identity starts beside the first, which stops only while a new afar-net copy replaces the one they share', async () => {
  const s = server()
  expect(await installNetService(s.$, linux, '/opt/afar/afar-net', 'work', ['afar'])).toBe('started')
  expect(s.writes.get(`${HOME}/.config/systemd/user/afar-net-work.service`)).toBe(netUnit(linux, 'work'))
  const order = s.runs.map(run => run.join(' '))
  const stopFirst = order.findIndex(run => run === 'systemctl --user stop afar-net.service')
  const copy = order.findIndex(run => run.startsWith('chmod 700'))
  const startFirst = order.findIndex(run => run.includes('restart "$1"') && run.endsWith('afar-net.service'))
  expect(stopFirst).toBeGreaterThanOrEqual(0)
  expect(stopFirst).toBeLessThan(copy)
  expect(copy).toBeLessThan(startFirst)
  expect(order.at(-1)).toContain('afar-net-work.service')
})

test('/afar net lists each identity with its address, health and key expiry, the sign-in page for the person only', async () => {
  const s = server({
    net: { state: 'ready', url: ONE, keyExpiry: FAR, running: true },
    'net-work': { state: 'needs-login', url: LOGIN, running: true },
    'net-lab': { state: 'needs-funnel', url: FUNNEL, running: true },
  })
  expect(await identityNames(s.$, linux)).toEqual(['afar', 'lab', 'work'])
  const text = await identitiesText(s.$)
  expect(text).toContain(`- afar: ${ONE}, published, key expires 2027-06-06`)
  expect(text).toContain('- work: Sign in to Tailscale')
  expect(text).toContain(LOGIN)
  expect(text).toContain(FUNNEL)
  // Claude's afar_doctor never carries the one-time sign-in page; the person's /afar doctor does.
  const rows = [{ name: 'work', status: { state: 'needs-login' as const, url: LOGIN } }, { name: 'lab', status: { state: 'needs-funnel' as const, url: FUNNEL } }]
  const forClaude = identitiesCheck(rows, false, Date.now())
  expect(forClaude.level).toBe('fix')
  expect(forClaude.text).not.toContain(LOGIN)
  expect(forClaude.text).toContain(FUNNEL)
  expect(identitiesCheck(rows, true, Date.now()).text).toContain(LOGIN)
  expect(identityLine({ name: 'gone' }, true)).toBe('- gone: signed out. /afar net add gone signs it in.')
  expect(await identitiesText(server().$)).toContain('No Tailscale identity here')
})

test('a link goes through the relay in use, or an identity named by its address or name, and nothing else', async () => {
  const s = server({ net: { state: 'ready', url: ONE, running: true }, 'net-work': { state: 'ready', url: TWO, running: true } })
  expect(await linkPaths(s.$)).toEqual([{ url: COMPANY, relay: COMPANY }, { url: ONE, relay: 'here' }, { url: TWO, relay: 'here' }])
  expect(await linkPath(s.$)).toEqual({ url: COMPANY, relay: COMPANY })
  expect(await linkPath(s.$, 'work')).toEqual({ url: TWO, relay: 'here' })
  expect(await linkPath(s.$, ONE + '/')).toEqual({ url: ONE, relay: 'here' })
  for (const other of ['https://evil.example', 'lab', 'https://afar.tail-one.ts.net.evil.example']) expect(await linkPath(s.$, other)).toBeUndefined()
})

test('each address reaches the one room on the relay here: made through its loopback port, the second an alias of the first', async () => {
  const s = server({ net: { state: 'ready', url: ONE, running: true }, 'net-work': { state: 'ready', url: TWO, running: true } })
  await s.$.store.set('relay.room.' + COMPANY, { room: ROOM, token: 'COMPANY-TOKEN' })
  const added: [string, string | undefined][] = []
  const paths = { add: async (url: string, same?: string) => { added.push([url, same]); return 'Phones learn it.' }, remove: async () => '' }
  const local = 'http://127.0.0.1:8788'
  const first = await publishIdentity(s.$, linux, local, ONE, paths)
  expect(first).toContain(`Published at ${ONE}. Phones learn it.`)
  const made = s.requests.filter(r => r.url.endsWith('/v1/rooms'))
  // Through the loopback port with the relay's secret, under the id the phones know: Funnel may not make rooms.
  expect(made.map(r => r.url)).toEqual([local + '/v1/rooms'])
  expect(made[0]!.headers?.['X-Afar-Local-Secret']).toBe('S'.repeat(43))
  expect((made[0]!.body as { room: string }).room).toBe(ROOM)
  expect(await s.$.store.get(HERE_KEY)).toEqual({ base: ONE, port: 8788, builtIn: true })
  await publishIdentity(s.$, linux, local, TWO, paths)
  expect(s.requests.filter(r => r.url.endsWith('/v1/rooms')).length).toBe(1)
  expect(await s.$.store.get('relay.room.' + TWO)).toEqual(await s.$.store.get('relay.room.' + ONE))
  expect(added).toEqual([[ONE, undefined], [TWO, ONE]])
})

test('removing an identity tells the phones, stops its service and signs it out; an unknown name changes nothing', async () => {
  const s = server({ net: { state: 'ready', url: ONE, running: true }, 'net-work': { state: 'ready', url: TWO, running: true } })
  const removed: string[] = []
  const said = await removeIdentity(s.$, 'work', { add: async () => '', remove: async url => { removed.push(url); return 'Phones were told.' } })
  expect(said).toBe(`work is off (${TWO}). Signed out. Phones were told.`)
  expect(removed).toEqual([TWO])
  const order = s.runs.map(run => run.join(' '))
  expect(order.findIndex(run => run.includes('disable --now') && run.endsWith('afar-net-work.service'))).toBeLessThan(
    order.findIndex(run => run === `${NET} logout --state ${FOLDER}/net-work`))
  expect(order.some(run => run.includes('afar-net.service'))).toBe(false)
  const before = s.runs.length
  expect(await removeIdentity(s.$, 'lab')).toContain('No identity lab')
  expect(s.runs.slice(before).some(run => run.includes('disable --now'))).toBe(false)
})

test('the background host publishes an identity that signed in while nobody waited, and leaves one published alone', async () => {
  const s = server({ net: { state: 'ready', url: ONE, running: true } })
  await s.$.store.set('relay.room.' + COMPANY, { room: ROOM, token: 'COMPANY-TOKEN' })
  // The relay here answers on its loopback port already: nothing is installed.
  const added: string[] = []
  const paths = { add: async (url: string) => { added.push(url); return 'Phones learn it.' }, remove: async () => '' }
  expect((await settleIdentities(s.$, paths))[0]).toContain(`Published at ${ONE}.`)
  expect(added).toEqual([ONE])
  await s.$.store.set('relay.paths', [{ url: ONE }])
  expect(await settleIdentities(s.$, paths)).toEqual([])
  expect(added).toEqual([ONE])
})
