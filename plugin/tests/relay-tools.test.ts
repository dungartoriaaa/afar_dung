import type { EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keepLoad } from '../src/bridge/load'
import { installRelayTools, registerRelayTools, RELAY_TOOL_NAMES, startRelayTools } from '../src/own-relay/tools'
import { computer, own, shared, type ComputerOptions } from './own-relay-fakes'

// relay_status, relay_setup and relay_setup_here, as Claude calls them when
// the person asks in plain words. Served at tool.call after Claude Code's deny rules; setting
// up still asks the person before anything changes.

type Hook = (h: EngineInterface, e: Record<string, unknown>, next: ((e: object) => Promise<unknown>) & { event: string }) => Promise<unknown>

/**
 * A computer on 2.1.335 and the relay tools' tool.call hook, as the engine calls it; `denied` names tools a deny rule
 * covers, and `isPersonHere` false is a session nobody can answer in (claude -p, an SDK program).
 */
async function claude(options: ComputerOptions = {}, denied: string[] = [], isPersonHere = true) {
  const c = await computer(options)
  const registered: Record<string, unknown>[] = []
  const logs: string[] = []
  const $ = {
    ...c.$,
    session: { version: async () => ({ version: '2.1.335' }) },
    tool: {
      register: async (spec: Record<string, unknown>) => { registered.push(spec); return { tool: 'mcp__afar__' + String(spec.name) } },
      check: async (call: { tool: string }) => denied.includes(call.tool) ? { decision: 'deny', reason: 'Denied by a rule.' } : { decision: 'ask' },
    },
    state: { get: async () => ({ value: undefined, version: 0 }), set: async () => ({ isSet: true, version: 1 }) },
    ui: { ...(c.$ as unknown as { ui: object }).ui, log: (text: string) => { logs.push(text) } },
  } as unknown as EngineInterface
  await startRelayTools($, isPersonHere)
  registered.length = 0
  const hooks = new Map<string, { matcher: unknown; hook: Hook }>()
  installRelayTools(((name: string, ...rest: unknown[]) => {
    hooks.set(name, { matcher: rest.length > 1 ? rest[0] : undefined, hook: rest.at(-1) as Hook })
  }) as unknown as On)
  const call = (name: string, input: Record<string, unknown> = {}) =>
    hooks.get('tool.call')!.hook($, { tool: 'mcp__afar__' + name, tool_use_id: 'use-1', ...input },
      Object.assign(async (e: object) => ({ passed: e }), { event: 'tool.call' })) as Promise<{ result?: string; deny?: string; passed?: unknown }>
  return { ...c, $, registered, logs, matcher: hooks.get('tool.call')!.matcher as { tool: string[] }, call }
}

test('the relay tools are declared from 2.1.328, and the one tool.call hook matches only them', async () => {
  const c = await claude()
  expect(await registerRelayTools(c.$)).toBe(true)
  expect(c.registered.map(spec => spec.name)).toEqual(['relay_status', 'relay_setup', 'relay_setup_here', 'net_status', 'net_setup'])
  expect(RELAY_TOOL_NAMES).toEqual(['mcp__afar__relay_status', 'mcp__afar__relay_setup', 'mcp__afar__relay_setup_here',
    'mcp__afar__net_status', 'mcp__afar__net_setup'])
  expect(c.matcher.tool).toEqual([...RELAY_TOOL_NAMES])
  expect(String(c.registered[1]!.description)).toContain('asks the person on this computer before it changes anything')
  expect(String(c.registered[1]!.description)).toContain('on this computer with no server')
  expect(String(c.registered[2]!.description)).toContain('asks the person before changing anything')
})

test('a deny rule refuses a relay tool before anything is asked; relay_status says the relay, its day and the share', async () => {
  const refused = await claude({}, ['mcp__afar__relay_setup'])
  expect(await refused.call('relay_setup', { way: 'cloudflare' })).toEqual({ deny: 'Denied by a rule.' })
  expect([refused.asked, refused.ran, refused.requests]).toEqual([[], [], []])
  const c = await claude()
  await keepLoad(c.$, shared, { level: 'full', shed: true, day: Math.floor(Date.now() / 86_400_000), relay: 'ok', share: 'full' })
  const text = (await c.call('relay_status')).result!
  expect(text).toContain(`Relay: ${shared} (Afar's shared relay, experimental, for a quick try)`)
  expect(text).toContain("The shared relay's day: ok. This computer's share of it: full.")
  expect(text).toContain('Live updates to open phones: paused now.')
  expect(text).toContain('offer relay_setup, which asks them before it changes anything')
  expect(c.requests).toEqual([])
})

