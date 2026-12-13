// Pair-by-link end to end (run by pair-link-e2e.mjs; docs/server.md): a real
// relay on 127.0.0.1 (afar-core relay serve), the built web app served beside
// it on one origin, the background host's link code (pairing/link.ts) on a fake
// `$` with real files, asked for links as `scripts/afar-server.sh pair-link`
// asks (which itself needs a terminal; server-script.test.mjs runs it in one),
// and headless Chromium driven over CDP opening them: a wrong server, the
// right one paired and listed, the same link again, and expired ones, by the
// browser's clock and by the relay's.
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import { connect } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { createIdentity } from '../src/identity/index'
import { createRelayClient } from '../src/bridge/index'
import { PairingSession } from '../src/pairing/controller'
import { serveAsks } from '../src/pairing/link'
import { createTicket, exportPublicKey, generateKeyPair, ticketToUrl } from '../src/vendor/deps.js'
import { fakeEngine, makeRoom, sleep, startRelay } from './fake-engine'

const [helperBin, root] = process.argv.slice(2)
if (!helperBin || !root) throw new Error('usage: node scripts/pair-link-e2e.mjs <afar-core> <repository root>')
const APP = 'http://127.0.0.1:5174'
const SERVER = 'E2E-SERVER'
const dist = join(root, 'web', 'dist')
if (!existsSync(join(dist, 'index.html'))) throw new Error('build the web app first: cd web && npx vite build')

const checks: [string, boolean][] = []
function check(name: string, ok: boolean) {
  checks.push([name, ok])
  console.log((ok ? 'ok   ' : 'FAIL ') + name)
}

