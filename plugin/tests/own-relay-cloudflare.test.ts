import { expect, test } from 'claude-code/testing'
import { loadConfig, PUBLIC } from '../src/config'
import { readDeploy, relayToml, workerName, WRANGLER_SIGN_OUT, wroteApp } from '../src/own-relay/cloudflare'
import { DEPLOY_LINK, ownCloudflare } from '../src/own-relay/flow'
import { computer, info, reply, shared, type ComputerOptions } from './own-relay-fakes'

// "My own Cloudflare relay", set up by Afar: the bundled relay written to the
// plugin's data folder, deployed with Wrangler after the person's yes, checked,
// and the phones moved. Every command is a fake; nothing reaches Cloudflare.

const ROOT = '/plugins/afar'
const DATA = '/home/someone/.claude/plugins/data/afar'
const FOLDER = DATA + '/own-relay'
const WORKER = 'export default { fetch() {} }\n'
const TEMPLATE = [
  'name = "afar-relay"', 'main = "worker.js"', '', '[vars]', 'ALLOWED_APP_ORIGINS = "https://afar-app.afarhq.workers.dev"', '',
  '[[durable_objects.bindings]]', 'name = "ROOMS"', 'class_name = "Room"', '',
  '[assets]', 'directory = "app"', 'binding = "ASSETS"', 'run_worker_first = true', '',
].join('\n')
const BUNDLE = { [ROOT + '/relay-bundle/worker.js']: WORKER, [ROOT + '/relay-bundle/wrangler.toml']: TEMPLATE }
const SET_UP = 'Yes, set it up'
const ok = (stdout = '') => ({ exitCode: 0, stdout, stderr: '' })
const failed = (stderr: string) => ({ exitCode: 1, stdout: '', stderr })
const NOT_LOGGED_IN = 'X [ERROR] Not logged in. Please run `wrangler login`.'
const nameIn = (toml: string | undefined) => /^name = "(.+)"$/m.exec(toml ?? '')?.[1]
const CORE = '/opt/afar/afar-core'
const WROTE = '{"type":"written","files":61}\n'
const APP_STEP = 'Getting the phone app ready to go up with your relay…'
const NO_APP_STEP = 'Your relay goes up without its own copy of the phone app; phones keep opening the hosted app, and the relay works the same.'

/**
 * A computer with Node 22 whose Wrangler answers `deploy` from `deploys` in
 * turn (the last one repeats), each given the Worker's name, and signs in.
 */
async function cloudflare(deploys: ((name: string) => object)[], options: ComputerOptions = {}) {
  const lines: string[] = []
  const steps: string[] = []
  let made: Awaited<ReturnType<typeof computer>> | undefined
  let deployed = 0
  let keyRequired = false
  const c = made = await computer({
    answers: [SET_UP], files: BUNDLE, ...options,
    run: (argv, init) => {
      const own = options.run?.(argv, init)
      if (own !== undefined) return own
      const tail = argv.slice(argv.indexOf('node') >= 0 ? argv.indexOf('node') : argv.indexOf('npx'))
      if (tail[0] === 'node') return ok('v22.12.0\n')
      if (tail.at(-1) === 'login') return ok('Successfully logged in.')
      if (tail.includes('secret')) {
        keyRequired = true
        return ok(init.stdin)
      }
      const sep = init.cwd?.includes('\\') ? '\\' : '/'
      const name = nameIn(made!.files.get(init.cwd + sep + 'wrangler.toml'))!
      return deploys[Math.min(deployed++, deploys.length - 1)]!(name)
    },
  })
  const serveInfo = async (url: URL) => url.pathname === '/v1/info'
    ? reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired }) : undefined
  c.serve(serveInfo)
  await c.phone('iphone')
  const run = () => ownCloudflare(c.$, { identity: c.identity, log: text => lines.push(text), progress: text => steps.push(text) })
  return { ...c, lines, steps, run, serveInfo }
}

const deployedAt = (name: string) => ok(`Uploaded ${name} (2.1 sec)\nDeployed ${name} triggers (0.4 sec)\n  https://${name}.someone.workers.dev\n` +
  'Current Version ID: 0000')

