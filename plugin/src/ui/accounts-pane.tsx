import type { ElementTable, RenderElement } from 'claude-code'

import type { AccountRow, AccountsView, OtherSession } from '../../types'
import { lookFor, type Look } from './look'
import { ago } from './time'

export type AccountsActions = {
  onAdd: () => void
  onName: (label: string) => void
  onSwitch: (row: AccountRow) => void
  onForget: (row: AccountRow) => void
  onConfirmForget: () => void
  /** The Claude Desktop switch or add the pane asked about: go ahead. */
  onDesktop: () => void
  onSessions: () => void
  onPick: (session: OtherSession) => void
  onBring: (mode: 'copy' | 'move') => void
  onConfirm: () => void
  onRestart: () => void
  /** One step back: to the list, or from a picked session to the sessions. */
  onBack: () => void
}

/**
 * The Accounts tab (ux.md Flow 7): each Claude Code profile with the email
 * and organization Claude Code recorded, Switch and Remove on each, Add
 * account; and the sessions other accounts hold, each copied or moved here
 * and then, if the person wants, restarted here.
 */
export function AccountsPane(props: {
  els: ElementTable
  rows: readonly AccountRow[]
  others: readonly OtherSession[]
  view: AccountsView
  now: number
  actions: AccountsActions
  isRich?: boolean
  /** Whether this build's terminal draws Input (see PairPane). */
  hasField?: boolean
}): RenderElement {
  const { els, view, actions } = props
  const { Box, Text, Button } = els
  const look = lookFor(props.isRich ?? false)
  const here = props.rows.find(r => r.isCurrent)?.label ?? 'this account'

  const isDesktop = props.rows.some(r => r.kind === 'desktop')
  if (view.step === 'naming') {
    return <Naming els={els} look={look} actions={actions} note={view.note} hasField={props.hasField} isDesktop={isDesktop} />
  }
  if (view.step === 'desktop') {
    const isSwitch = view.accountId !== undefined
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong}>{isSwitch ? `Switch Claude Desktop to ${view.label}?` : `Add ${view.label} to Claude Desktop?`}</Text>
        <Text {...look.dim}>
          {isSwitch
            ? 'Claude Desktop closes and opens again on that account, and this conversation reopens there. Sessions of this account wait until you switch back. Nothing is deleted.'
            : 'Claude Desktop closes and opens again signed out, for you to sign in to the new account. This account is kept, and you can switch back any time.'}
        </Text>
        <Box flexDirection="row" gap={2}>
          <Button key="desktop-go" variant="primary" onPress={actions.onDesktop}>{isSwitch ? 'Switch' : 'Add'}</Button>
          <Button key="desktop-cancel" plain role="dismiss" onPress={actions.onBack}>Cancel</Button>
        </Box>
      </Box>
    )
  }
  if (view.step === 'forget') {
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong}>Remove {view.label} from Afar?</Text>
        <Text {...look.dim}>
          Afar stops listing it. Its folder and sign-in stay in {view.folder}; delete that folder yourself if you no longer need it.
        </Text>
        <Box flexDirection="row" gap={2}>
          <Button key="forget-confirm" variant="primary" onPress={actions.onConfirmForget}>Remove</Button>
          <Button key="forget-keep" plain role="dismiss" onPress={actions.onBack}>Keep</Button>
        </Box>
      </Box>
    )
  }
  if (view.step === 'sessions') return <Sessions {...props} look={look} view={view} />
  if (view.step === 'picked') {
    const { session } = view
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong} wrap="truncate-end">{session.title || 'Untitled session'}</Text>
        <Text {...look.dim}>{[session.account, session.folder].filter(Boolean).join(' · ')}</Text>
        <Text {...look.dim}>
          Copy keeps it in {session.account} too. Move removes it there once the copy is checked, and keeps a backup.
        </Text>
        <Box flexDirection="row" gap={2}>
          <Button key="bring-copy" variant="primary" onPress={() => actions.onBring('copy')}>Copy</Button>
          <Button key="bring-move" onPress={() => actions.onBring('move')}>Move</Button>
          <Button key="picked-back" plain role="dismiss" onPress={actions.onBack}>Back</Button>
        </Box>
      </Box>
    )
  }
  if (view.step === 'confirm') {
    const verb = view.mode === 'copy' ? 'Copy' : 'Move'
    return (
      <Box flexDirection="column" gap={1}>
        <Text {...look.strong}>
          This conversation belongs to {view.session.organization ?? view.session.account}. {verb} it to {here}?
        </Text>
        <Box flexDirection="row" gap={2}>
          <Button key="confirm-bring" variant="primary" onPress={actions.onConfirm}>{verb}</Button>
          <Button key="confirm-cancel" plain role="dismiss" onPress={actions.onBack}>Cancel</Button>
        </Box>
      </Box>
    )
  }
  if (view.step === 'working') return <Text {...look.dim}>{view.text}</Text>
  if (view.step === 'restart') {
    return (
      <Box flexDirection="column" gap={1}>
        <Text color={view.isError ? 'warning' : 'success'}>{view.note}</Text>
        {view.isOpened ? (
          <Button key="restart-done" plain onPress={actions.onBack}>Back to sessions</Button>
        ) : (
          <Box flexDirection="column" gap={1}>
            <Text {...look.strong}>Restart it here?</Text>
            <Text {...look.dim}>
              A new terminal opens{view.session.folder ? ` in ${view.session.folder}` : ''} and resumes the conversation on {here}.
            </Text>
            <Box flexDirection="row" gap={2}>
              <Button key="restart-now" variant="primary" onPress={actions.onRestart}>Restart here</Button>
              <Button key="restart-later" plain role="dismiss" onPress={actions.onBack}>Later</Button>
            </Box>
          </Box>
        )}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1}>
      {props.rows.map(row => (
        <Box key={row.id} flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
          <Box flexDirection="column" flexShrink={1}>
            <Text {...look.strong} wrap="truncate-end">{row.isCurrent ? `${row.label} · this session` : row.label}</Text>
            <Text {...look.dim} wrap="truncate-end">
              {row.email ? [row.email, row.organization].filter(Boolean).join(' · ')
                : row.kind === 'desktop' ? 'Its email shows after you switch to it' : 'No Claude account recorded yet'}
            </Text>
          </Box>
          <Box flexDirection="row" gap={2}>
            {!row.isCurrent && <Button key={'switch-' + row.id} plain onPress={() => actions.onSwitch(row)}>Switch</Button>}
            {!row.isCurrent && !row.isDefault && (
              <Button key={'forget-' + row.id} plain onPress={() => actions.onForget(row)}>Remove</Button>
            )}
          </Box>
        </Box>
      ))}
      {view.note && <Text color={view.isError ? 'warning' : 'success'}>{view.note}</Text>}
      <Box flexDirection="row" gap={2}>
        <Button key="add-account" hotkey="a" variant="primary" onPress={actions.onAdd}>Add account</Button>
        {props.rows.length > 1 && !isDesktop && (
          <Button key="other-sessions" hotkey="s" plain onPress={actions.onSessions}>Sessions from other accounts</Button>
        )}
      </Box>
    </Box>
  )
}

