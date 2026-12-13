import type { EngineInterface, HttpInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { loadConfig, PUBLIC } from '../src/config'
import { createIdentity } from '../src/identity/index'
import { checkRelay } from '../src/own-relay/check'
import { CHOICES, choicesFor, DEPLOY_LINK, pairingIsStale, relayFlow, serverSteps, useRelay, waysFor } from '../src/own-relay/flow'
import { lookHere, runHere, tailnetAddress } from '../src/own-relay/here'
import { movePhones } from '../src/own-relay/move'
import { b64urlDecode, createTicket, derivePairing, exportPublicKey, generateKeyPair, open, type Envelope } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'
import { computer as withFiles, type ComputerOptions } from './own-relay-fakes'

const shared = PUBLIC.relayUrl
const own = 'https://own.example'
const room = '0123456789abcdef0123456789abcdef'
type Reply = { ok: boolean; status: number; text: string; headers: Record<string, string> }
const reply = (value: unknown, status = 200): Reply => ({ ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} })
const info = (origins = [PUBLIC.appOrigin]) => reply({ afar: 1, version: '0.1.0', origins })

/** A computer paired on the shared relay, with fakes for the network, the commands it runs and the questions it asks. */
async function computer(options: { env?: Record<string, string>; answers?: string[]; run?: (argv: readonly string[]) => object | undefined } = {}) {
  const requests: { url: string; method: string; body?: unknown; auth?: string }[] = []
  const ran: string[][] = []
  const asked: { question: string; options: readonly string[] }[] = []
  const answers = [...(options.answers ?? [])]
  let serve = async (url: URL, _init: HttpInit): Promise<Reply | undefined> => url.pathname === '/v1/info' ? info() : undefined
  const $ = {
    store: localStore(),
    env: { get: async (name: string) => options.env?.[name] },
    clock: { sleep: async () => {}, after: () => ({ cancel() {} }) },
    process: { run: async (argv: readonly string[]) => {
      ran.push([...argv])
      return options.run?.(argv) ?? { exitCode: 127, stdout: '', stderr: 'not found' }
    } },
    ui: { ask: async (question: string, opts: { options: readonly string[] }) => {
      asked.push({ question, options: opts.options })
      const answer = answers.shift()
      if (answer === undefined) throw new Error('dismissed')
      return answer
    } },
    http: { async fetch(input: string, init: HttpInit = {}) {
      const url = new URL(input)
      requests.push({ url: url.origin + url.pathname, method: init.method ?? 'GET',
        ...(init.body !== undefined && { body: JSON.parse(String(init.body)) }), ...(init.headers?.Authorization && { auth: init.headers.Authorization }) })
      const answer = await serve(url, init)
      if (answer) return answer
      if (url.pathname === '/v1/rooms') return reply({ room: JSON.parse(String(init.body)).room }, 201)
      if (url.pathname.endsWith('/devices') && init.method === 'POST') return reply({ ok: true }, 201)
      if (init.method === 'DELETE') return reply({ error: 'not-found' }, 404)
      if (url.pathname.endsWith('/send')) {
        const frames = JSON.parse(String(init.body)) as Envelope[]
        return reply(frames.map((f, i) => ({ t: 'stored', from: 'computer', seq: f.seq, rseq: i + 1 })))
      }
      return reply({ error: 'not-found' }, 404)
    } },
  } as unknown as EngineInterface
  await $.store.set('relay.room.' + shared, { room, token: 'AAAA' })
  const identity = createIdentity($)
  const machine = await identity.machineKeys()
  async function phone(id: string) {
    const keys = await generateKeyPair()
    const publicKey = await exportPublicKey(keys.publicKey)
    const ticket = await createTicket({ room, relay: shared, machinePublicKey: machine.publicKey })
    await identity.addDevice({ deviceId: id, label: id + ' · Safari', publicKey, addedAt: Date.now(), ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    const { key } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: publicKey,
      peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    return { open: (envelope: Envelope) => open({ key, envelope, expectedFrom: 'computer', self: id }) }
  }
  return { $, identity, requests, ran, asked, phone, serve: (fn: typeof serve) => { serve = fn } }
}

const sent = (requests: { url: string; method: string; body?: unknown }[]) =>
  requests.filter(r => r.url.endsWith('/send')).flatMap(r => r.body as (Envelope & { k?: string })[])

test('a relay is used only when it answers as Afar and lets the phone app in', async () => {
  const c = await computer()
  expect(await checkRelay(c.$, own + '/', PUBLIC.appOrigin)).toEqual({ base: own })
  expect(await checkRelay(c.$, 'http://own.example', PUBLIC.appOrigin)).toMatchObject({ problem: expect.stringContaining('https://') })
  c.serve(async url => url.pathname === '/v1/info' ? info(['https://other.example']) : undefined)
  expect(await checkRelay(c.$, own, PUBLIC.appOrigin)).toEqual({
    problem: `The relay at ${own} does not let the phone app in. Set ALLOWED_APP_ORIGINS to ${PUBLIC.appOrigin} there and try again.` })
  c.serve(async () => reply({ error: 'not-found' }, 404))
  expect(await checkRelay(c.$, own, PUBLIC.appOrigin)).toMatchObject({ problem: expect.stringContaining('No Afar relay answers') })
})

test('moving keeps the room id, registers each phone with a new token, and tells each over the relay it listens on now', async () => {
  const c = await computer()
  const iphone = await c.phone('iphone')
  const pixel = await c.phone('pixel')
  const moved = await movePhones(c.$, c.identity, shared, own)
  expect(moved).toMatchObject({ moved: [{ deviceId: 'iphone' }, { deviceId: 'pixel' }], left: [] })
  const created = c.requests.find(r => r.url === own + '/v1/rooms')!
  expect(created.body).toMatchObject({ room })
  const kept = await c.$.store.get('relay.room.' + own) as { room: string; token: string }
  expect(kept.room).toBe(room)
  const registered = c.requests.filter(r => r.url === `${own}/v1/rooms/${room}/devices` && r.method === 'POST')
  expect(registered.map(r => (r.body as { deviceId: string }).deviceId)).toEqual(['iphone', 'pixel'])
  // Told over the shared relay, as a decision is: it waits a week there and is evicted last.
  const frames = sent(c.requests)
  expect(c.requests.filter(r => r.url.endsWith('/send')).every(r => r.url.startsWith(shared))).toBe(true)
  expect(frames.map(f => [f.to, f.k, f.room])).toEqual([['iphone', 'd', room], ['pixel', 'd', room]])
  const told = await iphone.open(frames[0]!) as { type: string; relay: string; deviceToken: string }
  expect(told).toMatchObject({ v: 1, type: 'relay.move', relay: own })
  // The token the phone gets is the one whose hash the new relay holds.
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', b64urlDecode(told.deviceToken)))
  expect((registered[0]!.body as { deviceTokenHash: string }).deviceTokenHash).toBe(
    btoa(String.fromCharCode(...hash)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))
  await expect(iphone.open(frames[1]!)).rejects.toThrow()
  expect(await pixel.open(frames[1]!)).toMatchObject({ type: 'relay.move' })
})

test('a phone the old relay no longer knows is named to pair again; an unreachable or old relay changes nothing', async () => {
  const c = await computer()
  await c.phone('iphone')
  await c.phone('gone')
  c.serve(async (url, init) => {
    if (url.pathname.endsWith('/send') && JSON.parse(String(init.body))[0].to === 'gone') return reply({ error: 'unknown-recipient' }, 404)
    return undefined
  })
  expect(await movePhones(c.$, c.identity, shared, own)).toMatchObject({ moved: [{ deviceId: 'iphone' }], left: [{ deviceId: 'gone' }] })
  const down = await computer()
  await down.phone('iphone')
  down.serve(async url => url.pathname.endsWith('/send') ? reply({ error: 'relay-error' }, 500) : undefined)
  expect(await movePhones(down.$, down.identity, shared, own)).toMatchObject({ problem: expect.stringContaining('Nothing changed') })
  const old = await computer()
  await old.phone('iphone')
  old.serve(async url => url.pathname === '/v1/rooms' ? reply({ room: 'f'.repeat(32) }, 201) : undefined)
  expect(await movePhones(old.$, old.identity, shared, own)).toMatchObject({ problem: expect.stringContaining('older than this Afar') })
  expect(sent(old.requests)).toEqual([])
})

test('/afar relay use moves and saves the relay; the environment variable wins and nothing moves', async () => {
  const c = await computer()
  await c.phone('iphone')
  const said = await useRelay(c.$, c.identity, own)
  expect(said).toEqual({ isMoved: true, text: `Afar now uses ${own}. iphone switches by itself the next time Afar opens there, within 7 days. No new scan.` })
  expect((await loadConfig(c.$)).relayUrl).toBe(own)
  expect((await useRelay(c.$, c.identity, own + '/')).text).toBe(`Afar already uses ${own}.`)
  const env = await computer({ env: { AFAR_RELAY_URL: own } })
  expect(await useRelay(env.$, env.identity, own)).toMatchObject({ isError: true, text: expect.stringContaining('AFAR_RELAY_URL is set') })
  expect(env.requests).toEqual([])
  const fresh = await computer()
  expect((await useRelay(fresh.$, fresh.identity, own)).text).toBe(`Afar now uses ${own}. Scan the QR code in the Afar pane to pair your phone (/afar opens it).`)
})

test('the choices put the relay on this computer first, then what it can run, keep four, and leave an address to Other', () => {
  expect(choicesFor({ docker: false }, true)).toEqual([CHOICES.home, CHOICES.cloudflare, CHOICES.server, CHOICES.keep])
  expect(choicesFor({ docker: true }, true)).toEqual([CHOICES.home, CHOICES.here, CHOICES.cloudflare, CHOICES.keep])
  expect(choicesFor({ docker: true, tailnet: { cli: 'tailscale', address: 'https://box.tail1.ts.net' } }, false))
    .toEqual([CHOICES.home, CHOICES.hereTailnet, CHOICES.cloudflare, CHOICES.back])
  // One more way of running a relay goes into waysFor; the question still shows four.
  expect(waysFor({ docker: true })).toHaveLength(5)
})

test('the Cloudflare choice by hand shows the Deploy link and the Docker path, then takes the address', async () => {
  const lines: string[] = []
  const c = await computer({ answers: [CHOICES.cloudflare, 'Show the steps instead', own] })
  await c.phone('iphone')
  const said = await relayFlow(c.$, { identity: c.identity, log: text => lines.push(text) })
  expect(said.isMoved).toBe(true)
  expect(lines[0]).toContain(DEPLOY_LINK)
  expect(lines[0]).toContain(serverSteps(PUBLIC.appOrigin))
  expect(lines[1]).toContain(`Afar now uses ${own}.`)
  expect(c.asked[0]!.question).toContain('Type its https address under Other.')
  expect(c.asked[1]!.question).toContain('Afar puts a relay on your free Cloudflare account')
  expect(c.asked[2]!.question).toBe("Type your relay's https address under Other.")
  // Nothing ran but the look for Docker and Tailscale.
  expect(c.ran.every(argv => argv.includes('version') || argv.includes('status'))).toBe(true)
})

test('the server choice makes a private key file once and explains how each computer uses the key', async () => {
  const lines: string[] = []
  const c = await computer({ answers: [CHOICES.server, own] })
  await c.phone('iphone')
  expect((await relayFlow(c.$, { identity: c.identity, log: text => lines.push(text) })).isMoved).toBe(true)
  const steps = serverSteps(PUBLIC.appOrigin)
  expect(lines[0]).toBe(steps)
  const [server, computerPart] = steps.split('\nOn each computer: ')
  expect(server).toContain('On the server')
  expect(server).toContain(`(umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\\n' "$key" > relay.env)`)
  expect(server).toContain(`docker run -d --name afar-relay --restart unless-stopped --env-file relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=${PUBLIC.appOrigin} -v afar-relay:/app/data`)
  expect(server).toContain('"keyRequired": true')
  expect(server).toContain('caddy reverse-proxy --from relay.example.com --to localhost:8787')
  expect(server).toContain('cloudflared tunnel run --token <token>')
  expect(server).toContain('tailscale funnel --bg 8787')
  expect(computerPart).toContain('enter the address and, when Afar asks, type the key after RELAY_ACCESS_KEY= from relay.env once')
})

test('an address typed under Other at the first question is used at once, and a dismissed question changes nothing', async () => {
  const c = await computer({ answers: [own] })
  expect((await relayFlow(c.$, { identity: c.identity, log: () => {} })).text).toContain(`Afar now uses ${own}.`)
  const d = await computer()
  expect((await relayFlow(d.$, { identity: d.identity, log: () => {} })).text).toBe('Nothing changed.')
  expect(await d.$.store.get('relay.url')).toBeUndefined()
})

const status = JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'Box.tail1.ts.net.', HostName: 'box' } })
const docker = (argv: readonly string[]) => argv[0] === 'docker' && argv[1] === 'version' ? { exitCode: 0, stdout: '27.0.1\n', stderr: '' }
  : argv[1] === 'status' ? { exitCode: 0, stdout: status, stderr: '' } : undefined
