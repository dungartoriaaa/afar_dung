// Pull to refresh, end to end (run by refresh-delay.mjs): the phone app
// built in web/dist, in headless Chromium, paired with a computer whose hub is
// the mod's real mirror (mirror/session.ts: its tick, held poll, ping answer
// and writer) on the fake engine (fake-engine.ts), through a relay on
// 127.0.0.1 (afar-core relay serve). Between the phone and the relay, a
// proxy that delays every byte by half the round trip each way, as 5G and
// Tailscale Funnel do, and (with its path given) afar-net's own relay proxy
// (net/proxy.go) in front of the relay, as on the owner's computer.
//
// `busy`: the computer under load. Every engine call of the mod waits for a
// busy Claude Code's main thread (0 to 2 x LAG_MS each), the session streams
// a reply all the while, and CPU burners keep half the cores at work.
//
// Measures, per refresh: the pull's release to the spinner's end, the ping to
// the relay's receipt (the link alone), and the ping to the first message from
// the computer; what the phone asked of the computer meanwhile, by type. Then,
// with the phone's CPU four times slower, a tap to each sheet or screen drawn
// (commands, session options, files) or screen (a thread, settings with the
// paired phones), and whether the page stayed on screen meanwhile. Exits 1
// when a refresh misses its bound (1.5 s idle, 3 s busy), a sheet takes over
// 100 ms, the page went blank, or the home screen asked for its lists more
// than once per pull.
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpus, homedir, tmpdir } from 'node:os'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { createServer as createTcpServer, connect, type Socket } from 'node:net'
import { extname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { createIdentity } from '../src/identity/index'
import { mirrorSession } from '../src/mirror/session'
import { createTicket, exportPrivateKeyJwk, exportPublicKey, generateKeyPair } from '../src/vendor/deps.js'
import { ELSEWHERE, fakeEngine, makeRoom, sleep } from './fake-engine'

const [helperBin, dist, rttArg = '150', load = 'idle', proxyArg = '-', runsArg = '6'] = process.argv.slice(2)
const netProxy = proxyArg === '-' ? '' : proxyArg
if (!helperBin || !dist || !['idle', 'busy'].includes(load)) {
  throw new Error('usage: node scripts/refresh-delay.mjs <afar-core> <web dist> [rtt ms] idle|busy [net proxy, or -] [refreshes]')
}
const RTT = Number(rttArg)
const RUNS = Number(runsArg)
const isBusy = load === 'busy'
/** A busy engine's main thread: how long an engine call waits for it, on average. */
const LAG_MS = 40
const BOUND_MS = isBusy ? 3000 : 1500
const SHEET_MS = 100
/** Whole screens, timed too but bound only to stay on screen: a sheet opens over one within SHEET_MS. */
const SCREENS = new Set(['thread', 'settings'])
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url')
const hash = (b: Uint8Array) => b64(createHash('sha256').update(b).digest())
const children: ChildProcess[] = []
const servers: { close(): void }[] = []

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' }

/** The app's files, the seed page, and /v1 (requests and sockets) on to `relayPort`, as the relay that serves the app does. */
function front(relayPort: number, seedScript: string): Promise<number> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path.startsWith('/v1/')) {
      const out = httpRequest({ host: '127.0.0.1', port: relayPort, path: req.url, method: req.method,
        headers: { ...req.headers, host: '127.0.0.1:' + relayPort } }, answer => {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(res)
      })
      out.on('error', () => { res.writeHead(502); res.end() })
      req.pipe(out)
      return
    }
    if (path === '/seed') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(`<!doctype html><script>${seedScript}</script>`)
      return
    }
    const file = join(dist, path === '/' || !extname(path) ? 'index.html' : path)
    if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    res.end(readFileSync(file))
  })
  server.on('upgrade', (req, phone, head) => {
    const relay = connect(relayPort, '127.0.0.1', () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries({ ...req.headers, host: '127.0.0.1:' + relayPort })
        .map(([k, v]) => `${k}: ${v}`), '', '']
      relay.write(lines.join('\r\n'))
      if (head.length) relay.write(head)
      relay.pipe(phone)
      phone.pipe(relay)
    })
    relay.on('error', () => phone.destroy())
    phone.on('error', () => relay.destroy())
  })
  servers.push(server)
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as { port: number }).port)))
}

