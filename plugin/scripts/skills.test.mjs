// The skills Claude Code loads from skills/<name>/SKILL.md. Until Claude picks
// a skill it reads only the frontmatter's description, and `claude plugin
// validate` only warns about a missing one, so these checks fail instead.
// Plain Node (node --test): the mod's own tests run inside Claude Code, where
// the plugin's files are not read from disk.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const SKILLS = new URL('../skills/', import.meta.url)
/** Claude Code's per-skill cap in the listing it sends Claude (skillListingMaxDescChars): past it the line is cut. */
const DESCRIPTION_MAX = 1536

const names = readdirSync(SKILLS, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)

/** The `key: value` lines between the opening and closing `---`, or undefined without that block. */
function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
  if (!block) return undefined
  return Object.fromEntries(block[1].split(/\r?\n/).map(line => /^([\w-]+):\s*(.*)$/.exec(line)).filter(Boolean)
    .map(([, key, value]) => [key, value.trim()]))
}

test('the plugin ships skills', () => {
  assert.ok(names.length > 0, 'no folder under plugin/skills')
})

for (const name of names) {
  test(`skill ${name} has a SKILL.md with its name and a description Claude can match on`, () => {
    const file = new URL(`${name}/SKILL.md`, SKILLS)
    assert.ok(existsSync(file), `plugin/skills/${name} has no SKILL.md`)
    const text = readFileSync(file, 'utf8')
    const fields = frontmatter(text)
    assert.ok(fields, `plugin/skills/${name}/SKILL.md has no frontmatter between --- lines`)
    // The name is the skill's id (afar:<name>); a different one from the folder renames it.
    assert.equal(fields.name, name)
    assert.ok(fields.description, `plugin/skills/${name}/SKILL.md has no description`)
    assert.ok(fields.description.length <= DESCRIPTION_MAX, `the description is ${fields.description.length} characters`)
    // One plain YAML line, read whole by every YAML reader: no ": " (a nested key) or " #" (a comment), no opening quote.
    assert.doesNotMatch(fields.description, /: | #|^['"]/)
    assert.doesNotMatch(text, /—/, 'no em dash')
  })
}
