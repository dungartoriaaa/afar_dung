import type { EngineInterface } from 'claude-code'
import { callHost, HostError } from './client'
import { INFO_MS, type Profile } from './discovery'

// Careful mode (docs/chrome-link.md, "Careful mode"): a switch per Chrome
// profile, off by default. Off, Claude decides and Afar asks nothing. On,
// Afar asks before Claude uses a new site and before a risky click, and the
// extension holds what the page sends after such a click. The switch and the
// person's "Always allow" answers live in the profile's extension, so they
// last across sessions; they are switched on the computer only.

/** Said for any step an extension too old for this mod cannot take. */
export const OLDER_TEXT = 'Afar Browser Link in Chrome is older than Afar: open chrome://extensions and press reload on Afar Browser Link.'

/** Where the person switches Careful mode. */
export const CAREFUL_PLACE = '/afar chrome careful on|off, the Afar dashboard, or the Afar Browser Link toolbar popup in Chrome ("Careful mode")'

/** Kinds of risky click; `pay` and `security` always ask and are never remembered. */
export type ClickKind = 'pay' | 'security' | 'delete' | 'send' | 'share' | 'submit'

export const ALWAYS_ASK: ReadonlySet<ClickKind> = new Set(['pay', 'security'])

/** What a remembered kind reads as: "Always allow sending on mail.example.com". */
export const KIND_WORDS: Record<Exclude<ClickKind, 'pay' | 'security'>, string> = {
  send: 'sending', delete: 'deleting', share: 'sharing', submit: 'submitting forms',
}

/** A profile's Careful mode and what it always allows. */
export type CarefulView = { on: boolean; sites: string[]; actions: { kind: string; host: string }[] }

/** A profile's switch and answers; undefined when its helper does not answer. Rejects with OLDER_TEXT from an extension without them. */
export async function readCareful($: EngineInterface, profile: Profile): Promise<CarefulView | undefined> {
  let got: Partial<CarefulView> | undefined
  try {
    got = await callHost($, profile, 'careful.get', {}, INFO_MS) as Partial<CarefulView> | undefined
  } catch (error) {
    if (error instanceof HostError && error.code === 'unknown-method') throw new Error(OLDER_TEXT)
    return undefined
  }
  return {
    on: got?.on === true,
    sites: Array.isArray(got?.sites) ? got.sites.filter(site => typeof site === 'string') : [],
    actions: Array.isArray(got?.actions) ? got.actions.filter(a => typeof a?.kind === 'string' && typeof a?.host === 'string') : [],
  }
}

/** Turns it on or off in one profile; from the computer only (a phone never reaches /afar commands or the dashboard). */
export async function setCareful($: EngineInterface, profile: Profile, on: boolean): Promise<void> {
  await callHost($, profile, 'careful.set', { on }, INFO_MS)
}

/** "Always allow" a site, or a kind of click on a host. */
export async function remember($: EngineInterface, profile: Profile, entry: { site: string } | { kind: ClickKind; host: string }): Promise<void> {
  await callHost($, profile, 'careful.remember', entry, INFO_MS)
}

/** Forgets one answer, or all of them. */
export async function forget($: EngineInterface, profile: Profile, entry: { site: string } | { kind: string; host: string } | { all: true }): Promise<void> {
  await callHost($, profile, 'careful.forget', entry, INFO_MS)
}

/** The answers as lines: "example.com", "sending on mail.example.com". */
export function rememberedLines(view: CarefulView): string[] {
  return [...view.sites, ...view.actions.map(a => `${KIND_WORDS[a.kind as keyof typeof KIND_WORDS] ?? a.kind} on ${a.host}`)]
}
