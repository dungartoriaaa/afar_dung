import type { CarefulView } from './careful'
import type { Profile } from './discovery'
import type { Refreshed } from './refresh'

// What one session holds about the browser. It lives in the module, like the
// mirror's state: one session per process, started over when a new session
// starts in it (/clear) and on a reload, when the person is simply asked again.

/** Where a tab id Claude was given lives: the profile (by instance) and Chrome's own id there. */
export type TabRef = { instanceId: string; chromeTabId: number }

/** A read of one tab: refs hold while its main frame keeps this document (`loaderId`). */
export type TabSnapshot = { loaderId?: string; lines: string[]; refs: Map<string, number> }

/** A profile selected for a call and the explanation it returns with its reply. */
export type ProfilePick = { profile: Profile; note?: string }

export type BrowserState = {
  /** The session's default profile: the person's pick, then the one Claude used last. */
  profile?: Profile
  /** Every connected profile the session reached, by instance ID; tab steps go to the profile that owns the tab. */
  profiles: Map<string, Profile>
  /**
   * Tab ids as Claude sees them. Chrome's own id where no other profile's tab
   * has it: two browser processes (Chrome and Edge, two Chrome channels) number
   * their tabs apart and may collide, so a colliding tab gets a fresh id.
   */
  tabs: Map<number, TabRef>
  /** When Claude last used each tab (a counter): past the cap the least recently used of its own closes. */
  used: Map<number, number>
  useCount: number
  /** Calls waiting their turn on each tab: steps on one tab run in the order they came, other tabs run alongside. */
  queues: Map<number, Promise<unknown>>
  /** A default profile being picked: parallel steps that need it share the pick. */
  choosing?: Promise<ProfilePick>
  siteAsks: Map<string, Promise<void>>
  /** Chrome's side catching up with Afar this session (refresh.ts): a step that meets an older extension waits for it. */
  catchingUp?: Promise<Refreshed>
  /** Its helper stopped answering: the status line says so until it answers again. */
  isDisconnected: boolean
  /** Sites the person answered for, by registrable domain: allowed or not. */
  sites: Map<string, boolean>
  /** Tabs this session opened, which stay open until the session ends, and those of them kept even after that. */
  opened: Set<number>
  kept: Set<number>
  /** Tabs the person clicked or typed in: Claude waits until they hand the tab back. */
  paused: Set<number>
  snapshots: Map<number, TabSnapshot>
  /** Tabs Claude sent a CDP command to since the turn began: Stop detaches them. */
  attached: Set<number>
  /** The person pressed Stop: no browser action until their next prompt. */
  isStopped: boolean
  /** The profile's "Full DevTools access" switch as its extension last said; undefined until it says. */
  fullDevtools?: boolean
  /** Each profile's Careful mode and its "Always allow" answers, as its extension last said, by instance ID; read when first needed. */
  carefuls: Map<string, CarefulView>
  /** The transcript was told once this session that full DevTools access is on. */
  isDevtoolsNoted: boolean
  /** A browser call happened this turn, so its end tells the extension to tidy up. */
  isUsed: boolean
  /** Bumped whenever the profile or the session changes, so an old event watcher stops. */
  generation: number
  /** The generation each profile's event watcher runs for, by instance ID. */
  watching: Map<string, number>
}

/** A session's state with nothing picked; every key set, so `Object.assign` over an old state clears it. */
export function newState(generation = 0): BrowserState {
  return {
    profile: undefined, choosing: undefined, catchingUp: undefined, fullDevtools: undefined,
    profiles: new Map(), tabs: new Map(), used: new Map(), useCount: 0, queues: new Map(), siteAsks: new Map(), watching: new Map(), carefuls: new Map(),
    sites: new Map(), opened: new Set(), kept: new Set(), paused: new Set(), snapshots: new Map(), attached: new Set(),
    isDisconnected: false, isStopped: false, isUsed: false, isDevtoolsNoted: false, generation,
  }
}

/** Forgets a tab that closed. */
export function forgetTab(state: BrowserState, tabId: number): void {
  state.opened.delete(tabId)
  state.kept.delete(tabId)
  state.paused.delete(tabId)
  state.snapshots.delete(tabId)
  state.attached.delete(tabId)
  state.tabs.delete(tabId)
  state.used.delete(tabId)
}