const secretArgs = (name: string) => ['--yes', '--ignore-scripts', 'wrangler@4.164.0', 'secret', 'put', 'RELAY_ACCESS_KEY', '--name', name]

test('a Worker name is afar-relay and six letters or digits; the toml changes only the top-level name and the app origin', () => {
  expect(workerName(new Uint8Array([0, 1, 25, 26, 35, 36]))).toBe('afar-relay-abz09a')
  const toml = relayToml(TEMPLATE, 'afar-relay-abc123', 'https://app.example')
  expect(toml).toContain('name = "afar-relay-abc123"\nmain = "worker.js"')
  expect(toml).toContain('ALLOWED_APP_ORIGINS = "https://app.example"')
  expect(toml).toContain('name = "ROOMS"')
  expect(toml).toContain('[assets]\ndirectory = "app"')
  // Without the app's files the [assets] section goes, and nothing else.
  expect(relayToml(TEMPLATE, 'afar-relay-abc123', 'https://app.example', false)).toBe(toml.replace(/\n\[assets\][^]*$/, ''))
})

test("afar-core's line says it wrote the app; anything else is no app", () => {
  expect(wroteApp('note\r\n' + WROTE)).toBe(true)
  for (const said of ['', '{"type":"written","files":0}', '{"type":"error"}', 'written']) expect(wroteApp(said), said).toBe(false)
})

test("Wrangler's output gives the address, a sign-in, the accounts, the workers.dev page, or its first error line", () => {
  expect(readDeploy(deployedAt('afar-relay-abc123'), 'afar-relay-abc123')).toEqual({ url: 'https://afar-relay-abc123.someone.workers.dev' })
  expect(readDeploy(failed(NOT_LOGGED_IN), 'n')).toEqual({ login: true })
  const accounts = 'X [ERROR] More than one account available but unable to select one in non-interactive mode.\n' +
    'Available accounts are (`<name>`: `<account_id>`):\n  `Work`: `' + 'a'.repeat(32) + '`\n  `Home`: `' + 'b'.repeat(32) + '`\n'
  expect(readDeploy(failed(accounts), 'n')).toEqual({ accounts: [{ name: 'Work', id: 'a'.repeat(32) }, { name: 'Home', id: 'b'.repeat(32) }] })
  const page = `https://dash.cloudflare.com/${'c'.repeat(32)}/workers/onboarding`
  expect(readDeploy(failed('X [ERROR] You can either deploy your worker to one or more routes by specifying them in your ' +
    `wrangler.toml file, or register a workers.dev subdomain here:\n${page}`), 'n')).toEqual({ subdomain: page })
  expect(readDeploy(failed('\x1b[31mX [ERROR]\x1b[0m A request to the Cloudflare API failed. [code: 10000]\nmore'), 'n'))
    .toEqual({ problem: 'Cloudflare did not take the relay: A request to the Cloudflare API failed. [code: 10000]' })
  expect(readDeploy(undefined, 'n')).toEqual({ problem: "Afar couldn't start npx, so nothing changed." })
})

