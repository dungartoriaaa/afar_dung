import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { mirroredQuestion } from '../src/mirror/asks'
import { serveSetupTool, type SetupPane } from '../src/setup/serve'

const TOOL = 'mcp__afar__afar_dashboard'
type Verdict = Awaited<ReturnType<EngineInterface['tool']['check']>>

/** Opening the dashboard records the effect of a real setup tool; all engine calls are local fakes. */
function dashboard(verdict: Verdict, answers: string[] = [], isPersonHere = true) {
  let opened = 0
  const questions: string[] = []
  const phones: unknown[] = []
  const pane = { dashboard: async () => { opened++; return 'opened' } } as SetupPane
  const $ = {
    tool: { check: async () => verdict },
    ui: { ask: async (question: string, dialog: { header: string; options: string[] }) => {
      questions.push(question)
      phones.push(mirroredQuestion({ questions: [{ question, header: dialog.header,
        options: dialog.options.map(label => ({ label })) }] })?.phone)
      const answer = answers.shift()
      if (answer === undefined) throw new Error('dialog closed')
      return answer
    } },
  } as unknown as EngineInterface
  return { call: () => serveSetupTool($, 'afar_dashboard', { pane, isPersonHere }), questions, phones, opened: () => opened }
}

test('a settings ask requires fresh computer approval each time, and a closed dialog refuses the call', async () => {
  const tool = dashboard({ decision: 'ask', rule: TOOL }, ['Not now', 'Allow once'])
  expect('deny' in await tool.call()).toBe(true)
  expect(tool.opened()).toBe(0)
  expect(await tool.call()).toEqual({ result: 'opened' })
  expect('deny' in await tool.call()).toBe(true)
  expect(tool.opened()).toBe(1)
  expect(tool.questions).toHaveLength(3)
  expect(tool.questions[0]).toContain('afar_dashboard')
  expect(tool.phones).toEqual(['show', 'show', 'show'])
})

test('a managed ceiling holds even over an allow, and a hook or setting ask also needs the person', async () => {
  const denied = dashboard({ decision: 'allow', ceiling: 'deny' }, ['Allow once'])
  expect('deny' in await denied.call()).toBe(true)
  expect(denied.questions).toHaveLength(0)
  expect(denied.opened()).toBe(0)
  for (const verdict of [{ decision: 'allow', ceiling: 'ask' }, { decision: 'ask', plugin: 'policy' },
    { decision: 'ask', setting: 'managed-setting' }] as const) {
    const tool = dashboard(verdict)
    expect('deny' in await tool.call()).toBe(true)
    expect(tool.questions).toHaveLength(1)
    expect(tool.opened()).toBe(0)
  }
})

test('an SDK without a person cannot approve an explicit ask, and an ordinary default ask stays quiet', async () => {
  const absent = dashboard({ decision: 'ask', rule: TOOL }, ['Allow once'], false)
  expect('deny' in await absent.call()).toBe(true)
  expect(absent.questions).toHaveLength(0)
  expect(absent.opened()).toBe(0)
  const ordinary = dashboard({ decision: 'ask', reason: 'Default mode.' })
  expect(await ordinary.call()).toEqual({ result: 'opened' })
  expect(ordinary.questions).toHaveLength(0)
})
