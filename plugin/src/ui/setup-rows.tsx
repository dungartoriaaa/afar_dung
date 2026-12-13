import type { ElementConstructor, ElementTable, RenderElement } from 'claude-code'

import type { HelperAsk, KeepView, RelayQuestion, RelayView, SetupSteps } from '../../types'
import { KeepRow, type KeepActions } from './devices-pane'
import type { Look } from './look'
import { qrFits, type Room } from './qr'
import { Qr } from './qr-view'

/**
 * What the Setup rows' buttons do; the relay's starts `/afar relay`'s question,
 * and `onAnswer` answers a setup's question on the row (undefined for Cancel).
 */
export type SetupActions = { onChangeRelay: () => void; keep?: KeepActions; onAnswer?: RelayAnswer; onAddPath?: () => void }

export type RelayAnswer = (id: number, answer: string | undefined) => void

/** The relay row's primary action on the shared relay; the busy warnings and `/afar status` point to it. */
export const OWN_RELAY_ACTION = 'Make it unlimited: your own free relay (about 2 minutes)'

const KIND: Record<RelayView['kind'], string> = {
  shared: 'Shared, experimental',
  own: 'Your own',
  home: 'On this computer (Tailscale Funnel)',
  env: 'Set by AFAR_RELAY_URL',
  development: 'Development',
}

/** The relay row's value: which relay, its address unless shared, and a day that is busy or full. */
export function relayValue(relay: RelayView): string {
  const where = relay.kind === 'shared' ? KIND.shared : `${KIND[relay.kind]} · ${relay.host}`
  const key = relay.hasKey === undefined ? '' : relay.hasKey ? ' · access key set' : ' · no access key kept'
  return (relay.level === 'ok' ? where : `${where} · ${relay.level} today`) + key
}

/** Said while a relay setup waits on Claude Code's question under the prompt. */
export const ASKING_LINE = 'Answer the relay question under the prompt.'

/** The line under "Relay": the step under way, the question open under the prompt, or the relay in use. */
function relayLine(relay: RelayView): string {
  if (relay.progress) return relay.progress
  return relay.isAsking && !relay.question ? ASKING_LINE : relayValue(relay)
}

/**
 * The Setup block: one row each for the relay and for staying reachable with
 * Claude Code closed, each with its value and its button. Under the QR on
 * first pairing, after pairing, and in the Setup tab. On the shared relay the
 * button is the primary action: a relay of one's own, by the same question;
 * under the first QR (`isQuiet`), where the relay was just chosen, a plain Change.
 */
export function SetupRows(props: {
  els: ElementTable; look: Look; relay: RelayView; keep?: KeepView; actions: SetupActions; surface?: string | undefined
  room?: Room | undefined; isQuiet?: boolean
}): RenderElement {
  const { els, look, relay, keep, actions } = props
  const { Box, Text, Button } = els
  const link = relay.progress ? relay.link : undefined
  const isFree = relay.kind !== 'env' && !relay.isAsking && !relay.progress
  const isOffer = relay.kind === 'shared' && !props.isQuiet
  // Another relay this computer is reachable on (own-relay/paths.ts), also where AFAR_RELAY_URL names the one in use.
  const canAddPath = actions.onAddPath !== undefined && !relay.isAsking && !relay.progress && !props.isQuiet
  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column">
        {relay.steps && !isFree && <SetupChecklist els={els} look={look} steps={relay.steps} />}
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
          <Box flexDirection="column" flexShrink={1}>
            <Text {...look.strong}>Relay</Text>
            {!link && <Text {...look.dim} wrap="truncate-end">{relayLine(relay)}</Text>}
          </Box>
          <Box flexDirection="row" gap={1}>
            {isFree && !isOffer && <Button key="relay-change" plain onPress={actions.onChangeRelay}>Change</Button>}
            {canAddPath && <Button key="relay-add-path" plain onPress={() => actions.onAddPath?.()}>Add a path</Button>}
          </Box>
        </Box>
        {isFree && isOffer && (
          <Button key="relay-own" variant="primary" onPress={actions.onChangeRelay}>{OWN_RELAY_ACTION}</Button>
        )}
        {link && <SignInLink els={els} look={look} text={relayLine(relay)} link={link} surface={props.surface} room={props.room} />}
        {relay.question && actions.onAnswer && (
          <RelayQuestionRow els={els} look={look} question={relay.question} onAnswer={actions.onAnswer} surface={props.surface} />
        )}
        {relay.note && !relay.progress && <Text color={relay.isError ? 'warning' : 'success'}>{relay.note}</Text>}
      </Box>
      {keep && actions.keep && <KeepRow els={els} keep={keep} actions={actions.keep} look={look} />}
    </Box>
  )
}

/** The field a typed answer goes in: a relay's access key (own-relay/flow.ts, giveKey), else its address. */
export function typedField(question: RelayQuestion): { label: string; placeholder: string; submit: string } {
  return /access key/i.test(question.text)
    ? { label: 'Access key', placeholder: "Paste the relay's access key", submit: 'Save' }
    : { label: 'Address', placeholder: 'https://relay.example.com', submit: 'Use' }
}