function startHelper(argv: string[], readPort: (line: string) => number | undefined): Promise<{ child: ChildProcess; port: number }> {
  const child = spawn(argv[0]!, argv.slice(1))
  children.push(child)
  return new Promise(resolve => createInterface({ input: child.stdout! }).on('line', line => {
    const port = readPort(line)
    if (port) resolve({ child, port })
  }))
}

function findChromium() {
  if (process.env.AFAR_CHROME) return process.env.AFAR_CHROME
  const cache = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
    : process.platform === 'darwin' ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright')
  const builds = existsSync(cache) ? readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9))) : []
  const inner = { win32: 'chrome-win64/chrome.exe', darwin: 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', linux: 'chrome-linux/chrome' }[
    process.platform as 'win32' | 'darwin' | 'linux']
  const found = builds.map(d => join(cache, d, inner)).find(existsSync)
  if (!found) throw new Error("No Chromium: set AFAR_CHROME or install Playwright's chromium")
  return found
}

/** Headless Chromium on its own throwaway profile, driven over CDP. */
async function chromium() {
  const profile = mkdtempSync(join(tmpdir(), 'afar-refresh-profile-'))
  const chrome = spawn(findChromium(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
  children.push(chrome)
  let url: string | undefined
  for (let i = 0; i < 100 && !url; i++) {
    await sleep(100)
    try {
      const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')
      url = `ws://127.0.0.1:${port}${path}`
    } catch {}
  }
  const ws = new WebSocket(url!)
  await new Promise(resolve => ws.addEventListener('open', resolve))
  let id = 0
  const waiting = new Map<number, (m: any) => void>()
  ws.addEventListener('message', event => {
    const message = JSON.parse(String(event.data))
    if (message.id && waiting.has(message.id)) { waiting.get(message.id)!(message); waiting.delete(message.id) }
  })
  const call = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    const message = { id: ++id, method, params, ...(sessionId && { sessionId }) }
    waiting.set(message.id, m => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)))
    ws.send(JSON.stringify(message))
  })
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
  const page = (method: string, params: object = {}) => call(method, params, sessionId)
  const evaluate = async (expression: string) => {
    const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const close = async () => {
    await call('Browser.close').catch(() => {})
    chrome.kill()
    await sleep(300)
    // Chromium may still hold a file of its profile for a moment: left to the temp folder's cleanup then.
    try { rmSync(profile, { recursive: true, force: true }) } catch {}
  }
  return { page, evaluate, close }
}

// What the page records: each envelope it writes, the relay's receipts, and each envelope that arrives.
const WATCH = `(() => {
  const log = window.__wire = { sent: [], stored: [], heard: [], opened: 0 };
  const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
  log.types = {};
  crypto.subtle.encrypt = (alg, key, data) => {
    try { const type = JSON.parse(new TextDecoder().decode(data)).type; log.types[type] = (log.types[type] || 0) + 1; } catch {}
    return encrypt(alg, key, data);
  };
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...args) {
      super(...args);
      log.opened++;
      this.addEventListener('message', event => {
        const at = performance.now();
        try {
          const frame = JSON.parse(event.data);
          if (frame.t === 'stored') log.stored.push({ at, seq: frame.seq });
          else if (frame.envelope) log.heard.push({ at });
        } catch {}
      });
    }
    send(data) {
      try {
        const value = JSON.parse(data);
        for (const e of Array.isArray(value) ? value : [value]) if (typeof e.seq === 'number') log.sent.push({ at: performance.now(), wall: Date.now(), seq: e.seq });
      } catch {}
      return super.send(data);
    }
  };
})()`

