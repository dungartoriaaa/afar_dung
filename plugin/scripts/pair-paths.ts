// Every way the Pair tab pairs a phone, end to end (run by pair-paths.mjs): a
// relay on 127.0.0.1 (afar-core relay serve), the mod's real mirror session
// and Pair tab code (pair-delay-process.ts) on the fake engine
// (fake-engine.ts), and phones that say hello, read their code and their
// welcome as the app does, then use the token it holds. Cases, in order: a
// pairing; wrong codes, then the right one; three wrong codes; unpair and
// re-pair the same phone; several phones in a row; two panes in two sessions
// at once; the relay restarted while a code waits for its hello (the same QR
// pairs once the pane opened its ticket again), and while the code field is up
// (the pane fails, keeps no phone, and a new code pairs); the phone away
// between its hello and the welcome.
// `expired` runs alone (it waits out a ticket's 3 minutes): nobody scans, and
// a hello after the end is refused with nobody let in.
// Prints one JSON line of checks and exits 1 when any failed.
import { pathToFileURL } from 'node:url'
import type { ChildProcess } from 'node:child_process'
import { derivePairing, exportPublicKey, generateKeyPair, openWelcome, sealWithTicket } from '../src/vendor/deps.js'
import type { PairView } from '../types'
import { TICKET_CHECK_MS } from '../src/pairing/controller'
import { ELSEWHERE, fakeEngine, makeRoom, sleep, startRelay } from './fake-engine'

const [helperBin, which = 'all'] = process.argv.slice(2)
const processes = (process.env.AFAR_PAIR_PROCESSES ?? '').split(';').filter(Boolean)
if (!helperBin || processes.length < 2 || !['all', 'expired'].includes(which)) {
  throw new Error('usage: node scripts/pair-paths.mjs <afar-core> [all|expired]')
}
type Computer = ReturnType<typeof import('./pair-delay-process').computerProcess>
const load = async (path: string) => (await import(pathToFileURL(path).href)).computerProcess as typeof import('./pair-delay-process').computerProcess

let relay = await startRelay(helperBin)
const port = Number(new URL(relay.local).port)
const children: ChildProcess[] = [relay.child]
const hubEngine = fakeEngine({ local: relay.local })
const paneEngine = fakeEngine({ local: relay.local })
// Two processes, one store: as every Claude Code process of the computer shares the plugin's.
paneEngine.$.store = hubEngine.$.store
const room = await makeRoom(hubEngine.$, relay.local, relay.data, ELSEWHERE)
const hub: Computer = (await load(processes[0]!))(hubEngine.$, ELSEWHERE, 'session-hub', 'working')
const pane: Computer = (await load(processes[1]!))(paneEngine.$, ELSEWHERE, 'session-pane', 'working')
await hub.start()
await pane.start()
await sleep(2000)

const checks: Record<string, boolean | number | string> = {}
const check = (name: string, ok: boolean) => { checks[name] = ok; console.error(`${ok ? 'ok  ' : 'FAIL'} ${name}`) }

/** One pairing on a pane: each step as it shows, and the phone let in. */
function pairOn(computer: Computer) {
  const views: PairView[] = []
  const waiters: [(v: PairView) => boolean, (v: PairView) => void][] = []
  let paired: { deviceId: string; label: string } | undefined
  const pairing = computer.pair(view => {
    views.push(view)
    for (const w of [...waiters]) if (w[0](view)) { waiters.splice(waiters.indexOf(w), 1); w[1](view) }
  }, phone => { paired = phone })
  /** The first step (since `from`) that `is` takes, or undefined after `ms`. */
  const next = (is: (v: PairView) => boolean, ms = 20_000, from = 0) => {
    const seen = views.slice(from).find(is)
    if (seen) return Promise.resolve(seen)
    return Promise.race([new Promise<PairView>(resolve => waiters.push([is, resolve])), sleep(ms).then(() => undefined)])
  }
  return { pairing, views, next, paired: () => paired }
}
const step = (name: PairView['step']) => (v: PairView) => v.step === name

/** The phone: keys of its own (kept across pairings when given), its hello, the code it shows, its welcome. */
async function phone(url: string, keys?: Awaited<ReturnType<typeof generateKeyPair>>) {
  const fragment = new URLSearchParams(url.split('#')[1])
  const ticket = { ticketId: fragment.get('ticketId')!, secret: fragment.get('secret')! }
  const own = keys ?? await generateKeyPair()
  const devicePublicKey = await exportPublicKey(own.publicKey)
  const pairing = await derivePairing({ role: 'device', ownPrivateKey: own.privateKey, ownPublicKey: devicePublicKey,
    peerPublicKey: fragment.get('mk')!, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  return {
    keys: own,
    code: pairing.confirmCode,
    async hello(label = 'iPhone') {
      const sealed = await sealWithTicket(ticket, { v: 1, kind: 'hello', devicePublicKey, label })
      const answer = await fetch(relay.local + '/v1/tickets/' + ticket.ticketId + '/hello', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sealed }) })
      return answer.status
    },
    /** The welcome, opened with this phone's pair key; undefined when none came within `wait` seconds. */
    async welcome(wait = 10) {
      const answer = await fetch(relay.local + '/v1/tickets/' + ticket.ticketId + '/reply?wait=' + wait)
      if (!answer.ok) return undefined
      const { sealed } = await answer.json() as { sealed?: string | null }
      return sealed ? openWelcome(pairing.key, ticket.ticketId, sealed) : undefined
    },
  }
}

