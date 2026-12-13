import { expect, test } from 'claude-code/testing'
import { mcpWords, toolStep } from '../src/views/tool'

test('an MCP tool\'s row reads its name in words, never the raw name', () => {
  expect(mcpWords('mcp__planner__update_plan')).toBe('planner · Update plan')
  expect(mcpWords('mcp__plugin_notes_notes__searchIssues')).toBe('plugin_notes_notes · Search issues')
  expect(mcpWords('mcp__github__get-me')).toBe('github · Get me')
  expect(mcpWords('Bash')).toBe(undefined)
  expect(['planner', 'tracker'].map(server => toolStep('s', 'call', 'mcp__' + server + '__update_plan', 'done').text))
    .toEqual(['planner · Update plan', 'tracker · Update plan'])
  expect(toolStep('s', 'call', 'NotebookRead', 'done').text).toBe('NotebookRead')
})
