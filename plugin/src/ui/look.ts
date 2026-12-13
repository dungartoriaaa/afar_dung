import type { TextProps } from 'claude-code'

/**
 * The Text props each look needs on this build. Builds before 2.1.305 know no
 * `weight`, `mono` or `tabular`, and an engine skips a render whose tree has an
 * unknown prop, which would leave the pane blank. The plain props below work on
 * every build, so a pane that does not know yet (isRich false) draws plain.
 */
export type Look = {
  strong: TextProps
  dim: TextProps
  /** Dim figures that should not jiggle as they count down. */
  dimFigures: TextProps
  /** Fixed-width, for drawing with characters. */
  mono: TextProps
  success: TextProps
}

// The rich props are not in an older build's TextProps, so type-checking against
// one would refuse them; they are only ever used when the engine is known to have them.
const rich = (props: object) => props as TextProps

export function lookFor(isRich: boolean): Look {
  if (!isRich) {
    return {
      strong: { bold: true },
      dim: { dimColor: true },
      dimFigures: { dimColor: true },
      mono: {},
      success: { color: 'success', bold: true },
    }
  }
  return {
    strong: rich({ weight: 'semibold' }),
    dim: { dimColor: true },
    dimFigures: rich({ dimColor: true, tabular: true }),
    mono: rich({ mono: true }),
    success: rich({ color: 'success', weight: 'semibold' }),
  }
}
