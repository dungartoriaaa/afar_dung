import type { ElementTable, EngineInterface, On, RenderElement } from 'claude-code'

// The computer's side of a permission request no Claude Code dialog shows (a
// background agent's call): a row in the band above the prompt with Yes and No,
// in place of a `$.ui.ask` dialog, which took the prompt box until answered and
// held back every message a phone sent meanwhile. The band asks nothing of the
// prompt box: the person keeps typing and phone prompts keep going in. Its
// buttons press only while the band holds the focus (a click, ctrl+x tab), by
// a letter, never by a digit typed into the prompt box.

export type BandLabel = 'Yes' | 'No'
/** One request the band shows: its words, and what the person's press settles. */
type Open = { id: string; text: string; settle(label: BandLabel | undefined): void }

/** The requests the band shows, oldest first; it draws the oldest and says how many wait behind it. */
const open: Open[] = []

/** Longest request text the band draws; the phone card shows it whole. */
const TEXT_MAX = 300

/** The requests the band shows now, oldest first. */
export function bandRequests(): readonly { id: string; text: string }[] {
  return open.map(({ id, text }) => ({ id, text }))
}

/** A press on the band: the request's answer, once. True when it was still open. */
export function answerInBand(id: string, label: BandLabel): boolean {
  const index = open.findIndex(ask => ask.id === id)
  if (index < 0) return false
  const [ask] = open.splice(index, 1)
  ask!.settle(label)
  return true
}

/**
 * Shows one request in the band until the person answers it there or `close`
 * takes it off (a phone answered, Claude Code moved on). `answer` settles to
 * the label pressed, or undefined once closed.
 */
export function askInBand($: EngineInterface, text: string): { answer: Promise<BandLabel | undefined>; close(): void } {
  const id = crypto.randomUUID()
  let settle!: (label: BandLabel | undefined) => void
  const answer = new Promise<BandLabel | undefined>(resolve => { settle = resolve })
  open.push({ id, text: text.length > TEXT_MAX ? text.slice(0, TEXT_MAX - 1) + '…' : text, settle })
  redraw($)
  return {
    answer,
    close() {
      const index = open.findIndex(ask => ask.id === id)
      if (index < 0) return
      open.splice(index, 1)
      settle(undefined)
      redraw($)
    },
  }
}

function redraw($: EngineInterface) {
  try { $.ui.invalidate('ui.render') } catch { /* A host that cannot redraw shows the band at its next render. */ }
}

/** The band's row: the oldest request, Yes and No, and how many more wait. */
export function BandRow(props: { els: ElementTable; text: string; id: string; more: number; onAnswer: (id: string, label: BandLabel) => void }):
  RenderElement {
  const { Box, Text, Button } = props.els
  return (
    <Box flexDirection="column">
      <Text>{'afar: ' + props.text}</Text>
      <Box flexDirection="row" gap={2}>
        <Button key={'afar-band-yes-' + props.id} hotkey="y" onPress={() => props.onAnswer(props.id, 'Yes')}>Yes</Button>
        <Button key={'afar-band-no-' + props.id} hotkey="n" onPress={() => props.onAnswer(props.id, 'No')}>No</Button>
        <Text>{props.more ? `Or answer on your phone. ${props.more} more waiting.` : 'Or answer on your phone.'}</Text>
      </Box>
    </Box>
  )
}

/** Draws the band's row while a request waits; passes otherwise, and for another plugin's row. */
export function installBand(on: On) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const plugin = (e as { plugin?: string }).plugin
    const first = open[0]
    if (!first || (plugin !== undefined && plugin !== 'afar')) return next(e)
    return (
      <BandRow els={$.ui.resolve(e)} text={first.text} id={first.id} more={open.length - 1} onAnswer={(id, label) => {
        if (answerInBand(id, label)) redraw($)
      }} />
    ) as never
  })
}