const ok = { exitCode: 0, stdout: '', stderr: '' }
const local = 'http://127.0.0.1:8787'
const funnelBase = 'https://box.tail1.ts.net'
const folder = '/home/someone/.afar-docker-relay'

async function dockerComputer(options: ComputerOptions = {}) {
  const c = await withFiles({ ...options, env: { HOME: '/home/someone', ...options.env }, run: (argv, init) =>
    options.run?.(argv, init) ?? (argv[0] === 'sh' || argv[0] === 'chmod' ? ok : docker(argv)) })
  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired: true }) : undefined)
  return c
}

test('with Docker and Tailscale, running the relay here waits for a yes, then starts it, publishes it with Funnel and moves', async () => {
  expect(tailnetAddress(status)).toBe('https://box.tail1.ts.net')
  expect(tailnetAddress(JSON.stringify({ BackendState: 'Stopped', Self: { DNSName: 'box.tail1.ts.net.' } }))).toBeUndefined()
  const no = await computer({ answers: [CHOICES.hereTailnet, 'No'], run: docker })
  await relayFlow(no.$, { identity: no.identity, log: () => {} })
  expect(no.ran.some(argv => argv[1] === 'run' || argv[1] === 'funnel')).toBe(false)
  expect(no.asked[1]!.question).toContain('https://box.tail1.ts.net')

  const yes = await dockerComputer({ answers: [CHOICES.hereTailnet, 'Yes, run it'],
    run: argv => argv[1] === 'run' || argv[1] === 'funnel' ? ok : undefined })
  await yes.phone('iphone')
  const lines: string[] = []
  const note = (line: string) => { lines.push(line) }
  const said = await relayFlow(yes.$, { identity: yes.identity, log: note, progress: note })
  const commands = yes.ran.map(r => r.argv)
  const start = commands.find(argv => argv[1] === 'run')!
  expect(start).toContain('--env-file')
  const file = start[start.indexOf('--env-file') + 1]!
  expect(file.startsWith(folder + '/')).toBe(true)
  expect(commands.slice(0, commands.indexOf(start)).some(argv => argv.at(-1) === folder && argv[2]?.includes('chmod 700'))).toBe(true)
  expect(commands.slice(0, commands.indexOf(start))).toContainEqual(['chmod', '600', file])
  const data = yes.files.get(file) ?? ''
  expect(/^RELAY_ACCESS_KEY=[A-Za-z0-9_-]{43}\n$/.test(data)).toBe(true)
  const key = data.slice('RELAY_ACCESS_KEY='.length).trim()
  expect(b64urlDecode(key)).toHaveLength(32)
  expect(await yes.$.store.get('relay.key.' + funnelBase) === key).toBe(true)
  expect(yes.requests.filter(r => r.auth === 'Bearer ' + key).map(r => r.url)).toEqual([funnelBase + '/v1/rooms'])
  expect(yes.requests.filter(r => r.url.endsWith('/v1/info')).map(r => r.url)).toContain(local + '/v1/info')
  expect(yes.requests.some(r => r.url === funnelBase + '/v1/info')).toBe(true)
  expect(JSON.stringify([said, lines, yes.asked, yes.ran]).includes(key)).toBe(false)
  expect(commands.find(argv => argv[1] === 'funnel')).toEqual(['tailscale', 'funnel', '--bg', '8787'])
  expect(said.text).toContain('Afar now uses https://box.tail1.ts.net.')
  expect((await loadConfig(yes.$)).relayUrl).toBe('https://box.tail1.ts.net')
})

