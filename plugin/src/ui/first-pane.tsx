import type { ElementTable, RenderElement } from 'claude-code'

import type { FirstView, RelayView } from '../../types'
import { CHOICES } from '../own-relay/flow'
import { lookFor, type Look } from './look'
import type { Room } from './qr'
import { ASKING_LINE, RelayQuestionRow, SetupChecklist, SignInLink, type RelayAnswer } from './setup-rows'

/** What the first question's buttons do (own-relay/first.ts). */
export type FirstActions = {
  /** A way picked: own-relay/flow.ts's CHOICES answer, or an https address typed. */
  onPick: (way: string) => void
  /** Opens the field for a server's address. */
  onType: () => void
  /** Back to the ways. */
  onBack: () => void
  /** Go ahead under the programs an environment variable names, which the pane named. */
  onConfirm: () => void
}

export const FIRST_QUESTION = 'How should your phone reach this computer?'
export const SWITCH_LATER = 'You can switch any time in Setup or with /afar relay. Your phones follow, no new scan.'
export const QUICK_FOR_NOW = 'Try the shared relay for now'
export const QUICK_INSTEAD = 'Try the shared relay instead'
export const ANOTHER_WAY = 'Choose another way'
export const GO_AHEAD = 'Go ahead'
/** The quick start, the way out of any setup: no account and nothing to set up, and moving later costs no scan. */
export const QUICK_START = CHOICES.keep

type Way = { key: string; label: string; line: string }

/**
 * The relay on this computer's line where only the Tailscale app is missing
 * (afar-core is here, no built-in node in this release): what it needs,
 * plainly. Without afar-core the question leaves it out (flow.ts, firstWays).
 * Where it can work it comes first, and its line in WAYS says what a press does.
 */
export const HOME_NEEDS = 'Needs the Tailscale app first: one install and one sign-in, then Afar does the rest.'

const DOCKER: Way = { key: 'way-docker', label: 'Docker here', line: 'Runs the relay in Docker on this computer.' }

/** Each way as the pane names it, by its answer in own-relay/flow.ts's CHOICES. */
export const WAYS: Readonly<Record<string, Way>> = {
  [CHOICES.keep]: { key: 'way-quick', label: "Afar's shared relay (experimental)",
    line: 'For a quick try: works now with nothing to set up, but shared by everyone, so it may be slow or unavailable.' },
  [CHOICES.home]: { key: 'way-home', label: 'On this computer, no server (Tailscale Funnel)',
    line: 'Most durable and free. Runs here at each login; you sign in to Tailscale once if asked.' },
  [CHOICES.cloudflare]: { key: 'way-cloudflare', label: 'Your own free Cloudflare relay (about 2 minutes)',
    line: 'Free and yours alone. You sign in to Cloudflare and Afar sets it up.' },
  [CHOICES.here]: DOCKER,
  [CHOICES.hereTailnet]: DOCKER,
  [CHOICES.address]: { key: 'way-address', label: 'Your own server (an https address)',
    line: 'Already run an Afar relay? Type its address.' },
}

/** A way as the pane names it; an address typed is the server's way. */
const wayOf = (way: string): Way => WAYS[way] ?? WAYS[CHOICES.address]!

/** A way in the list: the relay on this computer says what it needs when it is not first (it waits on the Tailscale app). */
function listedWay(way: string, isFirst: boolean): Way {
  const named = wayOf(way)
  return way === CHOICES.home && !isFirst ? { ...named, line: HOME_NEEDS } : named
}

/**
 * The Pair tab before the first QR: how the phone reaches this computer, the
 * first way (own-relay/flow.ts, firstWays: the relay on this computer where
 * it can work here, else the person's own Cloudflare relay; the shared relay
 * last) recommended and focused so Enter takes it; then a server's
 * address, the picked way's steps as the Relay row shows them (a sign-in page
 * as a link and a QR code) with the shared relay or another way one press
 * away, or what stopped it with the shared relay to fall back on.
 */
export function FirstPane(props: {
  els: ElementTable
  view: Exclude<FirstView, { step: 'none' }>
  actions: FirstActions
  /** The Relay row's value: the setup under way, its open question and its page. */
  relay?: RelayView | undefined
  /** Answers the setup's question the Relay row asks (own-relay/pane.ts). */
  onRelayAnswer?: RelayAnswer | undefined
  isRich?: boolean | undefined
  /** False on a build whose terminal draws no Input (see PairPane). */
  hasField?: boolean | undefined
  surface?: string | undefined
  room?: Room | undefined
}): RenderElement {
  const { els, view, actions } = props
  const look = lookFor(props.isRich ?? false)
  switch (view.step) {
    case 'choose': {
      // A field only where one is drawn: mobile apps may get an empty box, an old terminal nothing.
      const canType = 'Input' in els && props.hasField !== false && props.surface !== 'mobile'
      return <Ways els={els} look={look} ways={view.ways} actions={actions} canType={canType} />
    }
    case 'address':
      return <AddressEntry els={els} look={look} actions={actions} />
    case 'confirm':
      return <Confirm els={els} look={look} way={view.way} text={view.text} actions={actions} />
    case 'working':
      return <Working els={els} look={look} way={view.way} relay={props.relay} actions={actions} surface={props.surface} room={props.room}
        onRelayAnswer={props.onRelayAnswer} />
    case 'failed':
      return <Stopped els={els} look={look} way={view.way} text={view.text} actions={actions} />
  }
}

