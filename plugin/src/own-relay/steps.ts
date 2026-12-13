import type { SetupSteps } from '../../types'

// The steps a relay setup shows in the pane as a checklist (pane.ts draws
// them on the Relay row): plain names in the order the person meets them, the
// one under way, and whether it waits on the person or on the network.

/** The relay on this computer published by Afar's own Tailscale node (home.ts, setUpBuiltIn). */
export const BUILT_IN_STEPS = [
  "Start Afar's Tailscale node",
  'Sign in to Tailscale (yours)',
  'Turn on Funnel (one click, yours)',
  'Start the relay here',
  'Check it answers from the internet',
] as const

/** The relay on this computer published by the Tailscale app (home.ts, setUpHere). */
export const APP_STEPS = [
  'Start the relay here',
  'Turn on Funnel (one click, yours)',
  'Check it answers from the internet',
] as const

/** The person's own Cloudflare relay (cloudflare.ts). */
export const CLOUDFLARE_STEPS = [
  'Sign in to Cloudflare (yours)',
  'Deploy the relay',
  'Check it answers from the internet',
] as const

/** The relay in Docker here (here.ts, runHere). */
export const DOCKER_STEPS = [
  'Start the relay in Docker',
  'Turn on Funnel (one click, yours)',
  'Check it answers from the internet',
] as const

/** The last step of every setup: the QR on a first pairing, else the phones moving with no new scan. */
export const LAST_STEP = { qr: 'Show the QR', move: 'Move your phones' } as const

/** How a step waits: on the person (a page to open), or on the network, whose wait the pane times. */
export type StepWait = 'yours' | 'network'

/**
 * Marks a step of `names` under way: its index, and what it waits on. The
 * pane adds the last step (LAST_STEP) to every list; `finalStep` marks it.
 */
export type Stage = (names: readonly string[] | undefined, at: number, wait?: StepWait) => void

/** Marks the last step of the list under way, whichever it is: the setup is done and the phones move. */
export function finalStep(stage: Stage | undefined): void {
  stage?.(undefined, -1)
}

/** The checklist for the pane: `names` with the last step added, `at` the one under way (-1 for the last). */
export function stepsView(names: readonly string[], last: string, at: number, wait?: StepWait): SetupSteps {
  return { names: [...names, last], at: at < 0 ? names.length : at,
    ...(wait === 'yours' && { isYours: true }), ...(wait === 'network' && { waitedS: 0 }) }
}