/** Whether the relay takes the phone's token for the room now. */
async function isLetIn(deviceId: string, token: string) {
  const answer = await fetch(`${relay.local}/v1/rooms/${room.room}/poll?after=0&wait=0`,
    { headers: { authorization: 'Bearer ' + token, 'x-afar-id': deviceId } })
  return answer.ok
}

/** A whole pairing on `computer` with the right code: the welcome, opened, and whether its token works. */
async function pairPhone(computer: Computer, label: string, keys?: Awaited<ReturnType<typeof generateKeyPair>>) {
  const run = pairOn(computer)
  const scan = await run.next(step('scan'))
  if (scan?.step !== 'scan') return { run, ok: false }
  const p = await phone(scan.url, keys)
  const said = await p.hello(label)
  const code = await run.next(step('code'))
  if (code?.step !== 'code') return { run, p, ok: false, said }
  await run.pairing.submit(p.code)
  const welcome = await p.welcome()
  const done = await run.next(step('done'))
  const ok = said === 201 && done?.step === 'done' && welcome?.deviceId === run.paired()?.deviceId && welcome !== undefined &&
    await isLetIn(welcome.deviceId, welcome.deviceToken)
  return { run, p, ok, welcome, said }
}

async function stopRelay() {
  relay.child.kill()
  await new Promise(resolve => relay.child.once('exit', resolve))
}
async function restartRelay() {
  relay = await startRelay(helperBin, { port, data: relay.data })
  children.push(relay.child)
}