/** The ways in order, best first, each with its line; numbers press them, as in Claude Code's own questions. */
function Ways(props: { els: ElementTable; look: Look; ways: readonly string[]; actions: FirstActions; canType: boolean }): RenderElement {
  const { els, look, actions } = props
  const { Box, Text, Button } = els
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{FIRST_QUESTION}</Text>
      <Box flexDirection="column">
        {props.ways.map((way, index) => {
          const { key, label, line } = listedWay(way, index === 0)
          const isRecommended = index === 0
          const press = way === CHOICES.address && props.canType ? actions.onType : () => actions.onPick(way)
          return (
            <Box key={'row-' + key} flexDirection="column">
              <Box flexDirection="row" gap={2}>
                <Button key={key} hotkey={String(index + 1)} plain
                  {...(isRecommended && { variant: 'primary' as const, autoFocus: true as const })} onPress={press}>
                  {label}
                </Button>
                {isRecommended && <Text color="success">Recommended</Text>}
              </Box>
              <Box paddingLeft={3}>
                <Text {...look.dim}>{line}</Text>
              </Box>
            </Box>
          )
        })}
      </Box>
      <Text {...look.dim}>{SWITCH_LATER}</Text>
    </Box>
  )
}

function AddressEntry(props: { els: ElementTable; look: Look; actions: FirstActions }): RenderElement {
  const { els, look, actions } = props
  const { Box, Text, Button } = els
  const submit = (text: string) => {
    if (text.trim()) actions.onPick(text.trim())
  }
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{WAYS[CHOICES.address]!.label}</Text>
      {'Input' in els && (
        <els.Input key="relay-address" label="Address" placeholder="https://relay.example.com" submitLabel="Use" autoFocus
          onSubmit={submit} />
      )}
      <Text {...look.dim}>Afar checks it answers as an Afar relay, then makes the QR code there.</Text>
      <Button key="first-back" plain role="dismiss" onPress={actions.onBack}>Back</Button>
    </Box>
  )
}

/**
 * The picked way under way: the step the Relay row shows, a page to open as a
 * link and a QR code, and a way out at any step (a sign-in left in the browser
 * waits minutes), numbered as the ways are; nothing is focused, so a stray
 * Enter leaves no setup.
 */
function Working(props: {
  els: ElementTable; look: Look; way: string; relay?: RelayView | undefined; actions: FirstActions; surface?: string | undefined
  room?: Room | undefined; onRelayAnswer?: RelayAnswer | undefined
}): RenderElement {
  const { els, look, relay, actions } = props
  const { Box, Text, Button } = els
  const step = relay?.progress ?? (relay?.isAsking && !relay.question ? ASKING_LINE : 'Setting it up…')
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{wayOf(props.way).label}</Text>
      {relay?.steps && <SetupChecklist els={els} look={look} steps={relay.steps} />}
      {relay?.progress && relay.link
        ? <SignInLink els={els} look={look} text={step} link={relay.link} surface={props.surface} room={props.room} />
        : <Text>{step}</Text>}
      {relay?.question && props.onRelayAnswer && (
        <RelayQuestionRow els={els} look={look} question={relay.question} onAnswer={props.onRelayAnswer} surface={props.surface} />
      )}
      <Text {...look.dim}>The QR code for your phone shows here once this is done.</Text>
      <Box flexDirection="row" gap={2}>
        <Button key="quick-instead" hotkey="1" plain onPress={() => actions.onPick(QUICK_START)}>{QUICK_INSTEAD}</Button>
        <Button key="first-back" hotkey="2" plain onPress={actions.onBack}>{ANOTHER_WAY}</Button>
      </Box>
    </Box>
  )
}

/**
 * A way that runs a program an environment variable names, which no pin
 * checks: the pane says which, and Go ahead is the yes, with no dialog.
 * Nothing is focused, so a stray Enter runs nothing.
 */
function Confirm(props: { els: ElementTable; look: Look; way: string; text: string; actions: FirstActions }): RenderElement {
  const { els, look, actions } = props
  const { Box, Text, Button } = els
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{wayOf(props.way).label}</Text>
      <Text>{props.text}</Text>
      <Box flexDirection="row" gap={2}>
        <Button key="first-go-ahead" variant="primary" onPress={actions.onConfirm}>{GO_AHEAD}</Button>
        <Button key="quick-instead" plain onPress={() => actions.onPick(QUICK_START)}>{QUICK_INSTEAD}</Button>
        <Button key="first-back" plain onPress={actions.onBack}>{ANOTHER_WAY}</Button>
      </Box>
    </Box>
  )
}

/** What stopped the picked way, with the quick start one press away and the ways one more. */
function Stopped(props: { els: ElementTable; look: Look; way: string; text: string; actions: FirstActions }): RenderElement {
  const { els, look, actions } = props
  const { Box, Text, Button } = els
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{wayOf(props.way).label}</Text>
      <Text color="warning">{props.text}</Text>
      <Box flexDirection="row" gap={2}>
        <Button key="quick-for-now" variant="primary" autoFocus onPress={() => actions.onPick(QUICK_START)}>{QUICK_FOR_NOW}</Button>
        <Button key="first-back" plain onPress={actions.onBack}>{ANOTHER_WAY}</Button>
      </Box>
      <Text {...look.dim}>{SWITCH_LATER}</Text>
    </Box>
  )
}