test('restarting an existing container keeps its original key file and remembers the key at the local address', async () => {
  let id: string | undefined
  const c = await dockerComputer({ run: argv => {
    if (argv[1] === 'run') {
      if (id) return { ...ok, exitCode: 125, stderr: 'Container name already in use' }
      id = argv[argv.indexOf('--label') + 1]!.split('=')[1]
      return ok
    }
    if (argv[1] === 'start') return ok
    if (argv[1] === 'inspect') return { ...ok, stdout: id + '\n' }
    return undefined
  } })
  const start = () => runHere(c.$, { docker: true }, PUBLIC.appOrigin, 'linux', { progress() {} })
  expect(await start()).toEqual({ local })
  const before = [...c.files]
  const key = await c.$.store.get('relay.key.' + local)
  expect(typeof key).toBe('string')
  await c.$.store.delete('relay.key.' + local)
  expect(await start()).toEqual({ local })
  expect([...c.files].length).toBe(1)
  expect(JSON.stringify([...c.files]) === JSON.stringify(before)).toBe(true)
  expect(await c.$.store.get('relay.key.' + local) === key).toBe(true)
  expect(c.ran.filter(r => r.argv[0] === 'docker').map(r => r.argv[1])).toEqual(['run', 'run', 'start', 'inspect'])
  expect(JSON.stringify(c.ran).includes(String(key))).toBe(false)

  c.files.clear()
  await c.$.store.delete('relay.key.' + local)
  expect(await start()).toMatchObject({ problem: expect.stringContaining("couldn't recover this container's key file") })
  expect(await c.$.store.get('relay.key.' + local)).toBeUndefined()
})

