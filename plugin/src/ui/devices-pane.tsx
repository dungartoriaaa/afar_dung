import type { ElementTable, RenderElement } from 'claude-code'

import type { DevicesNote, KeepView, PairedPhone, RevokeAsk } from '../../types'
import { KEEP_ASK } from '../launch/keep-reachable'
import { lookFor, type Look } from './look'
import { day, seen } from './time'

export type DevicesActions = {
  onPairAnother: () => void
  onRevoke: (phone: PairedPhone) => void
  onRevokeAll: () => void
  onConfirm: () => void
  onKeep: () => void
}

/** The row for keeping this computer reachable: on asks first, off acts at once. */
export type KeepActions = {
  onTurnOn: () => void
  onConfirm: () => void
  onCancel: () => void
  onTurnOff: () => void
}

/**
 * The Devices tab: each phone, connected now or when last seen, Revoke on
 * each and Revoke all. A revoke asks once, in words, before it happens.
 */
export function DevicesPane(props: {
  els: ElementTable
  phones: readonly PairedPhone[]
  ask: RevokeAsk
  note: DevicesNote
  now: number
  actions: DevicesActions
  keep?: KeepView
  keepActions?: KeepActions
  isRich?: boolean
}): RenderElement {
  const { els, phones, ask, note, now, actions } = props
  const { Box, Text, Button } = els
  const look = lookFor(props.isRich ?? false)

  if (ask.kind !== 'none') {
    const subject = ask.kind === 'one' ? ask.label : ask.count === 1 ? 'the paired phone' : `all ${ask.count} phones`
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong}>Revoke {subject}?</Text>
        <Text {...look.dim}>
          {ask.kind === 'one' ? 'It stops' : 'They stop'} reaching this computer at once. To use{' '}
          {ask.kind === 'one' ? 'it' : 'them'} again, pair again with /afar.
        </Text>
        <Box flexDirection="row" gap={2}>
          <Button key="confirm" hotkey="y" variant="primary" onPress={actions.onConfirm}>Revoke</Button>
          <Button key="keep" hotkey="k" plain role="dismiss" onPress={actions.onKeep}>Keep</Button>
        </Box>
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1}>
      {phones.length === 0 ? (
        <Text {...look.dim}>No phone is paired with this computer.</Text>
      ) : (
        <Box flexDirection="column" gap={1}>
          {phones.map(phone => (
            <Box key={phone.deviceId} flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
              <Box flexDirection="column" flexShrink={1}>
                <Text {...look.strong} wrap="truncate-end">{phone.label}</Text>
                {phone.isConnected ? (
                  <Text color="success">Connected now · {added(phone)}</Text>
                ) : (
                  <Text {...look.dimFigures}>
                    Not connected · {seen(phone.lastSeen, now)} · {added(phone)}
                  </Text>
                )}
              </Box>
              <Button key={'revoke-' + phone.deviceId} plain onPress={() => actions.onRevoke(phone)}>Revoke</Button>
            </Box>
          ))}
        </Box>
      )}
      {note.kind === 'revoked' && (
        <Text color={note.isRelayLate ? 'warning' : 'success'}>
          {note.text}
          {note.isRelayLate ? " The relay can't be reached; it will be told next time Claude Code starts." : ''}
        </Text>
      )}
      {props.keep && props.keepActions && <KeepRow els={els} keep={props.keep} actions={props.keepActions} look={look} />}
      <Box flexDirection="row" gap={2}>
        <Button key="pair-another" hotkey="p" variant="primary" onPress={actions.onPairAnother}>
          {phones.length ? 'Pair another device' : 'Pair a device'}
        </Button>
        {phones.length > 1 && (
          <Button key="revoke-all" plain onPress={actions.onRevokeAll}>Revoke all</Button>
        )}
      </Box>
    </Box>
  )
}

/** Whether the phone reaches this computer with no session open, with its own yes before it turns on. */
export function KeepRow(props: { els: ElementTable; keep: KeepView; actions: KeepActions; look: Look }): RenderElement {
  const { els, keep, actions, look } = props
  const { Box, Text, Button } = els
  if (keep.step === 'asking') {
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong}>Keep this computer reachable?</Text>
        <Text {...look.dim}>{KEEP_ASK}</Text>
        <Box flexDirection="row" gap={2}>
          <Button key="keep-confirm" variant="primary" onPress={actions.onConfirm}>Turn on</Button>
          <Button key="keep-cancel" plain role="dismiss" onPress={actions.onCancel}>Cancel</Button>
        </Box>
      </Box>
    )
  }
  const state = keep.step === 'working' ? 'Setting it up…'
    : !keep.isOn ? 'Off · your devices reach this computer only while a session is open'
    : keep.isRunning ? 'On · your devices reach this computer whenever it is on'
    : 'On · starting the background Claude Code'
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
        <Box flexDirection="column" flexShrink={1}>
          <Text {...look.strong}>Reachable with Claude Code closed</Text>
          <Text {...look.dim}>{state}</Text>
        </Box>
        {keep.step === 'idle' && (keep.isOn
          ? <Button key="keep-off" plain onPress={actions.onTurnOff}>Turn off</Button>
          : <Button key="keep-on" plain onPress={actions.onTurnOn}>Turn on</Button>)}
      </Box>
      {keep.note && <Text color={keep.isError ? 'warning' : 'success'}>{keep.note}</Text>}
    </Box>
  )
}

export const KEEP_OFFER = 'Keep it reachable when Claude Code is closed?'

/**
 * The same choice right after a phone is paired, as one question with its yes:
 * without it the phone loses this computer when the last session closes. The
 * yes has its own key and no focus, so an Enter left over from typing the code
 * never turns it on.
 */
export function KeepOffer(props: { els: ElementTable; keep: KeepView; actions: KeepActions; look: Look }): RenderElement {
  const { els, keep, actions, look } = props
  const { Box, Text, Button } = els
  if (keep.isOn || keep.step === 'working' || keep.note) return <KeepRow {...props} />
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{KEEP_OFFER}</Text>
      <Text {...look.dim}>{KEEP_ASK}</Text>
      <Button key="keep-offer" hotkey="y" variant="primary" onPress={actions.onConfirm}>Turn on</Button>
    </Box>
  )
}

/** When the phone was added, and how, for one paired by a link with no code typed here. */
function added(phone: PairedPhone): string {
  return (phone.isByLink ? 'paired by link ' : 'added ') + day(phone.addedAt)
}
