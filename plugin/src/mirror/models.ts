// The model row's choices as Claude Code's own /model menu groups them, with
// the model id a choice runs on where the engine reported it. No `$` read names
// the model behind each alias on 2.1.287 to 2.1.335 (a /config row's options
// are bare aliases); `$.session.model()` gives the id the session runs on now,
// so the current choice carries it, and `default` too when the session is on it.

type Choice = { value: string; model?: string; group?: string }

/** A model id as the engine reports one: `claude-opus-5-5`, `claude-haiku-4-5-20251001`, `claude-opus-5-5[1m]`. */
const MODEL_ID = /^claude-[a-z0-9-]+(\[1m\])?$/i

/** `opus[1m]`, `opusplan` and full ids: Claude Code lists these under "More models". */
function isVariant(value: string): boolean {
  return /\[1m\]$/i.test(value) || value === 'opusplan' || MODEL_ID.test(value)
}

/** `opus` for `opus`, `opus[1m]` and `claude-opus-5-5`; undefined for `default` and `opusplan`. */
function family(value: string): string | undefined {
  if (value === 'default' || value === 'opusplan') return undefined
  const base = value.replace(/\[1m\]$/i, '')
  if (!MODEL_ID.test(base)) return base.toLowerCase()
  return base.slice('claude-'.length).split('-').find(word => /^[a-z]+$/i.test(word))?.toLowerCase()
}

/** An alias and an id of one family, both with the 1M context or both without. */
function isSameModel(option: string, id: string): boolean {
  const wide = /\[1m\]$/i
  return family(option) !== undefined && family(option) === family(id) && wide.test(option) === wide.test(id)
}

/**
 * Every option in the engine's order, the main ones first and the variants
 * after (`group: 'more'`). `current` is the session's own model id: it goes on
 * the choice the session is on, when that choice is `default` or the same
 * family, so a model switched by a fallback is never named for an alias.
 */
export function modelChoices(options: readonly string[], value: string, current: string | undefined): Choice[] {
  const isCurrent = current !== undefined && MODEL_ID.test(current)
  const choice = (option: string): Choice => {
    const runs = isCurrent && option === value && (option === 'default' || isSameModel(option, current!))
      ? current : MODEL_ID.test(option) ? option : undefined
    return { value: option, ...(runs && { model: runs }), ...(isVariant(option) && { group: 'more' }) }
  }
  const all = options.map(choice)
  return [...all.filter(c => !c.group), ...all.filter(c => c.group)]
}
