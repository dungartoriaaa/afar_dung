import { transcript } from './accounts-fakes'
import { transcriptMessages } from '../src/views/transcript'

// A Claude Desktop conversation in which Claude sent the person files with
// SendUserFile, as its transcript keeps the calls and their results: one
// delivered (an absolute path outside the project and one relative to it),
// then one the person refused. Neutral placeholder paths.

export const PROJECT = 'C:\\proj'
export const SHOT = 'C:/scratch/checkout.png'
export const REPORT = 'out/report.zip'
export const REFUSED = 'C:/scratch/private.png'
export const CAPTION = 'The checkout mock-up, and the report as a zip.'

const user = (uuid: string, parentUuid: string | null, content: unknown) =>
  ({ type: 'user', uuid, parentUuid, cwd: PROJECT, entrypoint: 'claude-desktop', message: { role: 'user', content } })
const reply = (uuid: string, parentUuid: string, id: string, block: object) =>
  ({ type: 'assistant', uuid, parentUuid, cwd: PROJECT, entrypoint: 'claude-desktop', message: { role: 'assistant', id, content: [block] } })

export const SENT_ENTRIES = [
  user('u1', null, 'Make a mock-up of the checkout and send it to me with the report.'),
  reply('a1', 'u1', 'm1', { type: 'tool_use', id: 'toolu_send', name: 'SendUserFile',
    input: { files: [SHOT, REPORT], caption: CAPTION, status: 'normal', display: 'render' } }),
  user('r1', 'a1', [{ type: 'tool_result', tool_use_id: 'toolu_send', content: '2 files delivered to user.' }]),
  reply('a2', 'r1', 'm2', { type: 'tool_use', id: 'toolu_refused', name: 'SendUserFile',
    input: { files: [REFUSED], status: 'normal', display: 'render' } }),
  user('r2', 'a2', [{ type: 'tool_result', tool_use_id: 'toolu_refused', content: 'The user refused to receive the file.', is_error: true }]),
  reply('a3', 'r2', 'm3', { type: 'text', text: 'Sent the mock-up and the report.' }),
]

/** The fixture as the engine reads it: rows, and the Messages API form. */
export function sentTranscript() {
  return transcriptMessages(transcript(...SENT_ENTRIES))
}
