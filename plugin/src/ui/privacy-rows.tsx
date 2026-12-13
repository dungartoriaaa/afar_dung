import type { ElementTable, RenderElement } from 'claude-code'

import type { PrivacyView } from '../../types'
import { canConnect, remoteControlLine, TURN_OFF_ACTION } from '../privacy/remote-control'
import { SSH_WARNING } from '../privacy/ssh'
import type { Look } from './look'

/**
 * The Pair tab's Privacy row: Remote Control's state in words and, where it
 * can still show sessions on the Claude account, one calm button to turn it
 * off (asked on this computer first); pairing never waits on it. Under it, the
 * tmux warning when this session runs over SSH outside tmux or screen.
 */
export function PrivacyRows(props: { els: ElementTable; look: Look; view: PrivacyView; onTurnOff: () => void }): RenderElement {
  const { els, look, view } = props
  const { Box, Text, Button } = els
  const line = remoteControlLine(view.remote)
  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column">
        <Text {...look.strong}>Privacy</Text>
        <Text {...(line.level === 'fix' ? {} : look.dim)}>{line.sentence}</Text>
        {view.isAsking && <Text {...look.dim}>Answer the question under the prompt.</Text>}
        {view.note && <Text {...(view.isError ? { color: 'warning' } : look.dim)}>{view.note}</Text>}
        {canConnect(view.remote) && !view.isAsking && (
          <Button key="remote-off" hotkey="o" plain onPress={props.onTurnOff}>{TURN_OFF_ACTION}</Button>
        )}
      </Box>
      {view.isSshWithoutTmux && <Text color="warning">{SSH_WARNING}</Text>}
    </Box>
  )
}