test('after the yes, Afar writes the relay, signs the person in, deploys it, checks it answers and moves the phones', async () => {
  const c = await cloudflare([() => failed(NOT_LOGGED_IN), deployedAt])
  const said = await c.run()
  expect(c.asked[0]!.question).toContain('Afar puts a relay on your free Cloudflare account')
  // The safe answer first: a program that picks the first option deploys nothing.
  expect(c.asked[0]!.options).toEqual(['No', SET_UP, 'Show the steps instead'])
  const name = nameIn(c.files.get(FOLDER + '/wrangler.toml'))!
  expect(name).toMatch(/^afar-relay-[a-z0-9]{6}$/)
  const url = `https://${name}.someone.workers.dev`
  expect(said).toMatchObject({ isMoved: true, text: expect.stringContaining(`Afar now uses ${url}. iphone switches by itself`) })
  expect((await loadConfig(c.$)).relayUrl).toBe(url)
  // The bundle as built, and its wrangler.toml with this relay's name and the phone app it lets in.
  expect(c.files.get(FOLDER + '/worker.js')).toBe(WORKER)
  expect(c.files.get(FOLDER + '/wrangler.toml')).toContain(`ALLOWED_APP_ORIGINS = "${PUBLIC.appOrigin}"`)
  // The exact Wrangler relay/package.json pins, fetched without running any package's install scripts.
  expect(c.ran.map(r => r.argv.join(' '))).toEqual(['node --version', 'npx --yes --ignore-scripts wrangler@4.164.0 deploy',
    'npx --yes --ignore-scripts wrangler@4.164.0 login', 'npx --yes --ignore-scripts wrangler@4.164.0 deploy',
    ['npx', ...secretArgs(name)].join(' ')])
  const key = c.ran.at(-1)!.stdin!
  expect(/^[a-zA-Z0-9_-]{43}$/.test(key)).toBe(true)
  expect(await c.$.store.get('relay.key.' + url) === key).toBe(true)
  expect(c.requests.filter(r => r.auth === 'Bearer ' + key).map(r => r.url)).toEqual([url + '/v1/rooms'])
  expect(JSON.stringify([said, c.lines, c.steps, c.asked, [...c.files], c.ran.map(r => [r.argv, r.env])]).includes(key)).toBe(false)
  for (const step of c.ran.slice(1)) {
    expect(step.cwd).toBe(FOLDER)
    // No agent mode in Wrangler, and no credential of any kind from Afar.
    expect(step.env).toEqual({ NO_COLOR: '1', FORCE_COLOR: '0', WRANGLER_SEND_METRICS: 'false', CLAUDECODE: '',
      ...(step.argv.includes('secret') && { WRANGLER_LOG_SANITIZE: 'true' }) })
  }
  // The deployment record keeps the name. The key is stored by relay address.
  expect(await c.$.store.get('relay.cloudflare')).toEqual({ name })
  expect(c.steps).toEqual([
    'Looking for Node on this computer…',
    APP_STEP,
    NO_APP_STEP,
    "Deploying your relay to Cloudflare. The first time takes a minute to fetch Wrangler, Cloudflare's tool…",
    'Sign in to Cloudflare in the browser window that opened. No account yet? Make a free one there.',
    'Deploying your relay…',
    `Waiting for your relay at ${url} to answer…`,
    'Setting the access key for your relay…',
    'Moving your phones to your relay…',
  ])
  expect(c.lines).toEqual([said.text])
  // Wrangler's sign-in stays on this computer: the person is told how to end it.
  expect(said.text.endsWith('\n' + WRANGLER_SIGN_OUT)).toBe(true)
  expect(WRANGLER_SIGN_OUT).toContain('To sign it out: npx --yes --ignore-scripts wrangler@4.164.0 logout')
})

test('updating the same keyed relay keeps its key and existing room without creating another', async () => {
  const c = await cloudflare([deployedAt], { answers: [SET_UP, SET_UP] })
  expect((await c.run()).isMoved).toBe(true)
  const base = (await loadConfig(c.$)).relayUrl
  const key = await c.$.store.get('relay.key.' + base)
  const room = await c.$.store.get('relay.room.' + base)
  expect(room).toBeDefined()
  const commands = c.ran.length
  const requests = c.requests.length
  const again = await c.run()
  expect(again.text).toContain('already uses ' + base)
  expect(c.ran.slice(commands).map(r => r.argv.at(-1))).toEqual(['--version', 'deploy'])
  expect(c.requests.slice(requests).every(r => r.url === base + '/v1/info')).toBe(true)
  expect(await c.$.store.get('relay.room.' + base)).toEqual(room)
  expect(await c.$.store.get('relay.key.' + base) === key).toBe(true)
})

test('a keyed relay with no locally kept key gets a replacement for that Worker', async () => {
  const c = await cloudflare([deployedAt])
  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, origins: [PUBLIC.appOrigin], keyRequired: true }) : undefined)
  expect((await c.run()).isMoved).toBe(true)
  const key = c.ran.find(r => r.argv.includes('secret'))?.stdin
  expect(typeof key).toBe('string')
  expect(await c.$.store.get('relay.key.' + (await loadConfig(c.$)).relayUrl) === key).toBe(true)
})

