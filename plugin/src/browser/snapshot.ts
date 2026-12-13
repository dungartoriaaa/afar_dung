// The page as Claude reads it: Chrome's accessibility tree trimmed to the
// nodes that say something (a name) or can be used (a control), one indented
// line each, with a ref (`e12`) for every node Afar can act on. A ref stands
// for the node's backend DOM id and holds for this page load only.

type AXValue = { type?: string; value?: unknown }

/** The fields of a CDP `Accessibility.AXNode` this reads. */
export type AXNode = {
  nodeId: string
  ignored?: boolean
  role?: AXValue
  name?: AXValue
  value?: AXValue
  properties?: { name: string; value: AXValue }[]
  childIds?: string[]
  parentId?: string
  backendDOMNodeId?: number
}

export type Snapshot = {
  lines: string[]
  /** ref → backend DOM node id. */
  refs: Map<string, number>
  /** True when the page had more than fits and the end was left out. */
  isCut: boolean
}

/** How much of a page one read returns; browser_find searches what was kept. */
export const SNAPSHOT_MAX_CHARS = 40_000
const NAME_MAX = 120
const VALUE_MAX = 80

/** Roles that only group or repeat: their children are read in their place. */
const SILENT = new Set(['none', 'generic', 'presentation', 'InlineTextBox', 'LineBreak', 'LayoutTableCell', 'LayoutTableRow', 'LayoutTable'])
/** Controls worth a line even without a name (an unlabelled field is still where to type). */
const CONTROLS = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider',
  'spinbutton', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'option', 'listbox', 'treeitem'])
/** States shown after a node, when true. */
const STATES = ['checked', 'selected', 'expanded', 'pressed', 'disabled', 'required', 'focused'] as const

/** The trimmed tree as lines, with refs numbered from e1 in reading order. */
export function buildSnapshot(nodes: readonly AXNode[], maxChars = SNAPSHOT_MAX_CHARS): Snapshot {
  const byId = new Map(nodes.map(node => [node.nodeId, node]))
  const roots = nodes.filter(node => !node.parentId || !byId.has(node.parentId))
  const lines: string[] = []
  const refs = new Map<string, number>()
  let size = 0
  let isCut = false
  const seen = new Set<string>()

  // Depth first, iteratively: a deep page must not overflow the stack.
  const stack: { node: AXNode; depth: number; parentName: string }[] = roots.reverse().map(node => ({ node, depth: 0, parentName: '' }))
  while (stack.length && !isCut) {
    const { node, depth, parentName } = stack.pop()!
    if (seen.has(node.nodeId)) continue
    seen.add(node.nodeId)
    const role = text(node.role)
    const name = text(node.name).replace(/\s+/g, ' ').trim()
    const isShown = !node.ignored && !SILENT.has(role) && (name !== '' || CONTROLS.has(role)) &&
      !(role === 'StaticText' && name === parentName)
    let childDepth = depth
    let childParent = parentName
    if (isShown) {
      const ref = node.backendDOMNodeId !== undefined ? `e${refs.size + 1}` : undefined
      const line = describe(node, role, name, depth, ref)
      if (size + line.length + 1 > maxChars) {
        isCut = true
        break
      }
      if (ref) refs.set(ref, node.backendDOMNodeId!)
      lines.push(line)
      size += line.length + 1
      childDepth = depth + 1
      childParent = name
    }
    const children = (node.childIds ?? []).map(id => byId.get(id)).filter((child): child is AXNode => !!child)
    for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i]!, depth: childDepth, parentName: childParent })
  }
  return { lines, refs, isCut }
}

function describe(node: AXNode, role: string, name: string, depth: number, ref: string | undefined): string {
  const parts = ['  '.repeat(depth) + '- ' + (role === 'StaticText' ? 'text' : role || 'node')]
  if (name) parts.push(JSON.stringify(clip(name, NAME_MAX)))
  const value = text(node.value).trim()
  if (value && value !== name) parts.push(`value=${JSON.stringify(clip(value, VALUE_MAX))}`)
  for (const state of STATES) {
    const property = node.properties?.find(p => p.name === state)?.value.value
    if (property === true || property === 'true') parts.push(`[${state}]`)
    else if (property === 'mixed') parts.push(`[${state}=mixed]`)
  }
  if (ref) parts.push(`[ref=${ref}]`)
  return parts.join(' ')
}

function text(value: AXValue | undefined): string {
  const raw = value?.value
  return typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : ''
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max - 3) + '...' : value
}

/** The name a read gave the node behind a ref (`Sign in` for `- button "Sign in" [ref=e2]`), or undefined. */
export function refName(lines: readonly string[], ref: string): string | undefined {
  const line = lines.find(l => l.endsWith(`[ref=${ref}]`))
  const name = line && /^\s*- \S+ ("(?:[^"\\]|\\.)*")/.exec(line)?.[1]
  try {
    return name ? JSON.parse(name) as string : undefined
  } catch {
    return undefined
  }
}

/** Lines of a snapshot whose role or name holds `query`, case aside; at most `max`. */
export function findLines(lines: readonly string[], query: string, max = 40): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return lines.filter(line => {
    const plain = line.replace(/\[ref=e\d+\]/, '').toLowerCase()
    return words.every(word => plain.includes(word))
  }).slice(0, max).map(line => line.trim())
}