// The app and the relay on one origin, as a relay of your own serves them: the app's CSP allows its own origin.
function appServer(relay: string): Promise<Server> {
  const target = new URL(relay)
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' }
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/v1/')) {
      const forward = request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, answer => {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(res)
      })
      forward.on('error', () => { res.writeHead(502); res.end() })
      req.pipe(forward)
      return
    }
    const path = join(dist, decodeURIComponent((req.url ?? '/').split(/[?#]/)[0]!))
    const file = existsSync(path) && extname(path) ? path : join(dist, 'index.html')
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  })
  server.on('upgrade', (req, socket, head) => {
    const upstream = connect(Number(target.port), target.hostname, () => {
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n` +
        Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n')
      upstream.write(head)
      socket.pipe(upstream).pipe(socket)
    })
    upstream.on('error', () => socket.destroy())
    socket.on('error', () => upstream.destroy())
  })
  return new Promise(resolve => server.listen(5174, '127.0.0.1', () => resolve(server)))
}

function findChromium(): string {
  if (process.env.AFAR_CHROME) return process.env.AFAR_CHROME
  const cache = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
    : process.platform === 'darwin' ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright')
  const inner = { win32: 'chrome-win64/chrome.exe', darwin: 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', linux: 'chrome-linux/chrome' }[
    process.platform as 'win32' | 'darwin' | 'linux']
  const builds = existsSync(cache) ? readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9))) : []
  const found = builds.map(d => join(cache, d, inner)).find(existsSync)
  if (!found) throw new Error("No Chromium: set AFAR_CHROME or install Playwright's chromium")
  return found
}

/** Headless Chromium over CDP; each page in a browser context of its own, so each is a browser never paired before. */
async function chromium() {
  const profile = mkdtempSync(join(tmpdir(), 'afar-pair-link-profile-'))
  const child = spawn(findChromium(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
  let url = ''
  for (let i = 0; i < 100 && !url; i++) {
    await sleep(100)
    try {
      const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')
      url = `ws://127.0.0.1:${port}${path}`
    } catch { /* Not written yet. */ }
  }
  const ws = new WebSocket(url)
  await new Promise(resolve => ws.addEventListener('open', resolve))
  let id = 0
  const waiting = new Map<number, (m: { result?: any; error?: { message: string } }) => void>()
  ws.addEventListener('message', event => {
    const message = JSON.parse(String(event.data))
    waiting.get(message.id)?.(message)
    waiting.delete(message.id)
  })
  const call = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    const message = { id: ++id, method, params, ...(sessionId && { sessionId }) }
    waiting.set(message.id, m => (m.error ? reject(new Error(method + ': ' + m.error.message)) : resolve(m.result)))
    ws.send(JSON.stringify(message))
  })
  async function page(address: string, clockAheadMs = 0) {
    const { browserContextId } = await call('Target.createBrowserContext')
    const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    await call('Page.enable', {}, sessionId)
    if (clockAheadMs) {
      await call('Page.addScriptToEvaluateOnNewDocument', { source:
        `{ const ahead = ${clockAheadMs}, real = Date.now; Date.now = () => real() + ahead; }` }, sessionId)
    }
    await call('Page.navigate', { url: address }, sessionId)
    const run = async (expression: string) => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value
    return {
      run,
      text: async () => String(await run('document.body ? document.body.innerText : ""')),
      async waitFor(texts: string[], ms = 20_000): Promise<string | undefined> {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
          const body = await this.text()
          const found = texts.find(t => body.includes(t))
          if (found) return found
        }
        return undefined
      },
      press: (label: string) => run(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(label)})); b && b.click(); return !!b })()`),
      goto: (to: string) => call('Page.navigate', { url: to }, sessionId),
      close: () => call('Target.disposeBrowserContext', { browserContextId }),
    }
  }
  return {
    page,
    async close() {
      await call('Browser.close').catch(() => {})
      child.kill()
      await sleep(300)
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) } catch { /* Chromium may still hold a file. */ }
    },
  }
}

/** A link asked of the background host as `pair-link` asks: a new ask in the private links folder, answered beside it. */
async function pairLink(home: string): Promise<string> {
  const links = join(home, '.claude', 'afar-host', 'links')
  const id = randomBytes(16).toString('hex')
  writeFileSync(join(links, id + '.ask'), '', { flag: 'wx', mode: 0o600 })
  const answer = join(links, id + '.link')
  for (const end = Date.now() + 30_000; Date.now() < end; await sleep(200)) {
    if (!existsSync(answer)) continue
    const { url, error } = JSON.parse(readFileSync(answer, 'utf8')) as { url?: string; error?: string }
    rmSync(answer, { force: true })
    if (url) return url
    throw new Error('no link: ' + error)
  }
  throw new Error('the host did not answer')
}

const children: ChildProcess[] = []
const relay = await startRelay(helperBin)
children.push(relay.child)
const server = await appServer(relay.local)
const home = mkdtempSync(join(tmpdir(), 'afar-srv-'))
const hostFolder = join(home, '.claude', 'afar-host')
mkdirSync(join(hostFolder, 'links'), { recursive: true, mode: 0o700 })

// The background host: the mod's link code on real files, with this computer named for the test.
const { $ } = fakeEngine({ local: relay.local })
Object.assign($.fs, {
  exists: async (path: string) => existsSync(path),
  list: async (path: string) => readdirSync(path, { withFileTypes: true }).map(e => ({ name: e.name, kind: e.isDirectory() ? 'dir' : 'file' })),
  read: async (path: string) => readFileSync(path, 'utf8'),
  write: async (path: string, text: string) => writeFileSync(path, text),
  remove: async (path: string) => rmSync(path, { force: true }),
})
await makeRoom($, relay.local, relay.data, APP)
const identity = { ...createIdentity($), computerName: async () => SERVER }
const client = createRelayClient($, identity, APP)
const host = serveAsks($, hostFolder, '/', async show => new PairingSession({
  relay: client, identity, appOrigin: APP, byLink: true, show,
  after: (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t) },
  now: Date.now,
  onPaired: async () => {},
  forget: async deviceId => identity.removeDevice(deviceId),
}))

const browser = await chromium()
try {
  const link = await pairLink(home)
  const fp = new URLSearchParams(link.split('#')[1]).get('fp')!

  // A link whose key is another server's: refused before any hello, so the real link still works after it.
  const other = await exportPublicKey((await generateKeyPair()).publicKey)
  const forged = link.replace(/([#&])mk=[^&]*/, `$1mk=${other}`)
  const wrong = await browser.page(forged)
  check('a link with another server\'s key is refused', await wrong.waitFor(["doesn't match its computer"]) !== undefined)
  await wrong.close()

  const first = await browser.page(link)
  check('the link shows the server, its key and relay before pairing',
    await first.waitFor(['Pair this browser?']) !== undefined && (await first.text()).includes(SERVER) &&
    (await first.text()).includes('Key ' + fp) && (await first.text()).includes('127.0.0.1:5174'))
  check('nothing reaches the server before Pair this browser is pressed', (await identity.devices()).length === 0)
  await first.run(`(() => { const i = document.querySelector('.pair-name input'); i.value = 'QA laptop'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await first.press('Pair this browser')
  check('pressing Pair this browser connects with no code', await first.waitFor(['Connected to ' + SERVER]) !== undefined)
  const devices = await identity.devices()
  check('the server records one browser, under its chosen name, paired by link',
    devices.length === 1 && devices[0]!.label === 'QA laptop' && devices[0]!.byLink === true)
  await first.goto(APP + '/')
  check('the web app lists the server', await first.waitFor([SERVER]) !== undefined && !(await first.text()).includes('Pair this browser?'))
  await first.close()

  const again = await browser.page(link)
  await again.waitFor(['Pair this browser?'])
  await again.press('Pair this browser')
  check('the same link opened again says it was already used', await again.waitFor(['This link was already used']) !== undefined)
  check('and lets nobody else in', (await identity.devices()).length === 1)
  await again.close()

  const late = await browser.page(await pairLink(home), 11 * 60_000)
  check('a link opened after its 10 minutes is refused', await late.waitFor(['This code expired']) !== undefined)
  check('and pairs nothing', (await identity.devices()).length === 1)
  await late.close()

  // The relay's own clock: a ticket past its time there is refused even where the browser's clock says it still runs.
  const keys = await identity.machineKeys()
  const room = await client.ensureRoom()
  const ticket = await createTicket({ relay: room.relay, room: room.room, machinePublicKey: keys.publicKey, ttlMs: 2_000 })
  await client.openTicket(ticket.ticketId, ticket.expiresAt)
  await sleep(3_000)
  const stale = `${ticketToUrl(APP, ticket)}&${new URLSearchParams({ mk: keys.publicKey, cn: SERVER, by: 'link' }).toString()}`
  const behind = await browser.page(stale, -60_000)
  await behind.waitFor(['Pair this browser?'])
  await behind.press('Pair this browser')
  check('a link past its time on the relay is refused there, whatever the browser\'s clock says',
    await behind.waitFor(['This link was already used', 'This code expired']) !== undefined)
  check('and pairs nothing either', (await identity.devices()).length === 1)
  await behind.close()
} finally {
  host.cancel()
  await browser.close()
  server.close()
  for (const child of children) child.kill()
  await sleep(300)
  rmSync(home, { recursive: true, force: true })
  rmSync(relay.data, { recursive: true, force: true })
}
const failed = checks.filter(([, ok]) => !ok).length
console.log(JSON.stringify({ checks: checks.length, failed }))
process.exit(failed ? 1 : 0)