/** The words of a question asked on the row, where its typed answer goes in the field below, not under Other. */
export function rowQuestionText(question: RelayQuestion): string {
  return question.isTyped ? question.text.replace(/ under Other\./g, ' below.') : question.text
}

/**
 * A helper AFAR_CORE_BIN names whose path is not accepted yet
 * (browser/helper-trust.ts): asked here, never in Claude Code's dialog, so
 * nothing waits on it. Nothing is focused, so a stray Enter answers nothing.
 */
export function HelperRow(props: { els: ElementTable; look: Look; ask: HelperAsk; onAnswer: (answer: string) => void }): RenderElement | null {
  const { els, look, ask, onAnswer } = props
  const { Box, Text, Button } = els
  if (!ask.path) return null
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{`Chrome helper: AFAR_CORE_BIN names ${ask.path}. ${ask.changed ? 'It has changed since you accepted it. Use this build?' : 'Use it?'}`}</Text>
      <Text {...look.dim}>Until you say yes, Afar does not run it, and phones use the pinned helper or the relay.</Text>
      <Box flexDirection="row" gap={1}>
        <Button key="helper-use" plain onPress={() => onAnswer('Use it')}>Use it</Button>
        <Button key="helper-no" plain onPress={() => onAnswer('No')}>No</Button>
      </Box>
    </Box>
  )
}

/**
 * A setup's question on the Relay row, instead of Claude Code's dialog: its
 * words, one button per answer, a field for a typed address where asked, and
 * Cancel. Nothing is focused, so a stray Enter answers nothing.
 */
export function RelayQuestionRow(props: {
  els: ElementTable; look: Look; question: RelayQuestion; onAnswer: RelayAnswer; surface?: string | undefined
}): RenderElement {
  const { els, look, question, onAnswer } = props
  const { Box, Text, Button } = els
  const { id } = question
  const canType = question.isTyped === true && 'Input' in els && props.surface !== 'mobile'
  const field = typedField(question)
  return (
    <Box flexDirection="column" gap={1}>
      <Text {...look.strong}>{rowQuestionText(question)}</Text>
      {canType && (
        <els.Input key={'relay-answer-' + id} label={field.label} placeholder={field.placeholder} submitLabel={field.submit}
          onSubmit={(text: string) => { if (text.trim()) onAnswer(id, text.trim()) }} />
      )}
      <Box flexDirection="column">
        {question.options.map((option, index) => (
          <Button key={`relay-option-${id}-${index}`} hotkey={String(index + 1)} plain onPress={() => onAnswer(id, option)}>{option}</Button>
        ))}
      </Box>
      <Button key={'relay-cancel-' + id} plain role="dismiss" onPress={() => onAnswer(id, undefined)}>Cancel</Button>
    </Box>
  )
}

/** The props of the engine's Progress bar, which builds before 2.1.335 do not draw. */
type ProgressProps = { label: string; value?: number; max?: number; valueText?: string }

/** Seconds as a person reads a wait: 8 s, 1 min 5 s. */
export function waitedText(seconds: number): string {
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

/** What the step under way waits on: the person, or the network for so long. */
function waitLine(steps: SetupSteps): string {
  if (steps.isYours) return ' · waiting for you'
  return steps.waitedS ? ` · ${waitedText(steps.waitedS)}` : ''
}

/**
 * A relay setup's steps (own-relay/steps.ts): "Step 3 of 6" with a bar where
 * the engine draws one, the steps done ticked, the one under way marked with
 * what it waits on, the rest dim.
 */
export function SetupChecklist(props: { els: ElementTable; look: Look; steps: SetupSteps }): RenderElement {
  const { els, look, steps } = props
  const { Box, Text } = els
  const Progress = (els as unknown as { Progress?: ElementConstructor<ProgressProps> }).Progress
  const total = steps.names.length
  const count = `Step ${steps.at + 1} of ${total}`
  return (
    <Box flexDirection="column">
      <Text {...look.strong}>{count}</Text>
      {Progress && <Progress key="setup-progress" label={count} value={steps.at} max={total} valueText={count} />}
      {steps.names.map((name, index) => (
        <Box key={'step-' + index}>
          {index < steps.at
            ? <Text color="success">{`✓ ${name}`}</Text>
            : index === steps.at
              ? <Text {...look.strong}>{`› ${name}${waitLine(steps)}`}</Text>
              : <Text {...look.dim}>{`  ${name}`}</Text>}
        </Box>
      ))}
    </Box>
  )
}

/**
 * A page the setup under way needs the person to open, such as Tailscale's
 * sign-in: the step in full, the page as a link to click, and as a QR code to
 * open it on another device where a terminal's pane can show one whole.
 */
export function SignInLink(props: {
  els: ElementTable; look: Look; text: string; link: string; surface?: string | undefined; room?: Room | undefined
}): RenderElement {
  const { els, look, text, link } = props
  const { Box, Text, Link } = els
  return (
    <Box flexDirection="column" gap={1}>
      <Text>{text}</Text>
      <Link key="relay-link" href={link} />
      {qrFits(link, props.room) && (
        <Qr els={els} url={link} look={look} surface={props.surface} alt="QR code of the page to open" rasterKey="relay-qr" />
      )}
    </Box>
  )
}