test('a rejected secret reports one line even if Wrangler echoes stdin, and keeps and moves nothing', async () => {
  const c = await cloudflare([deployedAt], { run: (argv, init) => argv.includes('secret') ? failed('error: ' + init.stdin) : undefined })
  const said = await c.run()
  expect(said).toEqual({ isError: true, text: "Cloudflare did not take your relay's access key. Set up the same relay again." })
  const put = c.ran.find(r => r.argv.includes('secret'))!
  expect(typeof put.stdin).toBe('string')
  expect(JSON.stringify([said, c.lines, c.steps, c.asked, put.argv, put.env]).includes(put.stdin!)).toBe(false)
  const base = 'https://' + put.argv.at(-1) + '.someone.workers.dev'
  expect(await c.$.store.get('relay.key.' + base)).toBeUndefined()
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(c.requests.every(r => r.url.endsWith('/v1/info'))).toBe(true)
})

test('secret propagation must be confirmed before saving the key or moving phones', async () => {
  const c = await cloudflare([deployedAt], { answers: [SET_UP, SET_UP] })
  const name = 'afar-relay-abc123'
  const base = 'https://' + name + '.someone.workers.dev'
  await c.$.store.set('relay.cloudflare', { name })
  await c.$.store.set('relay.key.' + base, 'obsolete-local-key')
  c.serve(async url => url.pathname === '/v1/info' ? info() : undefined)
  expect(await c.run()).toEqual({ isError: true, text: 'Your relay has not confirmed its access key yet. Set it up again.' })
  expect(await c.$.store.get('relay.key.' + base)).toBeUndefined()
  expect(c.requests.every(r => r.url === base + '/v1/info')).toBe(true)
  // A lagging read on retry does not rotate the key again while waiting.
  let reads = 0
  c.serve(async url => url.pathname === '/v1/info' && ++reads <= 2 ? info() : c.serveInfo(url))
  expect((await c.run()).isMoved).toBe(true)
  expect(c.ran.filter(r => r.argv.includes('secret'))).toHaveLength(2)
  expect(await c.$.store.get('relay.key.' + base) === c.ran.at(-1)!.stdin).toBe(true)
})

test('a local store failure reports how to retry and never returns the key or moves the phones', async () => {
  const c = await cloudflare([deployedAt])
  const set = c.$.store.set.bind(c.$.store)
  Object.assign(c.$.store, { set: (name: string, value: unknown) => {
    if (name.startsWith('relay.key.')) throw new Error(String(value))
    return set(name, value)
  } })
  const said = await c.run()
  expect(said).toEqual({ isError: true, text: "Afar couldn't save your relay's access key on this computer. Set it up again." })
  expect(JSON.stringify([said, c.lines, c.steps, c.asked]).includes(c.ran.at(-1)!.stdin!)).toBe(false)
  expect(c.requests.every(r => r.url.endsWith('/v1/info'))).toBe(true)
})

test('with afar-core here, the phone app is written beside the Worker first and goes up with it', async () => {
  const c = await cloudflare([deployedAt], { env: { AFAR_CORE_BIN: CORE }, run: argv => argv[0] === CORE ? ok(WROTE) : undefined })
  expect((await c.run()).isMoved).toBe(true)
  expect(c.ran.map(r => r.argv.join(' '))).toEqual(['node --version', `${CORE} app write ${FOLDER}/app`,
    'npx --yes --ignore-scripts wrangler@4.164.0 deploy', ['npx', ...secretArgs(nameIn(c.files.get(FOLDER + '/wrangler.toml'))!)].join(' ')])
  expect(c.files.get(FOLDER + '/wrangler.toml')).toContain('[assets]\ndirectory = "app"\nbinding = "ASSETS"')
  expect(c.steps.slice(0, 3)).toEqual(['Looking for Node on this computer…', APP_STEP,
    "Deploying your relay to Cloudflare. The first time takes a minute to fetch Wrangler, Cloudflare's tool…"])
})

