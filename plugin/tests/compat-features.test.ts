import { expect, test } from 'claude-code/testing'

import { featuresOf } from '../src/compat/features'

test('each feature starts at the first build checked to have it, and a build between two checked ones counts as the older', () => {
  const oldest = featuresOf('2.1.287')
  expect([oldest.richText, oldest.sessionInfo, oldest.promptWait, oldest.versionedStore]).toEqual([false, false, false, false])
  const middle = featuresOf('2.1.330')
  expect([middle.richText, middle.sessionInfo, middle.promptWait, middle.binaryBody]).toEqual([true, true, false, false])
  const current = featuresOf('2.1.335')
  expect([current.promptWait, current.versionedStore, current.fileBytes, current.httpOptions, current.binaryBody])
    .toEqual([true, true, true, true, true])
  expect(featuresOf('2.2.0').promptWait).toBe(true)
  // A bare phone prompt only where the mod's own hook still hears it; before, the frame marks it.
  expect([oldest.promptAsUser, middle.promptAsUser, current.promptAsUser]).toEqual([false, false, true])
  // `$.fs.rename` first came after 2.1.332: older builds write the settings in place.
  expect([oldest.fileRename, featuresOf('2.1.332').fileRename, current.fileRename]).toEqual([false, false, true])
  // A file made for one caller alone (`ifVersion` on `$.fs.write`) also first came after 2.1.332: before, the OS makes it.
  expect([oldest.fileCondition, featuresOf('2.1.332').fileCondition, current.fileCondition]).toEqual([false, false, true])
  // The permission mode is read from the engine from 2.1.335; before it, hooks alone carry it.
  expect([oldest.engineMode, featuresOf('2.1.332').engineMode, current.engineMode]).toEqual([false, false, true])
  // 2.1.339 draws a plugin's status line after its name: the text then leaves "afar" out.
  expect([current.statusNamed, featuresOf('2.1.339').statusNamed]).toEqual([false, true])
  // 2.1.339 keeps a mod's notice in the transcript without drawing it; a logged line it draws.
  expect([oldest.noticesUndrawn, current.noticesUndrawn, featuresOf('2.1.339').noticesUndrawn]).toEqual([false, false, true])
})

test('the browser tools sit in the prompt from 2.1.305, run after the permission check from 2.1.328, where the data folder and the machine are known too', () => {
  const at = (version: string) => {
    const f = featuresOf(version)
    return [f.toolDeferral, f.toolRun, f.pluginData, f.machineInfo]
  }
  expect([at('2.1.287'), at('2.1.305'), at('2.1.323'), at('2.1.328'), at('2.1.335')]).toEqual([
    [false, false, false, false], [true, false, false, false], [true, false, false, false], [true, true, true, true], [true, true, true, true],
  ])
})

test('a file is copied by the engine from 2.1.335 and read in ranges from 2.1.328; before, the OS copies and compares', () => {
  const at = (version: string) => {
    const f = featuresOf(version)
    return [f.fileCopy, f.rangedRead]
  }
  expect([at('2.1.287'), at('2.1.323'), at('2.1.328'), at('2.1.332'), at('2.1.335')])
    .toEqual([[false, false], [false, false], [false, true], [false, true], [true, true]])
})