test('an older container without a key gets one recovery line before Funnel or a phone move', async () => {
  const c = await dockerComputer({ answers: [CHOICES.hereTailnet, 'Yes, run it'], run: argv => {
    if (argv[1] === 'run') return { ...ok, exitCode: 125, stderr: 'Container name already in use' }
    if (argv[1] === 'start' || argv[1] === 'inspect') return ok
    return undefined
  } })
  c.serve(async () => reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired: false }))
  const lines: string[] = []
  const said = await relayFlow(c.$, { identity: c.identity, log: text => lines.push(text) })
  expect(said).toEqual({ isError: true, text: 'This Docker relay has no access key. Remove the afar-relay container and pick Docker here again.' })
  expect(lines).toEqual([said.text])
  expect(c.ran.some(r => r.argv[1] === 'funnel')).toBe(false)
  expect(c.requests.map(r => r.url)).toEqual([local + '/v1/info'])
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(await c.$.store.get('relay.key.' + local)).toBeUndefined()
})

test('a keyed local container cannot move phones to a Funnel address that reports no key', async () => {
  const c = await dockerComputer({ answers: [CHOICES.hereTailnet, 'Yes, run it'],
    run: argv => argv[1] === 'run' || argv[1] === 'funnel' ? ok : undefined })
  c.serve(async url => reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired: url.origin === local }))
  const said = await relayFlow(c.$, { identity: c.identity, log() {} })
  expect(said).toMatchObject({ isError: true, text: expect.stringContaining('Funnel address does not confirm an access key') })
  expect(c.requests.map(r => r.url)).toEqual([local + '/v1/info', funnelBase + '/v1/info'])
  expect(await c.$.store.get('relay.key.' + funnelBase)).toBeUndefined()
  expect(await c.$.store.get('relay.url')).toBeUndefined()
})