test('a build of afar-core without the app, or one that fails, deploys the relay without it, said calmly', async () => {
  for (const answer of [{ exitCode: 3, stdout: '', stderr: 'this build has no app inside' }, ok('nothing'), null]) {
    const c = await cloudflare([deployedAt], { env: { AFAR_CORE_BIN: CORE }, run: argv => argv[0] === CORE ? answer as object : undefined })
    expect((await c.run()).isMoved).toBe(true)
    expect(c.files.get(FOLDER + '/wrangler.toml')).not.toContain('[assets]')
    expect(c.files.get(FOLDER + '/wrangler.toml')).toContain('name = "ROOMS"')
    expect(c.steps).toContain(NO_APP_STEP)
    expect(c.ran.filter(r => r.argv.includes('deploy'))).toHaveLength(1)
  }
})

test('no is no: nothing runs and nothing is written', async () => {
  const c = await cloudflare([deployedAt], { answers: ['No'] })
  expect(await c.run()).toEqual({ text: 'Nothing changed.' })
  expect([c.ran, c.files.has(FOLDER + '/worker.js'), await c.$.store.get('relay.url')]).toEqual([[], false, undefined])
})

test('without Node, it says so in one line and offers the Deploy link and the Docker path, then takes an address', async () => {
  const c = await cloudflare([deployedAt], { run: argv => argv.includes('node') ? { exitCode: 127, stdout: '', stderr: '' } : undefined })
  expect(await c.run()).toEqual({ text: 'Nothing changed. /afar relay picks up from here.' })
  expect(c.lines[0]).toBe('Setting it up needs Node (nodejs.org), which this computer does not have.')
  expect(c.lines[1]).toContain(DEPLOY_LINK)
  expect(c.lines[1]).toContain('docker run -d --name afar-relay')
  expect(c.ran.map(r => r.argv)).toEqual([['node', '--version'], ['/bin/sh', '-lc', 'exec "$0" "$@"', 'node', '--version']])
  expect(c.asked[1]!.question).toBe("Type your relay's https address under Other.")
})

test('a Node older than Wrangler needs is named, and nothing deploys', async () => {
  const c = await cloudflare([deployedAt], { run: argv => argv.includes('node') ? ok('v18.19.0\n') : undefined })
  await c.run()
  expect(c.lines[0]).toBe('Setting it up needs Node 22 or newer; this computer has Node v18.19.0.')
  expect(c.ran.some(r => r.argv.includes('npx'))).toBe(false)
})

test("a desktop app's short PATH: Node found through the login shell runs Wrangler the same way", async () => {
  const c = await cloudflare([deployedAt], { env: { SHELL: '/bin/zsh' }, run: argv => argv[0] === 'node' ? null as unknown as object : undefined })
  expect((await c.run()).isMoved).toBe(true)
  expect(c.ran.map(r => r.argv.slice(0, 4).join(' '))).toEqual(['node --version', '/bin/zsh -lc exec "$0" "$@" node',
    '/bin/zsh -lc exec "$0" "$@" npx', '/bin/zsh -lc exec "$0" "$@" npx'])
  expect(c.ran[2]!.argv.slice(4)).toEqual(['--yes', '--ignore-scripts', 'wrangler@4.164.0', 'deploy'])
})

test('on Windows npx runs through cmd.exe by full path, with no key on its line and no lookup in the folder', async () => {
  const root = 'C:\\plugins\\afar'
  const data = 'C:\\Users\\someone\\.claude\\plugins\\data\\afar'
  const c = await cloudflare([deployedAt], {
    root, data, env: { TEMP: 'C:\\Users\\someone\\AppData\\Local\\Temp', SystemRoot: 'C:\\Windows' },
    files: { [root + '\\relay-bundle\\worker.js']: WORKER, [root + '\\relay-bundle\\wrangler.toml']: TEMPLATE },
  })
  expect((await c.run()).isMoved).toBe(true)
  expect(c.ran.map(r => r.argv)).toEqual([['C:\\Windows\\System32\\cmd.exe', '/d', '/c', 'node', '--version'],
    ['C:\\Windows\\System32\\cmd.exe', '/d', '/c', 'npx', '--yes', '--ignore-scripts', 'wrangler@4.164.0', 'deploy'],
    ['C:\\Windows\\System32\\cmd.exe', '/d', '/c', 'npx', ...secretArgs(nameIn(c.files.get(data + '\\own-relay\\wrangler.toml'))!)]])
  expect(c.ran[1]).toMatchObject({ cwd: data + '\\own-relay', env: { NoDefaultCurrentDirectoryInExePath: '1', CLAUDECODE: '' } })
  expect(c.files.get(data + '\\own-relay\\worker.js')).toBe(WORKER)
})

