import { expect, test } from 'claude-code/testing'
import { QUIET_MS, quietPushes } from '../src/push/quiet'
import type { PushNote } from '../src/push/sender'

function fakeClock() {
  let now = 0
  const timers: { at: number; run(): void; isCancelled: boolean }[] = []
  return {
    after(ms: number, run: () => void) {
      const timer = { at: now + ms, run, isCancelled: false }
      timers.push(timer)
      return { cancel() { timer.isCancelled = true } }
    },
    advance(ms: number) {
      now += ms
      for (const timer of timers.splice(0)) {
        if (timer.isCancelled) continue
        if (timer.at <= now) timer.run()
        else timers.push(timer)
      }
    },
  }
}

const note = (kind: PushNote['kind']): PushNote => ({ sessionId: 's', kind, title: 'Fix cart', text: kind })

test('needs you and done wait a minute; errors and usage push at once', () => {
  const clock = fakeClock()
  const sent: string[] = []
  const pushes = quietPushes(clock, n => sent.push(n.kind))
  pushes.turnStarted('computer')
  for (const kind of ['decision', 'done', 'error', 'usage'] as const) pushes.send(note(kind))
  expect(sent).toEqual(['error', 'usage'])
  clock.advance(QUIET_MS - 1)
  expect(sent).toEqual(['error', 'usage'])
  clock.advance(1)
  expect(sent).toEqual(['error', 'usage', 'decision', 'done'])
})

test('a key typed or a turn started at the computer during the wait keeps it quiet', () => {
  const clock = fakeClock()
  const sent: string[] = []
  const pushes = quietPushes(clock, n => sent.push(n.kind))
  pushes.send(note('done'))
  clock.advance(10_000)
  pushes.typed()
  clock.advance(QUIET_MS)
  pushes.send(note('done'))
  pushes.turnStarted('computer')
  clock.advance(QUIET_MS)
  expect(sent).toEqual([])
  // Acting before the push was due does not silence a later one.
  pushes.send(note('done'))
  clock.advance(QUIET_MS)
  expect(sent).toEqual(['done'])
})

test('a request answered during the wait is not pushed', () => {
  const clock = fakeClock()
  const sent: string[] = []
  const pushes = quietPushes(clock, n => sent.push(n.text))
  let isOpen = true
  pushes.send({ ...note('decision'), text: 'first' }, () => isOpen)
  pushes.send({ ...note('decision'), text: 'second' }, () => true)
  isOpen = false
  clock.advance(QUIET_MS)
  expect(sent).toEqual(['second'])
})

test('a turn the phone started pushes at once, and close drops what waits', () => {
  const clock = fakeClock()
  const sent: string[] = []
  const pushes = quietPushes(clock, n => sent.push(n.kind))
  pushes.turnStarted('phone')
  pushes.send(note('decision'))
  pushes.send(note('done'))
  expect(sent).toEqual(['decision', 'done'])
  pushes.turnStarted('computer')
  pushes.send(note('done'))
  pushes.close()
  clock.advance(QUIET_MS)
  expect(sent).toEqual(['decision', 'done'])
})