test('a private folder is required on either OS before writing a key or running Docker', async () => {
  for (const os of ['windows', 'linux'] as const) {
    const env: Record<string, string> = os === 'windows' ? { TEMP: 'C:\\Temp', USERPROFILE: 'C:\\Users\\someone' } : {}
    const c = await dockerComputer({ env, run: () => ({ ...ok, exitCode: 1 }) })
    expect(await runHere(c.$, { docker: true }, PUBLIC.appOrigin, os, { progress() {} }))
      .toMatchObject({ problem: expect.stringContaining('private key file') })
    expect(c.files.size).toBe(0)
    expect(c.ran.some(r => r.argv[0] === 'docker')).toBe(false)
    if (os === 'windows') {
      expect(c.ran[0]!.env?.AFAR_LAUNCH_DIR).toBe('C:\\Users\\someone\\.afar-docker-relay')
      expect(c.ran[0]!.argv.at(-1)).toContain('SetAccessRuleProtection($true, $false)')
    }
  }
})

test('a missing keyRequired flag or a failed key save cannot complete Docker setup', async () => {
  const c = await dockerComputer({ run: argv => argv[1] === 'run' ? ok : undefined })
  const start = () => runHere(c.$, { docker: true }, PUBLIC.appOrigin, 'linux', { progress() {} })
  c.serve(async () => info())
  expect(await start()).toMatchObject({ problem: expect.stringContaining('did not confirm') })
  expect(await c.$.store.get('relay.key.' + local)).toBeUndefined()
  c.serve(async () => reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired: true }))
  Object.assign(c.$.store, { set: (_name: string, key: string) => { throw new Error(key) } })
  expect(await start()).toEqual({ problem: "Afar couldn't save the Docker relay's access key on this computer. Pick Docker here again." })
})

