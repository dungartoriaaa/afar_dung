// The fidelity checker (run by sync-fidelity.mjs): each transcript given is
// read as Claude Code shows it (fidelity/expected.ts), played live through the
// mod's mirror and writer into the phone's thread reducer (fidelity/replay.ts,
// fidelity/phone.ts), and read again as a history page (views/history.ts), the
// thread a phone shows after a reload or a resync. Both phone threads are
// compared with Claude Code's, row by row, in order (fidelity/compare.ts).
//
// Prints a table of differences by kind of row, and the delay from each row's
// time on the computer to the phone's (the writer's pacing; no network).
import './fidelity/env'
import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { cutApi } from '../src/compat/session'
import { FAST_TEXT_PACE_MS, TEXT_PACE_MS } from '../src/mirror/transport'
import { historyRows, HISTORY_MOST } from '../src/views/history'
import { transcriptMessages } from '../src/views/transcript'
import type { Message } from '../src/vendor/deps.js'
import { compare, type Difference } from './fidelity/compare'
import { entriesOf, timeOf } from './fidelity/entries'
import { expectedItems } from './fidelity/expected'
import type { Item } from './fidelity/items'
import { phoneFor, phoneItems } from './fidelity/phone'
import { mirrorFor, replay } from './fidelity/replay'
import { lostBatch, sameSecond, writerDelays } from './fidelity/scenarios'

/** The newest entries of each transcript played live: a phone that opened mid-session sees as much. */
const WINDOW = 1500

type Report = { file: string; expected: Item[]; live: Difference[]; history: Difference[]; delays: number[]; disordered: number }

/** The most of a transcript's end read: a session's newest rows, as a live read takes them. */
const TAIL_BYTES = 48 * 1024 * 1024

/** The file's end from its first whole line, at most TAIL_BYTES. */
function tail(file: string): string {
  const size = statSync(file).size
  const length = Math.min(size, TAIL_BYTES)
  const buffer = Buffer.alloc(length)
  const handle = openSync(file, 'r')
  try { readSync(handle, buffer, 0, length, size - length) } finally { closeSync(handle) }
  const text = buffer.toString('utf8')
  return length < size ? text.slice(text.indexOf('\n') + 1) : text
}

async function check(file: string): Promise<Report> {
  const text = tail(file)
  const entries = entriesOf(text, WINDOW)
  const sessionId = basename(file, '.jsonl')
  const expected = expectedItems(entries)
  const start = timeOf(entries[0] ?? {}) || 0
  const phone = phoneFor(sessionId, start)
  const mirror = mirrorFor(sessionId, start, ({ message, at }) => phone.apply(message, at), FAST_TEXT_PACE_MS)
  await replay(mirror, entries)
  const shown = phoneItems(phone.rows())
  const live = compare(expected, shown)
  // The delay of each row the phone shows, from its time on the computer; and rows drawn out of time order.
  const delays: number[] = []
  const byKey = new Map(expected.map(item => [item.cat + '\u0000' + item.key, item.at ?? 0]))
  for (const item of shown) {
    const at = byKey.get(item.cat + '\u0000' + item.key)
    if (at && item.at) delays.push(item.at - at)
  }
  let disordered = 0
  for (let i = 1; i < shown.length; i++) if ((shown[i]!.at ?? 0) < (shown[i - 1]!.at ?? 0)) disordered++
  // A history page of the most a phone asks for, as the computer sends it, into a fresh phone thread.
  const read = transcriptMessages(text)
  const page = historyRows(sessionId, read.rows.slice(-HISTORY_MOST), cutApi(read.messages, HISTORY_MOST), HISTORY_MOST)
  const reloaded = phoneFor(sessionId, start)
  const end = timeOf(entries.at(-1) ?? {}) || start
  reloaded.apply({ v: 1, type: 'history.start', sessionId } as Message, end)
  for (const message of page.rows) reloaded.apply(message, end)
  reloaded.apply({ v: 1, type: 'session.update', session: { sessionId, title: 'replay', status: 'idle' } } as Message, end)
  const history = compare(expected, phoneItems(reloaded.rows()), true)
  return { file, expected, live, history, delays, disordered }
}

function table(reports: Report[], side: 'live' | 'history') {
  const counts = new Map<string, Record<string, number>>()
  for (const report of reports) {
    for (const d of report[side]) {
      const row = counts.get(d.label) ?? {}
      row[d.kind] = (row[d.kind] ?? 0) + 1
      counts.set(d.label, row)
    }
  }
  return counts
}

const files = process.argv.slice(2).filter(a => !a.startsWith('--'))
const isVerbose = process.argv.includes('--verbose')
if (!files.length) throw new Error('usage: node scripts/sync-fidelity.mjs <transcript.jsonl>... [--verbose] [--json]')
const reports: Report[] = []
for (const file of files) {
  try { reports.push(await check(file)) } catch (error) { console.error('failed', basename(file), (error as Error).stack) }
}
const totals = new Map<string, number>()
for (const report of reports) for (const item of report.expected) totals.set(item.label ?? item.cat, (totals.get(item.label ?? item.cat) ?? 0) + 1)
const delays = reports.flatMap(r => r.delays).sort((a, b) => a - b)
const pick = (q: number) => delays[Math.min(delays.length - 1, Math.floor(q * delays.length))] ?? 0
const result = {
  transcripts: reports.length,
  rows: Object.fromEntries(totals),
  live: Object.fromEntries(table(reports, 'live')),
  history: Object.fromEntries(table(reports, 'history')),
  delayMs: { p50: pick(0.5), p95: pick(0.95), max: delays.at(-1) ?? 0 },
  outOfTimeOrder: reports.reduce((n, r) => n + r.disordered, 0),
  perFile: reports.map(r => ({ file: basename(r.file), live: r.live.length, history: r.history.length })),
}
if (isVerbose) {
  for (const report of reports) {
    for (const d of [...report.live.map(x => ['live', x] as const), ...report.history.map(x => ['history', x] as const)]) {
      console.log(basename(report.file).slice(0, 8), d[0], d[1].kind, d[1].label,
        JSON.stringify(d[1].expected?.key ?? '').slice(0, 80), '|', JSON.stringify(d[1].phone?.key ?? '').slice(0, 80))
    }
  }
}
console.log(JSON.stringify(result, null, 1))

// The cases transcripts rarely hold (fidelity/scenarios.ts).
console.log(JSON.stringify({ sameSecond: await sameSecond(), lostBatch: await lostBatch() }))
// The writer's delay at the HTTP pace and at the fast links' pace (mirror/transport.ts).
for (const pace of [TEXT_PACE_MS, FAST_TEXT_PACE_MS]) console.log(JSON.stringify(await writerDelays(pace)))
