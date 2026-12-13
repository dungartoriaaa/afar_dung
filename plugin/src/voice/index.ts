import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'

import { noteOnComputer } from '../mirror/notices'
import { totalBytes, fetchedBytes, type Reason } from './fetch'
import { isReady, voicePlace } from './place'
import { turnOff, turnOn, underWay, type Progress } from './setup'
import { sweepHeard, transcribe } from './transcribe'

// Voice typing (docs/dev/architecture.md): a phone records, this computer
// turns the recording into text with a model on it, and the text goes back for
// the person to read and send. Off, with nothing fetched, until they turn it
// on from a phone or with `/afar voice on`.

type Ask = Extract<Message, { type: 'voice.on' | 'voice.send' }>
type Offer = NonNullable<Extract<Message, { type: 'session.list' }>['voice']>

/** What the phones are told with the session list, as last looked at by this process. */
let offer: Offer | undefined
export const voiceNow = () => offer

let hasSwept = false

/** Looks again whether it is on (no offer where this computer has no build of the program); true when that changed. */
export async function refreshVoice($: EngineInterface): Promise<boolean> {
  const place = await voicePlace($)
  if (place && !hasSwept) {
    hasSwept = true
    void sweepHeard($, place).catch(() => {})
  }
  const isOn = place && await isReady($, place)
  const isNew = offer?.isOn !== isOn
  offer = place && (isOn ? { isOn } : { isOn: false, download: totalBytes(place) })
  return isNew
}

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000)

const FAILED: Record<Reason, string> = {
  unsupported: 'its program does not run on this computer.',
  'no-unpacker': 'it needs tar and bzip2 on this computer.',
  'no-space': 'it needs 2.3 GB free here, half of it only while it unpacks.',
  offline: 'the download was cut. /afar voice on goes on from there.',
  failed: 'the download did not finish. /afar voice on tries again.',
}

const endText = (end: Progress) => end.step === 'failed' ? `voice typing is not on: ${FAILED[end.reason]}`
  : 'voice typing is on. Tap the microphone in the phone app.'

/** `/afar voice on|off|status`: one line; a download goes on behind it and says when it is done. */
export async function voiceCommand($: EngineInterface, word: string): Promise<string> {
  const place = await voicePlace($)
  if (!place) return 'Voice typing needs Claude Code 2.1.328 or newer and 64-bit Windows, macOS or Linux.'
  if (word === 'off') {
    return await turnOff($, place) ? 'Voice typing is off and its files are gone from this computer.'
      : 'Some of its files are still in use. Type /afar voice off again in a moment.'
  }
  const isOn = await isReady($, place)
  const isBusy = !isOn && await underWay($)
  const total = megabytes(totalBytes(place))
  if (word === 'on' && !isOn) {
    if (!isBusy) void turnOn($, place).then(end => noteOnComputer($, endText(end))).catch(() => {})
    return `Getting voice typing ready: ${total} MB, once. A line here says when it is done.`
  }
  if (isOn) return 'Voice typing is on. /afar voice off removes it from this computer.'
  return isBusy ? `Getting voice typing ready: ${megabytes(await fetchedBytes($, place))} of ${total} MB.`
    : `Voice typing is off. /afar voice on fetches ${total} MB once, to turn speech into text on this computer.`
}

/**
 * A phone's recording (`voice.send`), or its person turning voice typing on
 * (`voice.on`), after the phone said what that fetches: answered to it alone,
 * the second also said on the computer.
 */
export async function voiceFromPhone($: EngineInterface, m: Ask, phone: string, send: (m: Message) => void): Promise<void> {
  const { requestId } = m
  const place = await voicePlace($)
  const isOn = place && await isReady($, place)
  if (m.type === 'voice.send') return send({ v: 1, type: 'voice.text', requestId, ...await transcribe($, isOn ? place : undefined, m.files) })
  const say = (now: Progress) => send({ v: 1, type: 'voice.step', requestId, ...now })
  if (!place) return say({ step: 'failed', reason: 'unsupported' })
  if (isOn) return say({ step: 'ready' })
  await noteOnComputer($, `getting voice typing ready (${megabytes(totalBytes(place))} MB, once), as asked on ${phone}`)
  const end = await turnOn($, place, say)
  await refreshVoice($)
  await noteOnComputer($, endText(end))
}
