import type { EngineInterface } from 'claude-code'

// A session started over SSH outside tmux or screen ends when the SSH window
// closes, which is the moment the person leaves to watch it from the phone
// (docs/server.md). The pane and /afar doctor say so; elsewhere Afar is quiet.

/** The words the pane and /afar doctor use, with the exact commands. */
export const SSH_WARNING = 'Closing this SSH window ends the session. Start Claude inside tmux to keep it running after you ' +
  'leave: run tmux new -s claude, then claude in it. After a dropped link, tmux attach -t claude brings it back.'

/** True when this session runs over SSH and not inside tmux or screen. */
export async function isSshWithoutTmux($: EngineInterface): Promise<boolean> {
  const [connection, tty, tmux, screen] = await Promise.all([
    $.env.get('SSH_CONNECTION').catch(() => undefined),
    $.env.get('SSH_TTY').catch(() => undefined),
    $.env.get('TMUX').catch(() => undefined),
    $.env.get('STY').catch(() => undefined),
  ])
  return Boolean(connection || tty) && !tmux && !screen
}