async function main() {
  // The relay, afar-net's proxy in front of it if given, the phone's distance, the app's origin.
  const data = mkdtempSync(join(tmpdir(), 'afar-refresh-relay-'))
  const oneWay = RTT / 2
  // The origin is known only once the outermost port is: the relay is told it by a stand-in listener first.
  const outer = createTcpServer()
  const appPort: number = await new Promise(resolve => outer.listen(0, '127.0.0.1', () => resolve((outer.address() as { port: number }).port)))
  outer.close()
  const origin = `http://127.0.0.1:${appPort}`
  const relay = await startHelper([helperBin, 'relay', 'serve', '--port', '0', '--data', data, '--allow-origin', origin], line => {
    try { const e = JSON.parse(line); return e.type === 'ready' ? e.port : undefined } catch { return undefined }
  })
  const local = `http://127.0.0.1:${relay.port}`
  const toRelay = netProxy ? (await startHelper([netProxy, '127.0.0.1:' + relay.port], line => Number(line) || undefined)).port : relay.port

  const frontPort = await front(toRelay, readFileSync(process.env.AFAR_REFRESH_SEED!, 'utf8'))
  // The phone's way in: delayed, on the port the relay was told is the app's origin.
  await new Promise<void>((resolve, reject) => {
    const server = createTcpServer(phone => {
      const inner = connect(frontPort, '127.0.0.1')
      const pipe = (from: Socket, to: Socket) => {
        from.on('data', chunk => setTimeout(() => to.write(chunk), oneWay))
        from.on('close', () => setTimeout(() => to.destroy(), oneWay))
        from.on('error', () => to.destroy())
      }
      pipe(phone, inner)
      pipe(inner, phone)
    })
    servers.push(server)
    server.on('error', reject)
    server.listen(appPort, '127.0.0.1', () => resolve())
  })

  // The computer: the relay is its own, published at an address of its own (as through Funnel) and read on loopback.
  const engine = fakeEngine({ local })
  // What a session reads of itself for the ping's answer (mirror/controls.ts usage).
  engine.$.session.usage = async () => ({ context: { tokens: 42_000, window: 200_000, percent: 21 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 30 }] })
  // The hub's reads that brought phone mail, and its sends, by the clock the phone's pings are timed by.
  const fetch0 = engine.$.http.fetch
  engine.$.http.fetch = async (url: string, init: any) => {
    const sentAt = Date.now()
    const r = await fetch0(url, init)
    if (url.includes('/poll') && r.text.includes('"envelope"')) hub.mail.push(Date.now())
    else if (url.endsWith('/send') && init?.body?.includes('"ct"')) hub.sends.push(sentAt)
    if (process.env.AFAR_REFRESH_DEBUG) {
      console.error(sentAt % 100_000, Date.now() - sentAt, init?.method ?? 'GET', url.replace(/^.*\/v1\/rooms\/[^/]+/, ''), r.text.slice(0, 60))
    }
    return r
  }
  const counted = { calls: 0 }
  const $ = engineUnder(engine.$, counted)
  await $.store.set('relay.here', { base: ELSEWHERE, port: relay.port })
  const identity = createIdentity($)
  const room = await makeRoom($, local, data, ELSEWHERE)
  const phone = await pairForBrowser(identity, local, origin, room)

  const session = mirrorSession($, identity, ELSEWHERE, { sessionId: 'session-one', title: 'Refactor the parser', folder: '~/code/app',
    surface: 'cli', status: 'working', hasFiles: true } as any)
  await session.start()

  const browser = await chromium()
  const burners: ChildProcess[] = []
  try {
    await browser.page('Page.enable')
    await browser.page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await browser.page('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await browser.page('Page.addScriptToEvaluateOnNewDocument', { source: WATCH })
    await browser.page('Page.navigate', { url: origin + '/seed' })
    for (let i = 0; i < 100 && !(await browser.evaluate('window.seeded === true').catch(() => false)); i++) await sleep(100)
    await browser.evaluate(`window.seed(${JSON.stringify(phone)})`)
    await browser.page('Page.navigate', { url: origin + '/' })
    // Live, with the session listed.
    for (let i = 0; i < 200; i++) {
      if (await browser.evaluate(`document.body.innerText.includes('Refactor the parser')`).catch(() => false)) break
      await sleep(100)
    }
    if (!(await browser.evaluate(`document.body.innerText.includes('Refactor the parser')`))) throw new Error('the session never showed')

    // The session works: a reply streams all along, as the owner's did.
    let streaming = true
    const stream = (async () => {
      let block = 0
      while (streaming) {
        session.link.paced({ v: 1, type: 'turn.delta', sessionId: 'session-one', rowId: 'block-' + block, text: randomBytes(6).toString('hex') } as any, 'turn-1')
        await sleep(30)
        if (Math.random() < 0.02) session.link.endBlock('block-' + block++)
      }
    })()
    if (isBusy) {
      for (let i = 0; i < Math.max(1, Math.floor(cpus().length / 2)); i++) {
        burners.push(spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }))
      }
    }
    await sleep(3000)

    const results = []
    for (let run = 0; run < RUNS; run++) {
      await sleep(1500 + Math.random() * 1000)
      results.push(profile(await pull(browser)))
    }
    const asked = await browser.evaluate('window.__wire.types') as Record<string, number>
    const sheets = await openSheets(browser)
    streaming = false
    await stream
    const stats = (values: number[]) => {
      const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
      const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? NaN)
      return { p50: q(0.5), p95: q(0.95), max: q(1) }
    }
    const report = {
      load, rttMs: RTT, netProxy: !!netProxy, ...(isBusy && { lagMs: LAG_MS, burners: burners.length }), refreshes: RUNS,
      spinner: stats(results.map(r => r.spinner)),
      receipt: stats(results.map(r => r.receipt)),
      // On the computer: the ping waiting for the hub's read, then the hub's work until it sent, and its engine calls.
      hubRead: stats(results.map(r => r.toRead)),
      hubWork: stats(results.map(r => r.toSend)),
      hubCalls: stats(results.map(r => r.calls)),
      answer: stats(results.map(r => r.answer)),
      unanswered: results.filter(r => r.unanswered).length,
      reconnects: results.reduce((n, r) => n + r.reconnects, 0),
      boundMs: BOUND_MS,
      phoneAsked: asked,
      engineCallsPerSecond: Math.round(counted.calls / ((performance.now() - started) / 1000)),
      sheetsAt4xCpu: sheets,
    }
    console.log(JSON.stringify(report))
    if (process.env.AFAR_REFRESH_DEBUG) for (const r of results) console.error(JSON.stringify(r))
    // The home screen asks for its lists when it opens and at each pull, never on every answer.
    const isCalm = (asked['projects.get'] ?? 0) <= RUNS + 3
    return results.every(r => r.spinner <= BOUND_MS && !r.unanswered) && isCalm &&
      Object.entries(sheets).every(([name, sheet]) => !sheet.blank && !sheet.missing && (SCREENS.has(name) || sheet.ms <= SHEET_MS))
  } finally {
    for (const burner of burners) burner.kill()
    await browser.close()
    await session.close().catch(() => {})
  }
}

