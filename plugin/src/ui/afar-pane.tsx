import type { ElementTable, RenderElement } from 'claude-code'

import type {
  AccountRow, AccountsView, DevicesNote, FirstView, HelperAsk, KeepView, OtherSession, PairedPhone, PaneTab, PairView, PrivacyView, RelayView,
  PairCopy, RevokeAsk,
} from '../../types'
import { AccountsPane, type AccountsActions } from './accounts-pane'
import { DevicesPane, type DevicesActions, type KeepActions } from './devices-pane'
import { FirstPane, type FirstActions } from './first-pane'
import { lookFor } from './look'
import { PairPane, qrPlace, type PairActions } from './pair-pane'
import type { Room } from './qr'
import { HelperRow, SetupRows, type RelayAnswer } from './setup-rows'

/** The /afar pane: a row of tabs, then the open tab's body. */
export function AfarPane(props: {
  els: ElementTable
  tab: PaneTab
  view: PairView
  phones: readonly PairedPhone[]
  ask: RevokeAsk
  note: DevicesNote
  now: number
  onTab: (tab: PaneTab) => void
  pair: PairActions
  devices: DevicesActions
  /** The row for keeping this computer reachable (`/afar keep-on`). */
  keep?: KeepView
  keepActions?: KeepActions
  isRich?: boolean
  /** Whether this build's terminal draws Input (see PairPane). */
  hasField?: boolean
  /** The surface drawing the pane, `e.surface`. */
  surface?: string
  /** The room a terminal gives the pane; absent on the surfaces that scroll a page. */
  room?: Room | undefined
  /** The Accounts tab: the profiles, other accounts' sessions, and its step. */
  accounts?: { rows: readonly AccountRow[]; others: readonly OtherSession[]; view: AccountsView; actions: AccountsActions }
  /** The relay row of the Setup block, and what its Change does (`/afar relay`). */
  relay?: RelayView
  onChangeRelay?: () => void
  /** The Relay row's Add a path: another relay this computer is reachable on (`/afar relay add`). */
  onAddPath?: () => void
  /** Answers a setup's question on the Relay row (own-relay/pane.ts). */
  onRelayAnswer?: RelayAnswer
  /** A helper AFAR_CORE_BIN names whose path is not accepted yet, shown above every tab (browser/helper-trust.ts). */
  helper?: { ask: HelperAsk; onAnswer: (answer: string) => void }
  /** The Pair tab's question before the first QR, while it is asked (own-relay/first.ts). */
  first?: { view: FirstView; actions: FirstActions }
  /** The Pair tab's Privacy row: Remote Control and the tmux warning (ui/privacy-rows.tsx). */
  privacy?: { view: PrivacyView; onTurnOff: () => void }
  /** What the Pair tab's Copy link did. */
  copied?: PairCopy
}): RenderElement {
  const { els, tab } = props
  const { Box, Button } = els
  const setup = props.relay && props.onChangeRelay
    ? { relay: props.relay, keep: props.keep,
      actions: { onChangeRelay: props.onChangeRelay, keep: props.keepActions, ...(props.onRelayAnswer && { onAnswer: props.onRelayAnswer }),
        ...(props.onAddPath && { onAddPath: props.onAddPath }) } }
    : undefined
  const isPairing = tab === 'pair' && !(props.first && props.first.view.step !== 'none')
  const place = isPairing && props.view.step === 'scan' ? qrPlace(props.view.url, props.room, Boolean(props.helper?.ask.path)) : undefined
  const pairing = isPairing && (
    <PairPane els={els} view={props.view} now={props.now} actions={props.pair} isRich={props.isRich}
      hasField={props.hasField} surface={props.surface} place={place} setup={setup} isFirst={!props.phones.length}
      privacy={props.privacy} copied={props.copied} />
  )
  return (
    <Box flexDirection="column" gap={1}>
      {place === 'first' && pairing}
      <Box flexDirection="row" gap={1}>
        <Button key="tab-pair" variant={tab === 'pair' ? 'primary' : 'secondary'} onPress={() => props.onTab('pair')}>
          Pair
        </Button>
        <Button key="tab-devices" variant={tab === 'devices' ? 'primary' : 'secondary'} onPress={() => props.onTab('devices')}>
          {`Devices · ${props.phones.length}`}
        </Button>
        {setup && (
          <Button key="tab-setup" variant={tab === 'setup' ? 'primary' : 'secondary'} onPress={() => props.onTab('setup')}>
            Setup
          </Button>
        )}
        {props.accounts && (
          <Button key="tab-accounts" variant={tab === 'accounts' ? 'primary' : 'secondary'} onPress={() => props.onTab('accounts')}>
            Accounts
          </Button>
        )}
      </Box>
      {props.helper?.ask.path && <HelperRow els={els} look={lookFor(props.isRich ?? false)} ask={props.helper.ask} onAnswer={props.helper.onAnswer} />}
      {tab === 'accounts' && props.accounts ? (
        <AccountsPane els={els} rows={props.accounts.rows} others={props.accounts.others} view={props.accounts.view} now={props.now}
          actions={props.accounts.actions} isRich={props.isRich} hasField={props.hasField} />
      ) : tab === 'setup' && setup ? (
        <SetupRows els={els} look={lookFor(props.isRich ?? false)} relay={setup.relay} keep={setup.keep} actions={setup.actions}
          surface={props.surface} room={props.room} />
      ) : tab === 'pair' && props.first && props.first.view.step !== 'none' ? (
        <FirstPane els={els} view={props.first.view} actions={props.first.actions} relay={props.relay} isRich={props.isRich}
          hasField={props.hasField} surface={props.surface} room={props.room} onRelayAnswer={props.onRelayAnswer} />
      ) : pairing ? place !== 'first' && pairing : (
        <DevicesPane els={els} phones={props.phones} ask={props.ask} note={props.note} now={props.now} actions={props.devices}
          keep={props.keep} keepActions={props.keepActions} isRich={props.isRich} />
      )}
    </Box>
  )
}
