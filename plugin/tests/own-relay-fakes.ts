import type { EngineInterface, HttpInit } from 'claude-code'
import { PUBLIC } from '../src/config'
import { createIdentity } from '../src/identity/index'
import { mirroredQuestion, type PhoneMay } from '../src/mirror/asks'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair, open, type Envelope } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

// A computer paired on the shared relay, for the own relay's tests: fakes for
// the network, the commands it runs, the files it writes and the questions it asks.

export const shared = PUBLIC.relayUrl
export const own = 'https://own.example'
export const room = '0123456789abcdef0123456789abcdef'
export type Reply = { ok: boolean; status: number; text: string; headers: Record<string, string> }
export const reply = (value: unknown, status = 200): Reply =>
  ({ ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} })
export const info = (origins = [PUBLIC.appOrigin]) => reply({ afar: 1, version: '0.1.0', origins })

type RunInit = { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }
export type Run = (argv: readonly string[], init: RunInit) => object | undefined

export type ComputerOptions = {
  env?: Record<string, string>
  answers?: string[]
  run?: Run
  /** Files already on disk, such as the plugin's relay bundle. */
  files?: Record<string, string>
  /** `$.plugin.root`. */
  root?: string
  /** `CLAUDE_PLUGIN_DATA`. */
  data?: string
}

export async function computer(options: ComputerOptions = {}) {
  const requests: { url: string; method: string; body?: unknown; auth?: string }[] = []
  const ran: ({ argv: string[] } & RunInit)[] = []
  const asked: { question: string; options: readonly string[] }[] = []
  /** What a paired phone could do with each question as it was asked (mirror/asks.ts): answer, only show, or nothing. */
  const phones: (PhoneMay | undefined)[] = []
  const answers = [...(options.answers ?? [])]
  const files = new Map(Object.entries(options.files ?? {}))
  const slept: number[] = []
  /** Each relay's phones, as `<origin>/v1/rooms/<room>/devices/<id>`: one registered twice is refused, as the relay does. */
  const registered = new Set<string>()
  let serve = async (url: URL, _init: HttpInit): Promise<Reply | undefined> => url.pathname === '/v1/info' ? info() : undefined
  const $ = {
    store: localStore(),
    env: { get: async (name: string) => options.env?.[name] },
    clock: { sleep: async (ms: number) => { slept.push(ms) }, after: () => ({ cancel() {} }) },
    plugin: { name: 'afar', root: options.root ?? '/plugins/afar' },
    fs: {
      read: async (path: string) => {
        const text = files.get(path)
        if (text === undefined) throw Object.assign(new Error('ENOENT ' + path), { code: 'ENOENT' })
        return text
      },
      write: async (path: string, text: string) => { files.set(path, text) },
      remove: async (path: string) => { files.delete(path) },
      exists: async (path: string) => files.has(path),
    },
    process: {
      hookEnv: async () => ({ CLAUDE_PLUGIN_DATA: options.data ?? '/home/someone/.claude/plugins/data/afar' }),
      run: async (argv: readonly string[], init: RunInit = {}) => {
        ran.push({ argv: [...argv], ...init })
        const result = options.run?.(argv, init)
        if (result === null) throw new Error('cannot start')
        return result ?? { exitCode: 127, stdout: '', stderr: 'not found' }
      },
    },
    ui: { ask: async (question: string, opts: { options: readonly string[] }) => {
      asked.push({ question, options: opts.options })
      phones.push(mirroredQuestion({ questions: [{ question, options: opts.options.map(label => ({ label })) }] })?.phone)
      const answer = answers.shift()
      if (answer === undefined) throw new Error('dismissed')
      return answer
    } },
    http: { async fetch(input: string, init: HttpInit = {}) {
      const url = new URL(input)
      requests.push({ url: url.origin + url.pathname, method: init.method ?? 'GET',
        ...(init.body !== undefined && { body: JSON.parse(String(init.body)) }),
        ...(init.headers?.Authorization && { auth: init.headers.Authorization }) })
      const answer = await serve(url, init)
      if (answer) return answer
      if (url.pathname === '/v1/rooms') return reply({ room: JSON.parse(String(init.body)).room }, 201)
      if (url.pathname.endsWith('/devices') && init.method === 'POST') {
        const entry = url.origin + url.pathname + '/' + String(JSON.parse(String(init.body)).deviceId)
        if (registered.has(entry)) return reply({ error: 'device-exists' }, 409)
        registered.add(entry)
        return reply({ ok: true }, 201)
      }
      if (init.method === 'DELETE') return registered.delete(url.origin + url.pathname) ? reply({ ok: true }) : reply({ error: 'not-found' }, 404)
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
  return { $, identity, requests, ran, asked, phones, files, slept, phone, serve: (fn: typeof serve) => { serve = fn } }
}

export const sent = (requests: { url: string; method: string; body?: unknown }[]) =>
  requests.filter(r => r.url.endsWith('/send')).flatMap(r => r.body as (Envelope & { k?: string })[])
