import { expect, test } from 'claude-code/testing'
import { discoverProfiles } from '../src/browser/discovery'
import { applyEvent } from '../src/browser/events'
import { Refusal, sender, usableTab } from '../src/browser/link'
import { serveTool } from '../src/browser/serve'
import { newState } from '../src/browser/state'
import { fakeComputer, fakeHost } from './browser-fakes'

// What the person does in Chrome, as the extension reports it, on 2.1.335.

async function setUp() {
  const work = fakeHost(7001, 'Work')
  work.tabs.push({ tabId: 1, url: 'https://example.com/', title: 'Mine', openedByClaude: true, inGroup: true },
    { tabId: 2, url: 'https://news.example/', title: 'Theirs', handedOver: true })
  const computer = fakeComputer({ version: '2.1.335', hosts: [work] })
  const state = newState()
  state.profile = (await discoverProfiles(computer.$))[0]
  state.opened.add(1)
  state.sites.set('example.com', true)
  return { work, computer, state }
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => undefined, (e: unknown) => e)
  expect(error).toBeInstanceOf(Refusal)
  return (error as Error).message
}

test('a tab the person typed in waits for them to hand it back; closing a tab forgets it', async () => {
  const { computer, state } = await setUp()
  await applyEvent(computer.$, state, { n: 1, event: 'userInput', data: { tabId: 1 } })
  expect(await refusal(usableTab(computer.$, state, 1))).toBe('The person is using tab 1 themselves. Wait until they hand it back with "Let Claude use this tab".')
  await applyEvent(computer.$, state, { n: 2, event: 'handover', data: { tabId: 1 } })
  expect((await usableTab(computer.$, state, 1)).tabId).toBe(1)
  // Cancel on Chrome's debugging bar takes the tab back too.
  await applyEvent(computer.$, state, { n: 3, event: 'detached', data: { tabId: 1, reason: 'canceled_by_user' } })
  expect(state.paused.has(1)).toBe(true)
  await applyEvent(computer.$, state, { n: 4, event: 'tabClosed', data: { tabId: 1 } })
  expect([state.opened.has(1), state.paused.has(1)]).toEqual([false, false])
})

test("closing Claude's own tab says so, when Chrome reports the tab closed before tabs.close answers", async () => {
  const { work, computer, state } = await setUp()
  work.methods = {
    'tabs.close': params => {
      void applyEvent(computer.$, state, { n: 1, event: 'tabClosed', data: { tabId: params.tabId } })
      work.tabs = work.tabs.filter(tab => tab.tabId !== params.tabId)
      return {}
    },
  }
  expect(await serveTool(computer.$, state, 'browser_close_tab', { tabId: 1 })).toEqual({ result: 'Closed tab 1 ("Mine").' })
  expect(state.opened.has(1)).toBe(false)
})

test('a pause the extension reports before its event arrives is a refusal too, and holds for later steps', async () => {
  const { work, computer, state } = await setUp()
  work.cdp = () => { throw { code: 'not-allowed', message: 'the person is using this tab; Claude waits until they hand it back' } }
  expect(await refusal(sender(computer.$, state, 1)('Page.getFrameTree'))).toContain('Wait until they hand it back')
  expect(state.paused.has(1)).toBe(true)
  // Any other refusal stays the extension's own.
  work.cdp = () => { throw { code: 'not-allowed', message: 'Target.createTarget is never relayed' } }
  const other = await sender(computer.$, state, 2)('Page.getFrameTree').then(() => undefined, (e: unknown) => e)
  expect(other instanceof Refusal).toBe(false)
})

test('Stop from the popup detaches what Claude touched; a handed-over tab can be navigated, a stopped session cannot', async () => {
  const { work, computer, state } = await setUp()
  await sender(computer.$, state, 1)('Page.getFrameTree')
  await applyEvent(computer.$, state, { n: 1, event: 'stop' })
  expect([state.isStopped, work.calls.filter(c => c.method === 'cdp.detach').map(c => c.params.tabId)]).toEqual([true, [1]])
  const stopped = await serveTool(computer.$, state, 'browser_navigate', { tabId: 2, url: 'https://news.example/b' })
  expect('deny' in stopped && stopped.deny).toContain("stopped Afar's Chrome control")

  state.isStopped = false
  const navigated = await serveTool(computer.$, state, 'browser_navigate', { tabId: 2, url: 'https://news.example/b' })
  expect('result' in navigated && navigated.result).toContain('Tab 2 is on https://news.example/b')
  expect(work.calls.filter(c => c.method === 'tabs.navigate').map(c => c.params)).toEqual([{ tabId: 2, url: 'https://news.example/b', sessionId: 'session-1' }])
})