test('several Cloudflare accounts: the person picks one, and Wrangler is told which', async () => {
  const id = 'b'.repeat(32)
  const list = 'X [ERROR] More than one account available but unable to select one in non-interactive mode.\n' +
    '  `Work`: `' + 'a'.repeat(32) + '`\n  `Home`: `' + id + '`\n'
  const c = await cloudflare([() => failed(list), deployedAt], { answers: [SET_UP, 'Home'] })
  expect((await c.run()).isMoved).toBe(true)
  expect(c.asked[1]).toEqual({ question: 'Which Cloudflare account should hold your relay?', options: ['Work', 'Home'] })
  // The go-ahead and the account both reach a paired phone, which may answer them.
  expect(c.phones).toEqual(['answer', 'answer'])
  expect(c.ran.filter(r => r.env?.CLOUDFLARE_ACCOUNT_ID === id).map(r => r.argv[4])).toEqual(['deploy', 'secret'])
  expect(await c.$.store.get('relay.cloudflare')).toMatchObject({ accountId: id })
})

test('an account without a workers.dev name is sent to pick one, then deployed again', async () => {
  const page = `https://dash.cloudflare.com/${'c'.repeat(32)}/workers/onboarding`
  const none = failed(`X [ERROR] You can either deploy your worker to one or more routes, or register a workers.dev subdomain here:\n${page}`)
  const later = await cloudflare([() => none], { answers: [SET_UP, 'Not now'] })
  expect((await later.run()).text).toBe('Nothing changed. Pick the workers.dev name, then set up the relay again.')
  const c = await cloudflare([() => none, deployedAt], { answers: [SET_UP, 'Try again'] })
  expect((await c.run()).isMoved).toBe(true)
  expect(c.asked[1]!.question).toContain(page)
  expect(c.asked[1]!.options).toEqual(['Not now', 'Try again'])
})

test('a relay that does not answer yet moves nothing; setting it up again deploys the same Worker', async () => {
  const c = await cloudflare([deployedAt], { answers: [SET_UP, SET_UP] })
  c.serve(async url => url.hostname.endsWith('.workers.dev') && url.hostname !== new URL(shared).hostname ? reply({ error: 'x' }, 404) : undefined)
  const said = await c.run()
  expect(said).toMatchObject({ isError: true, text: expect.stringContaining('does not answer yet') })
  expect(c.slept).toHaveLength(60)
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(c.requests.some(r => r.url.endsWith('/send'))).toBe(false)
  const first = nameIn(c.files.get(FOLDER + '/wrangler.toml'))
  c.serve(c.serveInfo)
  expect((await c.run()).isMoved).toBe(true)
  expect(nameIn(c.files.get(FOLDER + '/wrangler.toml'))).toBe(first)
})

test('a sign-in that does not finish changes nothing', async () => {
  const c = await cloudflare([() => failed(NOT_LOGGED_IN)], { run: argv => argv.at(-1) === 'login' ? failed('timed out') : undefined })
  expect(await c.run()).toEqual({ text: 'The Cloudflare sign-in did not finish, so nothing changed.', isError: true })
  expect(await c.$.store.get('relay.url')).toBeUndefined()
})

test('a sign-in the person left for another way, finished later in the browser, deploys nothing and moves nothing', async () => {
  const stop = new AbortController()
  // The browser sign-in ends after the person chose the quick start in the pane (own-relay/first.ts).
  const c = await cloudflare([() => failed(NOT_LOGGED_IN), deployedAt], {
    run: argv => (argv.at(-1) === 'login' ? (stop.abort(), ok('Successfully logged in.')) : undefined),
  })
  const said = await ownCloudflare(c.$, { identity: c.identity, log: text => c.lines.push(text), signal: stop.signal })
  expect(said.isMoved).toBeUndefined()
  expect(c.ran.filter(run => run.argv.includes('deploy'))).toHaveLength(1)
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(c.requests.some(r => r.url.includes('workers.dev'))).toBe(false)
})
