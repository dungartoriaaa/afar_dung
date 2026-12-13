import type { PairedPhone } from '../../types'

// A phone pings every 30 s while Afar is open on its screen (web/src/remote/live.ts);
// after two missed pings it counts as closed. Push draws the same line: an open phone gets none.
export const OPEN_WITHIN_MS = 60_000

/** How often each session looks again, so its status line and pane follow phones opening and closing. */
export const PRESENCE_CHECK_MS = 15_000

/** True while the phone has Afar open and reaching this computer. */
export function isConnected(lastSeen: number | undefined, now: number): boolean {
  return lastSeen !== undefined && now - lastSeen < OPEN_WITHIN_MS
}

/** The paired phones as the pane and status line show them, from the identity store's records. */
export function pairedPhones(
  devices: readonly { deviceId: string; label: string; addedAt: number; lastPing?: number; byLink?: true }[],
  now: number,
): PairedPhone[] {
  return devices.map(({ deviceId, label, addedAt, lastPing, byLink }) => ({
    deviceId, label, addedAt,
    ...(byLink && { isByLink: true as const }),
    ...(lastPing && { lastSeen: lastPing }),
    ...(isConnected(lastPing, now) && { isConnected: true }),
  }))
}