try {
  if (which === 'expired') {
    const run = pairOn(pane)
    const scan = await run.next(step('scan'))
    const failed = await run.next(step('failed'), 200_000)
    check('expired: an unscanned code ends as expired', failed?.step === 'failed' && failed.reason === 'expired')
    if (scan?.step === 'scan') {
      const late = await phone(scan.url)
      const said = await late.hello()
      check('expired: a hello after the end is refused by the relay', said >= 400)
    }
    check('expired: nobody let in', (await pane.devices()).length === 0)
  } else {
    // The QR and its code.
    const one = await pairPhone(pane, 'phone-1')
    check('pair: code, welcome and token', one.ok)

    // Wrong codes count down, the right one still pairs.
    {
      const run = pairOn(pane)
      const scan = await run.next(step('scan'))
      const p = await phone((scan as Extract<PairView, { step: 'scan' }>).url)
      await p.hello('phone-wrong')
      await run.next(step('code'))
      const wrong = p.code === '000000' ? '111111' : '000000'
      await run.pairing.submit(wrong)
      const first = run.views.at(-1)
      await run.pairing.submit(wrong)
      const second = run.views.at(-1)
      check('wrong: tries left 2 then 1, said wrong', first?.step === 'code' && first.triesLeft === 2 && first.isWrong &&
        second?.step === 'code' && second.triesLeft === 1)
      await run.pairing.submit(p.code)
      const welcome = await p.welcome()
      check('wrong: the right code after two wrong pairs', (await run.next(step('done')))?.step === 'done' &&
        welcome !== undefined && await isLetIn(welcome.deviceId, welcome.deviceToken))
    }

    // Three wrong codes end it, with nobody let in and no welcome.
    {
      const before = (await pane.devices()).length
      const run = pairOn(pane)
      const scan = await run.next(step('scan'))
      const p = await phone((scan as Extract<PairView, { step: 'scan' }>).url)
      await p.hello('phone-locked')
      await run.next(step('code'))
      const wrong = p.code === '000000' ? '111111' : '000000'
      for (let i = 0; i < 3; i++) await run.pairing.submit(wrong)
      const failed = run.views.at(-1)
      check('lockout: three wrong codes end the pairing', failed?.step === 'failed' && failed.reason === 'cancelled')
      check('lockout: no welcome, nobody let in', (await p.welcome(1)) === undefined && (await pane.devices()).length === before)
    }

    // Unpair, then the same phone pairs again: its old token is refused, the new one works.
    {
      const first = await pairPhone(pane, 'phone-again')
      await pane.unpair(first.welcome!.deviceId)
      const isOldOut = !(await isLetIn(first.welcome!.deviceId, first.welcome!.deviceToken))
      const again = await pairPhone(pane, 'phone-again', first.p!.keys)
      check('re-pair: the old token is refused after unpair', isOldOut)
      check('re-pair: the same phone pairs again under a new id', again.ok && again.welcome!.deviceId !== first.welcome!.deviceId)
      check('re-pair: one record of it', (await pane.devices()).filter(d => d.label === 'phone-again').length === 1)
    }

    // Several phones in a row, from the hub's session this time.
    {
      const results: boolean[] = []
      for (let i = 0; i < 6; i++) results.push((await pairPhone(hub, `phone-row-${i}`)).ok)
      check('many: six phones in a row each paired', results.every(Boolean))
      checks['many: paired'] = results.filter(Boolean).length
    }

    // Two panes in two sessions at once, codes typed crosswise in time.
    {
      const a = pairOn(hub)
      const b = pairOn(pane)
      const [sa, sb] = await Promise.all([a.next(step('scan')), b.next(step('scan'))])
      const pa = await phone((sa as Extract<PairView, { step: 'scan' }>).url)
      const pb = await phone((sb as Extract<PairView, { step: 'scan' }>).url)
      await Promise.all([pa.hello('phone-pane-a'), pb.hello('phone-pane-b')])
      const [ca, cb] = await Promise.all([a.next(step('code')), b.next(step('code'))])
      check('two panes: each pane shows its own phone', ca?.step === 'code' && ca.phone === 'phone-pane-a' && cb?.step === 'code' && cb.phone === 'phone-pane-b')
      // The code of one phone typed in the other pane is wrong there.
      await b.pairing.submit(pa.code)
      check('two panes: another pane\'s code is wrong here', b.views.at(-1)?.step === 'code' && (b.views.at(-1) as { isWrong: boolean }).isWrong)
      await Promise.all([a.pairing.submit(pa.code), b.pairing.submit(pb.code)])
      const [wa, wb] = await Promise.all([pa.welcome(), pb.welcome()])
      check('two panes: both paired', wa !== undefined && wb !== undefined && wa.deviceId !== wb.deviceId &&
        await isLetIn(wa.deviceId, wa.deviceToken) && await isLetIn(wb.deviceId, wb.deviceToken))
    }

    // The relay restarts while the QR waits for its hello. afar-core keeps tickets in memory only: a scan at once is
    // refused, and the pane opens the same ticket again within TICKET_CHECK_MS, so the same QR scanned again pairs.
    {
      const run = pairOn(pane)
      const scan = await run.next(step('scan'))
      await sleep(1500)
      await stopRelay()
      await sleep(2500)
      await restartRelay()
      const backAt = Date.now()
      const p = await phone((scan as Extract<PairView, { step: 'scan' }>).url)
      checks['restart before hello: a scan at once'] = await p.hello('phone-restart')
      let said = 0
      while (said !== 201 && Date.now() - backAt < TICKET_CHECK_MS + 5_000) {
        await sleep(1000)
        said = await p.hello('phone-restart')
      }
      checks['restart before hello: QR taken again after ms'] = Date.now() - backAt
      const code = await run.next(step('code'), 20_000)
      checks['restart before hello: steps'] = run.views.map(v => v.step + ('reason' in v ? ':' + v.reason : '')).join(' ')
      if (code?.step === 'code') await run.pairing.submit(p.code)
      const welcome = await p.welcome()
      check('restart before hello: the same QR pairs once the pane opened its ticket again', said === 201 && code?.step === 'code' &&
        welcome !== undefined && await isLetIn(welcome.deviceId, welcome.deviceToken))
    }

    // The relay restarts while the code field is up: the ticket and its hello are gone with it, so the pane says it
    // failed, keeps no phone, and a new code pairs.
    {
      const before = (await pane.devices()).length
      const run = pairOn(pane)
      const scan = await run.next(step('scan'))
      const p = await phone((scan as Extract<PairView, { step: 'scan' }>).url)
      await p.hello('phone-restart-code')
      await run.next(step('code'))
      await stopRelay()
      await sleep(2500)
      await restartRelay()
      await run.pairing.submit(p.code)
      const failed = await run.next(step('failed'))
      checks['restart at code: steps'] = run.views.map(v => v.step + ('reason' in v ? ':' + v.reason : '')).join(' ')
      check('restart at code: the pane fails plainly and keeps no phone', failed?.step === 'failed' && (await pane.devices()).length === before)
      check('restart at code: a new code pairs', (await pairPhone(pane, 'phone-restart-new')).ok)
    }

    // The phone goes to the background after its hello and reads its welcome 20 s after the code was typed.
    {
      const run = pairOn(pane)
      const scan = await run.next(step('scan'))
      const p = await phone((scan as Extract<PairView, { step: 'scan' }>).url)
      await p.hello('phone-away')
      await run.next(step('code'))
      await run.pairing.submit(p.code)
      await run.next(step('done'))
      await sleep(20_000)
      const welcome = await p.welcome(0)
      check('away: the welcome waits for the phone that comes back', welcome !== undefined && await isLetIn(welcome.deviceId, welcome.deviceToken))
    }
  }
} finally {
  await hub.close().catch(() => {})
  await pane.close().catch(() => {})
  for (const child of children) child.kill()
}
const ok = Object.entries(checks).every(([, v]) => v !== false)
console.log(JSON.stringify({ which, ok, checks }))
process.exit(ok ? 0 : 1)
