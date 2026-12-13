import type { EngineInterface } from 'claude-code'

import { deviceKeyCache } from '../bridge/device-keys'
import type { Identity } from '../contracts/identity'
import { hostFolder } from '../launch/login-item'
import { claudeHome } from '../launch/projects'
import { phonesList } from '../mirror/commands'
import { noteOnComputer } from '../mirror/notices'
import { permissionTransport } from '../mirror/transport'

// Every pairing by link is told (docs/server.md). Anything running as this
// user can ask the background host for a link, Claude's own Bash after a
// prompt injection among them, so a device paired that way never goes unseen:
// a line in a file on this computer, a note in the session that made the link,
// and the device list sent to every paired device, whose app says "A new
// device was paired by link".

/** The file in the host's folder (login-item.ts hostFolder) that keeps one line per pairing by link. */
export const LINK_NOTES = 'paired-by-link.log'
/** The newest lines kept. */
const MOST_NOTES = 200

/** One line of LINK_NOTES: when, and the name the device paired under, with no control character in it. */
export function linkNoteLine(label: string, at: number): string {
  return `${new Date(at).toISOString()} A new device was paired by link: ${label.replace(/\p{Cc}/gu, '')}`
}

/** Adds a line to LINK_NOTES in `folder`, keeping the newest MOST_NOTES. */
export async function noteLinkPairing($: EngineInterface, folder: string, separator: string, label: string, at: number): Promise<void> {
  const file = folder + separator + LINK_NOTES
  const before = await $.fs.read(file).catch(() => '')
  const lines = [...before.split('\n').filter(Boolean), linkNoteLine(label, at)].slice(-MOST_NOTES)
  await $.fs.write(file, lines.join('\n') + '\n')
}

/** Tells this computer and every paired device that `label` was just paired by link. Each part is a courtesy that may fail alone. */
export async function tellLinkPairing($: EngineInterface, identity: Identity, relayUrl: string, label: string): Promise<void> {
  const where = await claudeHome($).catch(() => undefined)
  if (where && await $.fs.exists(hostFolder(where)).catch(() => false)) {
    await noteLinkPairing($, hostFolder(where), where.separator, label, Date.now()).catch(() => {})
  }
  await noteOnComputer($, linkNoteLine(label, Date.now()).replace(/^\S+ /, ''))
  try {
    // By the relay's mailbox, so a device closed now hears it when it opens.
    await permissionTransport($, relayUrl, identity, deviceKeyCache()).send(phonesList(await identity.devices()))
  } catch { /* The device list still says so whenever a device opens it. */ }
}