test('Docker diagnostics that quote the env file stay out of the result, pane and transcript', async () => {
  const lines: string[] = []
  let contents = ''
  const c = await dockerComputer({ answers: [CHOICES.hereTailnet, 'Yes, run it'], run: argv => {
    if (argv[1] !== 'run') return undefined
    contents = c.files.get(argv[argv.indexOf('--env-file') + 1]!)!
    return { exitCode: 125, stdout: contents, stderr: contents }
  } })
  const note = (text: string) => { lines.push(text) }
  const said = await relayFlow(c.$, { identity: c.identity, log: note, progress: note })
  const key = contents.slice('RELAY_ACCESS_KEY='.length).trim()
  expect(key.length).toBe(43)
  expect(said).toEqual({ isError: true, text: 'Docker could not start the relay.' })
  expect(JSON.stringify([c.ran, lines, said, c.asked]).includes(key)).toBe(false)
})

test('Funnel off for the tailnet shows where to turn it on and goes on by itself; a missing image falls back to the Cloudflare steps', async () => {
  let tries = 0
  const funnelOff = await dockerComputer({ run: argv => docker(argv) ?? (argv[1] === 'run' ? { exitCode: 0, stdout: '', stderr: '' }
    : argv[1] === 'funnel' && ++tries < 3 ? { exitCode: 1, stdout: 'Funnel is not enabled on your tailnet.\nTo enable, visit:\n\n  https://login.tailscale.com/f/funnel?node=abc\n', stderr: '' }
    : argv[1] === 'funnel' ? { exitCode: 0, stdout: '', stderr: '' } : undefined) })
  const here = await lookHere(funnelOff.$)
  expect(here).toEqual({ docker: true, tailnet: { cli: 'tailscale', address: 'https://box.tail1.ts.net' } })
  const shown: (string | undefined)[] = []
  expect(await runHere(funnelOff.$, here, PUBLIC.appOrigin, 'linux', { progress: (_text, link) => shown.push(link) }))
    .toEqual({ base: 'https://box.tail1.ts.net' })
  expect(tries).toBe(3)
  expect(shown).toEqual(['https://login.tailscale.com/f/funnel?node=abc', undefined])

  const lines: string[] = []
  const noImage = await dockerComputer({ answers: [CHOICES.here, 'Yes, run it'], run: argv => argv[1] === 'version'
    ? { exitCode: 0, stdout: '27.0.1', stderr: '' }
    : argv[1] === 'run' ? { exitCode: 125, stdout: '', stderr: 'Error response from daemon: manifest unknown' } : undefined })
  const said = await relayFlow(noImage.$, { identity: noImage.identity, log: text => lines.push(text) })
  expect(said).toMatchObject({ isError: true, text: expect.stringContaining('is not published yet') })
  expect(lines[1]).toContain(DEPLOY_LINK)
  expect(await noImage.$.store.get('relay.url')).toBeUndefined()
})

test('going back to the shared relay moves the phones back the same way', async () => {
  const c = await computer({ answers: [CHOICES.back] })
  await c.phone('iphone')
  await useRelay(c.$, c.identity, own)
  const said = await relayFlow(c.$, { identity: c.identity, log: () => {} })
  expect(said.text).toContain("Afar now uses Afar's shared relay.")
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  // Its room there is still this computer's, under the same id: the phone's entry is made again in it.
  expect(c.requests.filter(r => r.url === shared + '/v1/rooms')).toEqual([])
  expect(c.requests.filter(r => r.url.startsWith(`${shared}/v1/rooms/${room}/devices`)).map(r => r.method)).toEqual(['DELETE', 'POST'])
  // Each move went out over the relay the phone used then.
  expect(c.requests.filter(r => r.url.endsWith('/send')).map(r => new URL(r.url).origin)).toEqual([shared, own])
})

test('a relay changed before the phone scans makes the code again there, from the relay now saved', async () => {
  const c = await computer()
  const said = await useRelay(c.$, c.identity, own)
  for (const step of ['starting', 'scan', 'code']) expect(pairingIsStale(step, said)).toBe(true)
  for (const step of ['idle', 'done', 'failed']) expect(pairingIsStale(step, said)).toBe(false)
  expect(pairingIsStale('scan', { text: 'Afar keeps the shared relay.' })).toBe(false)
  // The new code is made from loadConfig, which now gives the relay just saved.
  expect((await loadConfig(c.$)).relayUrl).toBe(own)
})