test('relay_setup with an address asks before it moves anything, and moves after the yes', async () => {
  const no = await claude({ answers: ['No'] })
  await no.phone('iphone')
  expect((await no.call('relay_setup', { address: own })).result).toBe('Nothing changed.')
  // The safe answer first: a program that picks the first option moves nothing.
  expect(no.asked[0]).toEqual({ question: `Move Afar and your phones to the relay at ${own}?`, options: ['No', 'Yes, move'] })
  // A paired phone may answer it as the computer would.
  expect(no.phones).toEqual(['answer'])
  expect(no.requests).toEqual([])
  const yes = await claude({ answers: ['Yes, move'] })
  await yes.phone('iphone')
  expect((await yes.call('relay_setup', { address: own + '/' })).result).toContain(`Afar now uses ${own}.`)
  expect(await yes.$.store.get('relay.url')).toBe(own)
})

test('relay_setup asks where by default, and way cloudflare asks before anything runs', async () => {
  const choose = await claude()
  expect((await choose.call('relay_setup')).result).toBe('Nothing changed.')
  expect(choose.asked[0]!.question).toContain('Where should your relay run?')
  const cloudflare = await claude({ answers: ['No'] })
  expect((await cloudflare.call('relay_setup', { way: 'cloudflare' })).result).toBe('Nothing changed.')
  expect(cloudflare.asked[0]!.question).toContain('Afar puts a relay on your free Cloudflare account')
  expect(cloudflare.ran).toEqual([])
})

test('with AFAR_RELAY_URL set, relay_setup and relay_setup_here say so and ask nothing', async () => {
  const c = await claude({ env: { AFAR_RELAY_URL: own } })
  for (const input of [{}, { way: 'cloudflare' }, { address: own }]) {
    expect((await c.call('relay_setup', input)).result).toBe('AFAR_RELAY_URL is set, so this computer keeps using that relay. Remove it to choose here.')
  }
  expect((await c.call('relay_setup_here')).result).toContain('AFAR_RELAY_URL is set')
  expect([c.asked, c.ran, c.requests]).toEqual([[], [], []])
})

const tailscale: ComputerOptions['run'] = argv => argv[0] === 'uname' ? { exitCode: 0, stdout: 'Linux\n', stderr: '' }
  : argv[0] === 'tailscale' && argv[1] === 'status'
    ? { exitCode: 0, stdout: JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'box.tail1.ts.net.' } }), stderr: '' }
    : undefined

test('relay_setup_here: a deny rule refuses it before anything runs; otherwise it asks before anything changes', async () => {
  const refused = await claude({ run: tailscale }, ['mcp__afar__relay_setup_here'])
  expect(await refused.call('relay_setup_here')).toEqual({ deny: 'Denied by a rule.' })
  expect([refused.asked, refused.ran, refused.requests]).toEqual([[], [], []])
  const no = await claude({ run: tailscale, answers: ['No'] })
  expect((await no.call('relay_setup_here')).result).toBe('Nothing changed.')
  expect(no.asked[0]!.question).toContain('publish it at https://box.tail1.ts.net with Tailscale Funnel')
  expect(no.ran.every(run => run.argv.includes('status') || run.argv.includes('version') || run.argv[0] === 'uname')).toBe(true)
  expect([...no.files.keys()]).toEqual([])
})

test('relay_setup_here without Tailscale answers the one install command with its page, asks nothing, and Afar waits for it', async () => {
  const c = await claude({ run: argv => argv[0] === 'uname' ? { exitCode: 0, stdout: 'Linux\n', stderr: '' } : undefined })
  const text = (await c.call('relay_setup_here')).result!
  expect(text).toContain('Install Tailscale (curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh)')
  expect(text).toContain('Page: https://tailscale.com/download/linux')
  expect(text).toContain('Afar keeps waiting up to 15 minutes')
  expect(c.asked).toEqual([])
  expect(c.logs[0]).toContain('curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh')
})

test('where nobody can answer, the tools that change the relay refuse before asking or running anything', async () => {
  const c = await claude({ run: tailscale, answers: ['Yes, move', 'Yes, set it up', 'Turn it off'] }, [], false)
  await c.phone('iphone')
  expect(c.registered).toEqual([])
  for (const [name, input] of [['relay_setup', {}], ['relay_setup', { address: own }], ['relay_setup', { way: 'cloudflare' }],
    ['relay_setup_here', {}], ['net_setup', {}], ['net_setup', { way: 'app' }]] as const) {
    const reply = await c.call(name, input)
    expect(reply.deny).toContain('Nobody can answer on this computer in this session')
    expect(reply.deny).toContain('/afar relay in Claude Code')
  }
  expect((await c.call('net_setup', { way: 'off' })).deny).toContain('/afar relay off in Claude Code')
  expect([c.asked, c.ran, c.requests, await c.$.store.get('relay.url')]).toEqual([[], [], [], undefined])
  // Reading changes nothing, so it still answers.
  expect((await c.call('relay_status')).result).toContain(`Relay: ${shared}`)
})
