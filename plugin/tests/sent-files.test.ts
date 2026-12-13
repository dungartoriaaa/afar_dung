import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { absolutePath, deliveredIn, isAbsolute, sentOf, withSentFiles } from '../src/files/sent'
import { historyPage, historyRows } from '../src/views/history'
import { toolStep } from '../src/views/tool'
import { parseMessage, type Message } from '../src/vendor/deps.js'
import { CAPTION, PROJECT, REFUSED, REPORT, SHOT, sentTranscript } from './sent-files-fixture'

// Files Claude sent the person with Claude Desktop's SendUserFile: a card on
// the phone with the caption and each file by the absolute path it opens by.

type Step = Extract<Message, { type: 'step.update' }>
const REPORT_PATH = 'C:\\proj\\out\\report.zip'

/** A host whose disk holds the shot and the report, and whose session runs in the project. */
function host(read = sentTranscript()) {
  const sizes = new Map([['C:/scratch/checkout.png', 48_213], [REPORT_PATH, 9_120]])
  return {
    session: {
      cwd: async () => PROJECT,
      messages: async (args?: { as?: string }) => (args?.as ? read.messages : read.rows),
    },
    fs: {
      stat: async (path: string) => {
        const size = sizes.get(path)
        if (size === undefined) throw Error(`stat ${path} failed: ENOENT`)
        return { kind: 'file', size, mtimeMs: 1, isLink: false, realPath: path.replace(/\//g, '\\') }
      },
    },
  } as unknown as EngineInterface
}

test('a delivered SendUserFile call reads as a card: the caption, then each file by its path and name', () => {
  const read = sentTranscript()
  const steps = historyRows('s', read.rows, read.messages, 50).rows.filter((m): m is Step => m.type === 'step.update')
  expect(steps.map(m => [m.stepId, m.tool, m.status, m.text])).toEqual([
    ['toolu_send', 'SendUserFile', 'done', 'Sent 2 files'],
    ['toolu_refused', 'SendUserFile', 'failed', 'Send private.png'],
  ])
  expect(steps[0]!.sent).toEqual({ caption: CAPTION, files: [{ path: SHOT, name: 'checkout.png' }, { path: REPORT, name: 'report.zip' }] })
  // A refused call sent nothing: no card.
  expect(steps[1]!.sent).toBe(undefined)
  // It passes the protocol's reader whole, so a phone reads every field.
  expect(parseMessage(steps[0])).toEqual({ ok: true, message: steps[0] })
})

test('a call under way shows as a row, one file by its name; a card needs files', () => {
  expect(toolStep('s', 'c', 'SendUserFile', 'running', { files: [SHOT] })).toEqual(
    { v: 1, type: 'step.update', sessionId: 's', stepId: 'c', tool: 'SendUserFile', status: 'running', text: 'Send checkout.png' })
  expect(toolStep('s', 'c', 'SendUserFile', 'done', { files: [SHOT] }).text).toBe('Sent checkout.png')
  expect(sentOf({ files: [] })).toBe(undefined)
  expect(sentOf({ files: [3, '', ' '] })).toBe(undefined)
  expect(sentOf({ files: ['a.txt'], caption: '  ' })).toEqual({ files: [{ path: 'a.txt', name: 'a.txt' }] })
  expect(sentOf({ files: Array.from({ length: 30 }, (_, i) => `f${i}.txt`) })?.files.length).toBe(20)
})

test("each sent file opens by its absolute path, relative ones joined to the session's folder, with its size", async () => {
  const { rows } = await historyPage(host(), 's', 50)
  const card = rows.find((m): m is Step => m.type === 'step.update' && m.sent !== undefined)
  expect(card?.sent).toEqual({ caption: CAPTION, files: [
    { path: SHOT, name: 'checkout.png', size: 48_213 },
    { path: REPORT_PATH, name: 'report.zip', size: 9_120 },
  ] })
  // A file gone since shows without a size.
  const gone = await withSentFiles(host(), toolStep('s', 'c', 'SendUserFile', 'done', { files: ['C:/scratch/gone.png'] }))
  expect(gone.sent?.files).toEqual([{ path: 'C:/scratch/gone.png', name: 'gone.png' }])
})

test('paths are absolute by a drive or a root; the rest join the folder with its separator; a network path is never looked up', async () => {
  expect([isAbsolute('D:/a.png'), isAbsolute('/home/me/a.png'), isAbsolute('a.png'), isAbsolute('C:a.png')]).toEqual([true, true, false, false])
  expect(absolutePath('./out/a.zip', 'C:\\proj')).toBe('C:\\proj\\out\\a.zip')
  expect(absolutePath('out/a.zip', '/home/me/proj/')).toBe('/home/me/proj/out/a.zip')
  expect(absolutePath('/tmp/a.zip', 'C:\\proj')).toBe('/tmp/a.zip')
  // A share or device path: shown by its name, never stat'd, never served.
  for (const path of ['\\\\server\\share\\a.png', '//server/share/a.png', '\\\\.\\pipe\\x']) {
    expect([isAbsolute(path), absolutePath(path, 'C:\\proj')]).toEqual([false, path])
  }
  const looked: string[] = []
  const $ = { session: { cwd: async () => PROJECT }, fs: { stat: async (path: string) => { looked.push(path); throw Error('ENOENT') } } } as unknown as EngineInterface
  const card = await withSentFiles($, toolStep('s', 'c', 'SendUserFile', 'done', { files: ['\\\\server\\share\\a.png'] }))
  expect([card.sent?.files, looked]).toEqual([[{ path: '\\\\server\\share\\a.png', name: 'a.png' }], []])
  const messages = [
    { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'SendUserFile', input: { files: ['//server/a.png', 'C:/a.png'] } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '2 files delivered to user.' }] },
  ]
  expect(deliveredIn(messages, PROJECT)).toEqual(['C:/a.png'])
})

test('the files a session sent are the ones its delivered calls named, newest first; a refused or unanswered call sent none', () => {
  const read = sentTranscript()
  expect(deliveredIn(read.messages, PROJECT)).toEqual([SHOT, REPORT_PATH])
  expect(deliveredIn(read.messages, PROJECT)).not.toContain(REFUSED)
  // A call still in flight has no result yet.
  const unanswered = read.messages.filter(m => !m.content.some(b => b.type === 'tool_result' && b.tool_use_id === 'toolu_send'))
  expect(deliveredIn(unanswered, PROJECT)).toEqual([])
})