/** One pull on the home list: the release to the spinner's end, the ping's receipt and its first answer. */
async function pull(browser: Awaited<ReturnType<typeof chromium>>) {
  const box = await browser.evaluate(`(() => { const r = document.querySelector('.hlist').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 40 } })()`)
  await browser.evaluate(`(() => {
    const w = window.__wire; w.mark = { sent: w.sent.length, stored: w.stored.length, heard: w.heard.length, opened: w.opened };
    window.__pull = { done: undefined, note: false, busy: false };
    new MutationObserver((_, observer) => {
      const chip = document.querySelector('.pull-chip');
      if (document.querySelector('.pull-note')) window.__pull.note = true;
      if (chip && chip.classList.contains('is-busy')) window.__pull.busy = true;
      if (window.__pull.busy && chip && !chip.classList.contains('is-busy') && window.__pull.done === undefined) {
        window.__pull.done = performance.now();
        observer.disconnect();
      }
    }).observe(document.body, { subtree: true, attributes: true, childList: true });
  })()`)
  const touch = (type: string, y?: number) => browser.page('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: box.x, y }] })
  await touch('touchStart', box.y)
  for (let dy = 10; dy <= 220; dy += 15) await touch('touchMove', box.y + dy)
  await browser.evaluate('window.__pull.released = performance.now()')
  await touch('touchEnd')
  for (let i = 0; i < 200; i++) {
    if (await browser.evaluate('window.__pull.done !== undefined')) break
    await sleep(50)
  }
  return browser.evaluate(`(() => {
    const w = window.__wire, p = window.__pull;
    const ping = w.sent.slice(w.mark.sent).find(e => e.at >= p.released);
    const receipt = ping && w.stored.find(s => s.seq === ping.seq && s.at >= ping.at);
    const answer = ping && w.heard.slice(w.mark.heard).find(h => h.at >= ping.at);
    return { pingAt: ping?.wall, spinner: (p.done ?? NaN) - p.released, receipt: receipt ? receipt.at - ping.at : NaN,
      answer: answer ? answer.at - ping.at : NaN, unanswered: p.note, reconnects: w.opened - w.mark.opened };
  })()`)
}

const started = performance.now()

/** Each engine call, and the hub's mail and sends, by wall clock: where a refresh's time went on the computer. */
const hub = { calls: [] as { at: number; name: string }[], mail: [] as number[], sends: [] as number[] }

/**
 * A refresh's time on the computer: from the ping (its relay leg aside) to the
 * read that brought it, then to the first send after that read, and the
 * engine calls in that span, by name.
 */
function profile(result: { pingAt?: number; [key: string]: unknown }) {
  const arrived = (result.pingAt ?? NaN) + RTT / 2
  const read = hub.mail.find(at => at >= arrived) ?? NaN
  const sent = hub.sends.find(at => at >= read) ?? NaN
  const calls = hub.calls.filter(c => c.at >= read && c.at <= sent)
  const names: Record<string, number> = {}
  for (const c of calls) names[c.name] = (names[c.name] ?? 0) + 1
  return { ...result, toRead: Math.round(read - arrived), toSend: Math.round(sent - read), calls: calls.length, names }
}

/**
 * Taps each way into a sheet or screen and times it to the first frame that
 * draws it, with the phone's CPU four times slower; `blank` when the page had
 * nothing on screen meanwhile (a Suspense over the whole app). Back home last.
 */
async function openSheets(browser: Awaited<ReturnType<typeof chromium>>) {
  const define = () => browser.evaluate(`window.__tap = (find, shown) => new Promise(resolve => {
    const target = find();
    if (!target) return resolve({ ms: NaN, blank: false, missing: true });
    let blank = false;
    const started = performance.now();
    const look = () => {
      if (!document.querySelector('#root')?.children.length || !document.querySelector('#root').innerText.trim()) blank = true;
      if (document.querySelector(shown)) return resolve({ ms: Math.round(performance.now() - started), blank });
      if (performance.now() - started > 10000) return resolve({ ms: NaN, blank, missing: true });
      requestAnimationFrame(look);
    };
    target.click();
    look();
  }), true`)
  await define()
  const byLabel = (label: string) => `() => document.querySelector('button[aria-label="${label}"]')`
  const byText = (text: string, within = 'document') => `() => [...${within}.querySelectorAll('button, a, [role=menuitem]')].find(e => e.textContent.includes(${JSON.stringify(text)}))`
  const tap = (find: string, shown: string) => browser.evaluate(`window.__tap(${find}, ${JSON.stringify(shown)})`)
  const close = async () => {
    await browser.page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await browser.page('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    for (let i = 0; i < 40 && await browser.evaluate(`!!document.querySelector('.sheet')`); i++) await sleep(50)
  }
  const sheets: Record<string, { ms: number; blank: boolean; missing?: boolean }> = {}
  await browser.page('Emulation.setCPUThrottlingRate', { rate: 4 })
  try {
    sheets.thread = await tap(byText('Refactor the parser'), '.composer-plus')
    await sleep(1500)
    // The commands sheet: first from the composer's menu, then again (the list known now).
    await browser.evaluate(`document.querySelector('.composer-plus').click()`)
    await sleep(300)
    sheets.commands = await tap(byText('Slash commands', "document.querySelector('.composer-menu')"), '.sheet')
    await sleep(1500)
    await close()
    await browser.evaluate(`document.querySelector('.composer-plus').click()`)
    await sleep(300)
    sheets.commandsAgain = await tap(byText('Slash commands', "document.querySelector('.composer-menu')"), '.sheet')
    await close()
    sheets.session = await tap(byLabel('Session options'), '.sheet')
    await sleep(500)
    await close()
    sheets.files = await tap(byLabel('Files'), '.files-panel')
    await sleep(500)
    await browser.page('Page.navigate', { url: (await browser.evaluate('location.origin')) + '/' })
    for (let i = 0; i < 100 && !(await browser.evaluate(`!!document.querySelector('button[aria-label="Settings"]')`)); i++) await sleep(100)
    await sleep(2500)
    await define()
    sheets.settings = await tap(byLabel('Settings'), '.set-card')
  } finally {
    await browser.page('Emulation.setCPUThrottlingRate', { rate: 1 })
  }
  return sheets
}

/**
 * The fake engine as a busy Claude Code serves it: each call through `$` waits
 * for the main thread when `busy`, and every call is counted. Nouns the fake
 * has not are answered with nothing, as a call the mod catches.
 */
function engineUnder(base: any, counted: { calls: number }): any {
  const wait = () => (isBusy ? sleep(Math.random() * 2 * LAG_MS) : Promise.resolve())
  const wrap = (target: any, path: string): any => new Proxy(target ?? {}, {
    get(object, key) {
      if (typeof key === 'symbol') return object[key]
      const value = object[key]
      if (path === '' && key === 'clock') return wrap(value, 'clock')
      if (typeof value === 'function') {
        return (...args: unknown[]) => {
          counted.calls++
          hub.calls.push({ at: Date.now(), name: path + '.' + key + (path === '.store' && typeof args[0] === 'string' ? ' ' + args[0].replace(/\..*$/, '') : '') })
          // Timers run where the mod's code runs; the engine call that sets one waits like any other.
          if (path === 'clock' && (key === 'after' || key === 'every')) return value.apply(object, args)
          return wait().then(() => value.apply(object, args))
        }
      }
      if (value && typeof value === 'object') return wrap(value, path + '.' + key)
      if (value === undefined) {
        if (path === '' ) return wrap({}, key)
        return async () => { counted.calls++; await wait(); return undefined }
      }
      return value
    },
  })
  return wrap(base, '')
}

/** A phone paired as the mod records one, whose keys the browser takes in (refresh-seed.ts). */
async function pairForBrowser(identity: ReturnType<typeof createIdentity>, local: string, origin: string,
  room: { room: string; computerToken: Uint8Array }) {
  const keys = await generateKeyPair({ extractable: true })
  const publicKey = await exportPublicKey(keys.publicKey)
  const machine = await identity.machineKeys()
  const ticket = await createTicket({ room: room.room, relay: origin, machinePublicKey: machine.publicKey })
  const deviceId = 'phone-' + b64(randomBytes(6))
  await identity.addDevice({ deviceId, label: 'Test phone', publicKey, addedAt: Date.now() - 120_000, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const token = randomBytes(32)
  await fetch(`${local}/v1/rooms/${room.room}/devices`, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + b64(room.computerToken), 'x-afar-id': 'computer' },
    body: JSON.stringify({ deviceId, deviceTokenHash: hash(token) }) })
  return { room: room.room, relay: origin, computer: 'Test computer', machinePublicKey: machine.publicKey, deviceId, deviceToken: b64(token),
    privateKey: await exportPrivateKeyJwk(keys.privateKey), publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret }
}

let ok = false
try {
  ok = await main()
} finally {
  for (const server of servers) server.close()
  for (const child of children) child.kill()
}
process.exit(ok ? 0 : 1)
