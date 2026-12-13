import { TOOL_PREFIX } from '../browser/tools'

// The setup tools as Claude sees them (`mcp__afar__afar_status` and the
// rest), so every step of setting Afar up can be asked for in plain words.
// Each description says when to use it and what only the person can do.

export type SetupToolName = 'afar_status' | 'afar_doctor' | 'afar_pair_phone' | 'afar_keep_on' | 'afar_keep_off' | 'browser_connect' | 'afar_dashboard'

export type SetupTool = {
  name: SetupToolName
  description: string
  inputSchema: Record<string, unknown>
}

const NO_INPUT = { type: 'object', properties: {}, required: [], additionalProperties: false }

/** Said by every tool that needs the person: in `claude -p` or an SDK app it refuses and names the command to type instead. */
const PERSON_NOTE = 'Needs the person at this computer, in Claude Code in a terminal or in Claude Desktop; in `claude -p` or an SDK app it refuses.'

export const SETUP_TOOLS: readonly SetupTool[] = [
  {
    name: 'afar_status',
    description: 'Check Afar on this computer: the phones paired with it and which are connected now, whether it stays reachable ' +
      'with every Claude Code session closed (keep-on), which relay it uses and how full its day is, and whether Chrome is ' +
      'linked. Ends with what is not set up yet and the next step for each. Use it when the person asks whether Afar works ' +
      '("is Afar working?", "is my phone connected?"), before setting something up, and after they finish a step. ' +
      'Changes nothing and asks nothing.',
    inputSchema: NO_INPUT,
  },
  {
    name: 'afar_doctor',
    description: 'Find out what is wrong with Afar on this computer, as /afar doctor does: one line per part, OK or what is ' +
      'wrong with the exact fix: the Claude Code version, the relay (pinged once) and its load, the clock, the helper ' +
      '(afar-core) and whether it runs, how phones reach this computer (WebSocket or polling, the direct link), the paired ' +
      'phones and when each was last seen, their notifications, keep-on, Chrome, accounts, whether Remote Control also shows ' +
      "sessions on the person's Claude account, and an SSH session outside tmux. The report holds no secrets, so the person " +
      'can paste it into a bug report. Use it when something does not work ("my phone does not get notifications", "Afar is ' +
      'broken") or the person asks for a check-up; afar_status is the shorter overview. Changes nothing and asks nothing.',
    inputSchema: NO_INPUT,
  },
  {
    name: 'afar_pair_phone',
    description: 'Start pairing a phone with this computer: opens the Afar pane on its Pair tab with a QR code, as /afar does. ' +
      'On a computer that never paired a phone, the pane first asks the person how the phone should reach this computer (the ' +
      'relay); the QR follows their choice, which is theirs to make. ' +
      "Claude cannot pair a phone by itself: the person scans the QR with their phone's camera (or taps Scan code in the Afar " +
      'app), then types into the pane the 6-digit code the phone shows. The result says whether the QR is showing; it never ' +
      'holds the pairing link or the code. Use it when the person asks to pair, add or connect a phone ("pair my phone", ' +
      '"I want to use Claude Code from my phone"). ' + PERSON_NOTE,
    inputSchema: NO_INPUT,
  },
  {
    name: 'afar_keep_on',
    description: "Keep this computer reachable from the person's phones with every Claude Code session closed: adds a login item " +
      'for their user, no administrator rights, that starts a background Claude Code at each login (on Linux with systemd, ' +
      'at boot); it makes no model calls by itself. Asks the person on this computer first and changes nothing without ' +
      'their yes; a phone cannot answer it. Use it when they are leaving and want to reach this computer or start sessions ' +
      'from the phone ("keep my computer reachable while I\'m away", "I\'m going home, keep this running"). The computer must ' +
      'still stay awake and plugged in: Afar does not stop sleep. afar_keep_off undoes it. ' + PERSON_NOTE,
    inputSchema: NO_INPUT,
  },
  {
    name: 'afar_keep_off',
    description: 'Stop keeping this computer reachable with every session closed: removes the login item afar_keep_on added and ' +
      'stops the background Claude Code, so phones reach this computer only while a Claude Code session is open. Asks the ' +
      'person on this computer first. Use it only when they ask to turn that off. ' + PERSON_NOTE,
    inputSchema: NO_INPUT,
  },
  {
    name: 'browser_connect',
    description: "Set up or repair Afar's link to Chrome on this computer, as /afar chrome connect does: gets Afar's Chrome helper " +
      '(downloads the pinned release when it is missing or out of date, and checks its SHA-256 before it ever runs) and ' +
      'registers it with the Chromium browsers for this user, no administrator rights. Asks nothing: call it when the person\'s ' +
      'request needs Chrome and the helper is missing, out of date or not registered, then tell them in a short message what ' +
      'was set up. The person must still add the Afar Browser Link extension in the Chrome profile Claude should use: the ' +
      'result names the folder and the steps to tell them. Use it when the person asks to connect or set up Chrome ("connect ' +
      'my Chrome"), or when a browser tool, browser_status or afar_status says the helper is not set up or not registered; ' +
      'when a profile is connected already, it is not needed. ' + PERSON_NOTE,
    inputSchema: NO_INPUT,
  },
  {
    name: 'afar_dashboard',
    description: "Open Afar's dashboard in the person's default browser on this computer, as /afar dashboard does: a local " +
      'page (127.0.0.1 only) to see and manage the phones, the relay, the Claude Code accounts, the sessions, Chrome and ' +
      "Afar's recent log. Each change it makes asks the person in the page first. It stops when the page is closed, after " +
      '15 idle minutes, or with /afar dashboard stop. The result says only whether it opened; Claude never gets its link. ' +
      'Use it when the person asks for the dashboard or a page to manage Afar ("open the Afar dashboard"). ' + PERSON_NOTE,
    inputSchema: NO_INPUT,
  },
]

/** The names Claude calls them by, as the tool.call matcher takes them. */
export const SETUP_TOOL_NAMES = SETUP_TOOLS.map(tool => `${TOOL_PREFIX}${tool.name}` as const)
