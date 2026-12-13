import type { EngineInterface } from 'claude-code'

import { isAtLeast } from '../engine'

// What the running Claude Code offers beyond the oldest build Afar supports
// (OLDEST in ../engine). Each flag names the first build checked to have it;
// builds between two checked ones count as the older, and every fallback also
// works on newer builds, so guessing low only costs a little polish.

export type Features = {
  version: string
  /** False when the host could not say its version (a test's partial host): the flags are then a guess. */
  isKnown: boolean
  /** 2.1.305: Text `weight`, `mono`, `tabular`, `dimColor`; `agentId` on turn.start; `isMeta` on prompt.submit. */
  richText: boolean
  /** 2.1.323: the terminal draws `Input`; before it the pane asks for `/afar code` instead. */
  inputField: boolean
  /** 2.1.335: `{ base64 }` request bodies on a plugin's own `$.http.fetch` (2.1.323 declares them, for the engine's requests alone). */
  binaryBody: boolean
  /** 2.1.328: `$.session.info()`, a `uuid` on transcript rows, and `last` and `after` on `$.session.messages` (compat/session.ts). */
  sessionInfo: boolean
  /** 2.1.335: versioned `$.store` reads and conditional writes. */
  versionedStore: boolean
  /** 2.1.335: `$.fs.write(path, { base64 })` and `$.fs.remove`. */
  fileBytes: boolean
  /** 2.1.335: `$.fs.rename`, a file put in place in one step (2.1.332 has none). */
  fileRename: boolean
  /** 2.1.335: `$.fs.copy`, one regular file of any size; before it the OS copies. */
  fileCopy: boolean
  /** 2.1.335: `ifVersion` on `$.fs.write`, so one caller alone creates a file (2.1.332 has none); before it the OS creates it. */
  fileCondition: boolean
  /** 2.1.328: `offset` and `length` on `$.fs.read`, so a file over 4 MiB is read in ranges. */
  rangedRead: boolean
  /** 2.1.335: `timeoutMs` and `redirect` on `$.http.fetch`. */
  httpOptions: boolean
  /** 2.1.335: `wait: false` on `$.prompt.submit`, entering the running turn; before it a prompt waits for the turn to end. */
  promptWait: boolean
  /**
   * 2.1.335: the mod's own prompt.submit hook hears a prompt it submitted, so a phone prompt can go
   * `asUser` (Claude reads the person's words, not "The afar plugin sent a message") and still be
   * told apart as the phone's. Before it (seen on 2.1.287) only Afar's frame marks the phone's turn.
   */
  promptAsUser: boolean
  /** 2.1.339: the engine draws a plugin's status line after the plugin's name ("afar: ..."). */
  statusNamed: boolean
  /**
   * 2.1.339: the terminal keeps a plugin's `session.append` notice but draws none (seen in a live run);
   * a `$.ui.log` line it still draws, after the plugin's name. Before it the notice draws itself.
   */
  noticesUndrawn: boolean
  /** 2.1.305: `isDeferred` on `$.tool.register`, so a tool can sit in the prompt instead of behind ToolSearch. */
  toolDeferral: boolean
  /** 2.1.328: the `tool.run` event, after the permission check; before it a registered tool is served at `tool.call`. */
  toolRun: boolean
  /** 2.1.335: `isConcurrencySafe` on `$.tool.register`, so the engine runs such calls side by side; before it one at a time. */
  toolConcurrency: boolean
  /** 2.1.328: `$.process.hookEnv()`, whose `CLAUDE_PLUGIN_DATA` names the plugin's data folder. */
  pluginData: boolean
  /** 2.1.328: `$.session.machine()`, the OS and CPU that pick the Chrome helper to download, and byte ranges on `$.fs.read`, which check it. */
  machineInfo: boolean
  /** 2.1.335: the session's permission mode as the engine holds it now (`$.state`, `{ plugin: 'engine', key: 'mode' }`); before it only hooks carry it. */
  engineMode: boolean
  /** 2.1.335: `placement: 'full'` on `$.ui.open`, the terminal's whole window; before it the word is ignored. */
  fullPane: boolean
}

const FIRST = {
  richText: '2.1.305',
  inputField: '2.1.323',
  binaryBody: '2.1.335',
  sessionInfo: '2.1.328',
  versionedStore: '2.1.335',
  fileBytes: '2.1.335',
  fileRename: '2.1.335',
  fileCopy: '2.1.335',
  fileCondition: '2.1.335',
  rangedRead: '2.1.328',
  httpOptions: '2.1.335',
  promptWait: '2.1.335',
  promptAsUser: '2.1.335',
  statusNamed: '2.1.339',
  noticesUndrawn: '2.1.339',
  toolDeferral: '2.1.305',
  toolRun: '2.1.328',
  toolConcurrency: '2.1.335',
  pluginData: '2.1.328',
  machineInfo: '2.1.328',
  engineMode: '2.1.335',
  fullPane: '2.1.335',
} as const

export function featuresOf(version: string): Features {
  const has = (first: string) => isAtLeast(version, first)
  return {
    version,
    isKnown: true,
    richText: has(FIRST.richText),
    inputField: has(FIRST.inputField),
    binaryBody: has(FIRST.binaryBody),
    sessionInfo: has(FIRST.sessionInfo),
    versionedStore: has(FIRST.versionedStore),
    fileBytes: has(FIRST.fileBytes),
    fileRename: has(FIRST.fileRename),
    fileCopy: has(FIRST.fileCopy),
    fileCondition: has(FIRST.fileCondition),
    rangedRead: has(FIRST.rangedRead),
    httpOptions: has(FIRST.httpOptions),
    promptWait: has(FIRST.promptWait),
    promptAsUser: has(FIRST.promptAsUser),
    statusNamed: has(FIRST.statusNamed),
    noticesUndrawn: has(FIRST.noticesUndrawn),
    toolDeferral: has(FIRST.toolDeferral),
    toolRun: has(FIRST.toolRun),
    toolConcurrency: has(FIRST.toolConcurrency),
    pluginData: has(FIRST.pluginData),
    machineInfo: has(FIRST.machineInfo),
    engineMode: has(FIRST.engineMode),
    fullPane: has(FIRST.fullPane),
  }
}

/** What a host that cannot say its version gets: Afar does not start on such an engine (engineIsSupported), so only a test's partial host asks. */
const CURRENT: Features = { ...featuresOf('9999.0.0'), isKnown: false }

// One answer per process: the engine does not change under a running module.
let known: Features | undefined

/** This engine's features. */
export async function features($: EngineInterface): Promise<Features> {
  if (known) return known
  try {
    known = featuresOf((await $.session.version()).version)
    return known
  } catch {
    return CURRENT
  }
}
