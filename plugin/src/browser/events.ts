import type { EngineInterface } from 'claude-code'
import { hostEvents, type HostEvent } from './client'
import { noteDevtools } from './devtools-switch'
import { stopBrowser } from './link'
import { knownTabId } from './routing'
import { forgetTab, type BrowserState } from './state'

// What the person does in Chrome reaches the session as the host's events:
// Stop in the toolbar popup, typing or clicking in a tab Claude uses, handing
// a tab back, closing one, the "Full DevTools access" switch and Careful mode.
// One watcher per profile the session reached reads them.

/**
 * An answer this quick to the first read means the host already held events
 * from before this pick (it holds a read only while it has nothing newer):
 * those are skipped.
 */
const BACKLOG_MS = 1_500
const RETRY_MS = 5_000
const FAILURES_MAX = 3

/** Starts reading each profile's events, unless a watcher already does. */
export function watchEvents($: EngineInterface, state: BrowserState): void {
  for (const instanceId of state.profiles.keys()) {
    if (state.watching.get(instanceId) !== state.generation) watchProfile($, state, instanceId)
  }
}

function watchProfile($: EngineInterface, state: BrowserState, instanceId: string): void {
  const generation = state.generation
  state.watching.set(instanceId, generation)
  const profile = () => state.profiles.get(instanceId)
  void (async () => {
    let after = 0
    let port = profile()?.port
    let isFirst = true
    let failures = 0
    while (state.generation === generation && profile()) {
      // Chrome restarted and the host with it: its count starts again.
      if (profile()!.port !== port) {
        port = profile()!.port
        after = 0
        isFirst = true
      }
      const started = Date.now()
      try {
        const read = await hostEvents($, profile()!, after)
        failures = 0
        const isBacklog = isFirst && Date.now() - started < BACKLOG_MS
        if (!isBacklog && state.generation === generation) for (const event of read.events) await applyEvent($, state, event, instanceId)
        isFirst = false
        after = read.next
      } catch {
        if (++failures >= FAILURES_MAX) break
        await $.clock.sleep(RETRY_MS).catch(() => {})
      }
    }
    if (state.watching.get(instanceId) === generation) state.watching.delete(instanceId)
  })()
}

/** What one event of a profile changes for this session; its tab ids are Chrome's, turned into Claude's. */
export async function applyEvent($: EngineInterface, state: BrowserState, event: HostEvent, instanceId = state.profile?.instanceId): Promise<void> {
  const chromeTabId = typeof event.data?.tabId === 'number' ? event.data.tabId : undefined
  // A tab the session has not seen keeps Chrome's id, as browser_tabs would give it, unless that id is another tab's.
  const tabId = chromeTabId === undefined ? undefined
    : (instanceId !== undefined ? knownTabId(state, instanceId, chromeTabId) : undefined) ?? (state.tabs.has(chromeTabId) ? undefined : chromeTabId)
  switch (event.event) {
    case 'stop':
      await stopBrowser($, state)
      return
    case 'userInput':
      if (tabId !== undefined) state.paused.add(tabId)
      return
    case 'handover':
      if (tabId !== undefined) state.paused.delete(tabId)
      return
    case 'tabClosed':
      if (tabId !== undefined) forgetTab(state, tabId)
      return
    case 'settings':
      // Flipping it let go of every tab (extension/src/background/popup-api.ts).
      if (typeof event.data?.fullDevtools === 'boolean') noteDevtools($, state, event.data.fullDevtools)
      // Careful mode may have changed too: that profile's is read again at its next step.
      if (instanceId !== undefined) state.carefuls.delete(instanceId)
      state.attached.clear()
      return
    case 'careful':
      // The person's "Always allow" answers changed (the popup, the dashboard, another session).
      if (instanceId !== undefined) state.carefuls.delete(instanceId)
      return
    case 'detached':
      if (tabId === undefined) return
      state.attached.delete(tabId)
      // Cancel on Chrome's debugging bar is the person taking the tab back.
      if (event.data?.reason === 'canceled_by_user') state.paused.add(tabId)
      return
  }
}