/**
 * The label for a new account. A build whose terminal draws no `Input` is
 * told to type it as a command, which adds it the same way.
 */
function Naming(props: {
  els: ElementTable; look: Look; actions: AccountsActions; note?: string | undefined; hasField?: boolean | undefined; isDesktop?: boolean
}): RenderElement {
  const { els, look, actions } = props
  const { Box, Text, Button } = els
  const hasField = 'Input' in els && props.hasField !== false
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>Add an account</Text>
      <Text {...look.dim}>
        {props.isDesktop
          ? 'Claude Desktop closes and opens again signed out, for you to sign in to the new account. The account you are on now is kept.'
          : 'Afar makes a profile folder with your settings and opens Claude Code there. Sign in with /login in that terminal.'}
      </Text>
      {hasField ? (
        <els.Input key="label" label="Label" placeholder="Personal" submitLabel="Add" autoFocus onSubmit={actions.onName} />
      ) : (
        <Text {...look.dim}>Type /afar account add followed by a label, like /afar account add Personal.</Text>
      )}
      {props.note && <Text color="warning">{props.note}</Text>}
      <Button key="naming-cancel" plain role="dismiss" onPress={actions.onBack}>Cancel</Button>
    </Box>
  )
}

function Sessions(props: {
  els: ElementTable
  others: readonly OtherSession[]
  view: Extract<AccountsView, { step: 'sessions' }>
  now: number
  actions: AccountsActions
  look: Look
}): RenderElement {
  const { els, others, view, now, actions, look } = props
  const { Box, Text, Button } = els
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>Sessions from other accounts</Text>
      {view.isLoading ? (
        <Text {...look.dim}>Looking through your other accounts…</Text>
      ) : others.length === 0 ? (
        <Text {...look.dim}>Your other accounts hold no sessions yet.</Text>
      ) : (
        <Box flexDirection="column" gap={1}>
          {others.map(session => (
            <Box key={session.accountId + '-' + session.sessionId} flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
              <Box flexDirection="column" flexShrink={1}>
                <Text {...look.strong} wrap="truncate-end">{session.title || 'Untitled session'}</Text>
                <Text {...look.dimFigures} wrap="truncate-end">
                  {[session.account, session.folder, ago(session.usedAt, now)].filter(Boolean).join(' · ')}
                </Text>
              </Box>
              <Button key={'pick-' + session.accountId + '-' + session.sessionId} plain onPress={() => actions.onPick(session)}>
                Bring here
              </Button>
            </Box>
          ))}
        </Box>
      )}
      {view.note && <Text color={view.isError ? 'warning' : 'success'}>{view.note}</Text>}
      <Button key="sessions-back" plain role="dismiss" onPress={actions.onBack}>Back</Button>
    </Box>
  )
}
