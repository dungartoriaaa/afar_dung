import { expect, test } from 'claude-code/testing'
import { discoverProfiles, INFO_MS, parseRecord, surveyProfiles } from '../src/browser/discovery'
import { chooseProfile, choiceLabels } from '../src/browser/profile'
import { isLocalPort, registrableDomain, siteOf } from '../src/browser/sites'
import { CHROME_DIR, discoveryFile, fakeComputer, fakeHost, idOf } from './browser-fakes'

test('discovery keeps the profiles whose host answers and removes files left by hosts that are gone', async () => {
  const work = fakeHost(5001, 'Work', { email: 'me@example.com', profileColor: '#4462ff' })
  const gone = fakeHost(5002, 'Old', { isAlive: false })
  const moved = fakeHost(5003, 'Moved')
  const { $, files } = fakeComputer({ hosts: [work, gone, moved] })
  // Another host took the port: it refuses this file's token.
  moved.token = 'token-someone-else-0123456789'
  // Half written, another version, and names no host writes: left alone, not removed.
  const half = `${CHROME_DIR}\\${idOf(9001)}.json`
  const future = `${CHROME_DIR}\\${idOf(9002)}.json`
  files.set(half, '{"v":1,"instanceId":')
  files.set(future, JSON.stringify({ v: 2, instanceId: idOf(9002), port: 1, token: 'token-0123456789abcdef' }))
  files.set(`${CHROME_DIR}\\short.json`, JSON.stringify({ v: 1, instanceId: 'short', port: 5001, token: 'token-5001-0123456789abcdef' }))
  files.set(`${CHROME_DIR}\\notes.txt`, 'hello')

  const found = await discoverProfiles($)
  expect(found.map(p => [p.profileName, p.email, p.profileColor, p.port])).toEqual([['Work', 'me@example.com', '#4462ff', 5001]])
  expect([...files.keys()].filter(path => path.startsWith(CHROME_DIR)).sort()).toEqual([
    `${CHROME_DIR}\\${idOf(5001)}.json`, half, future, `${CHROME_DIR}\\notes.txt`, `${CHROME_DIR}\\short.json`,
  ])
})

test('a host that only ran out of time keeps its file, and a host that fails at once loses it', async () => {
  const slow = fakeHost(5004, 'Slow', { isSlow: true })
  const { $, files } = fakeComputer({ hosts: [slow] })
  let now = 0
  // Each look at the clock is a full wait later: the failure came when the wait ran out.
  expect(await discoverProfiles($, () => (now += INFO_MS))).toEqual([])
  expect(files.has(`${CHROME_DIR}\\${idOf(5004)}.json`)).toBe(true)
  // A status check lists it, as not connected.
  expect((await surveyProfiles($, () => (now += INFO_MS))).map(seen => [seen.profile.profileName, seen.isConnected])).toEqual([['Slow', false]])
  // The same failure straight away: nothing listens there.
  expect(await discoverProfiles($, () => 0)).toEqual([])
  expect(files.has(`${CHROME_DIR}\\${idOf(5004)}.json`)).toBe(false)
})

test('a status check lists a profile whose extension went away as not connected, and one instance once, a connected host first', async () => {
  const work = fakeHost(5001, 'Work')
  const away = fakeHost(5002, 'Away', { isExtensionGone: true })
  // The same profile's older host, still answering after its extension went away.
  const older = fakeHost(4999, 'Work', { isExtensionGone: true })
  const { $, files } = fakeComputer({ hosts: [work, away, older] })
  older.instanceId = work.instanceId
  files.set(`${CHROME_DIR}\\${idOf(4999)}.json`, discoveryFile(older))
  const seen = await surveyProfiles($)
  expect(seen.map(entry => [entry.profile.profileName, entry.profile.port, entry.isConnected])).toEqual([['Work', 5001, true], ['Away', 5002, false]])
  expect((await discoverProfiles($)).map(profile => profile.profileName)).toEqual(['Work'])
  expect(files.has(`${CHROME_DIR}\\${idOf(5002)}.json`)).toBe(true)
})

test('a discovery record needs a version, an instance, a port and a token', () => {
  const good = { v: 1, instanceId: idOf(5000), port: 5000, token: 'token-0123456789abcdef', profileName: 'Work', startedAt: 7 }
  expect(parseRecord(JSON.stringify(good), 'f')?.profileName).toBe('Work')
  // A colour only in Chrome's own form.
  expect(parseRecord(JSON.stringify({ ...good, profileColor: '#A1b2C3' }), 'f')?.profileColor).toBe('#A1b2C3')
  expect(parseRecord(JSON.stringify({ ...good, profileColor: 'red' }), 'f')?.profileColor).toBeUndefined()
  expect(parseRecord(JSON.stringify({ ...good, instanceId: 'a/../b-0123456789' }), 'f')).toBeUndefined()
  expect(parseRecord(JSON.stringify({ ...good, port: 70000 }), 'f')).toBeUndefined()
  expect(parseRecord(JSON.stringify({ ...good, token: 'short' }), 'f')).toBeUndefined()
  expect(parseRecord(JSON.stringify({ ...good, instanceId: '' }), 'f')).toBeUndefined()
})

test('the one connected profile is used with no question: there is nothing to choose', async () => {
  const work = fakeHost(5001, 'Work')
  const pc = fakeComputer({ hosts: [work], answers: [] })
  const picked = await chooseProfile(pc.$)
  expect(pc.asked).toEqual([])
  expect(picked.profile?.instanceId).toBe(idOf(5001))
})

test('of several profiles, the one whose tab the person switched to last is used with no question, and Claude is told how to switch', async () => {
  const pc = fakeComputer({ hosts: [
    fakeHost(5001, 'Work', { email: 'me@work.example', tabs: [{ tabId: 1, title: 'Mail', lastAccessed: 3_000 }, { tabId: 2, title: 'Docs', lastAccessed: 9_000 }] }),
    fakeHost(5002, 'Personal', { tabs: [{ tabId: 1, title: 'News', lastAccessed: 5_000 }] }),
  ], answers: [] })
  const picked = await chooseProfile(pc.$)
  expect(pc.asked).toEqual([])
  expect(picked.profile?.profileName).toBe('Work')
  expect(picked.text).toBe('Using Chrome profile Work, the one the person used most recently. Also connected: Personal. ' +
    'Tell the person which profile you used; to use another they can say "use my Personal profile", and you pass it as profile.')
})

test('extensions that do not say when a tab was used: the newest host is used, still with no question', async () => {
  const pc = fakeComputer({ hosts: [fakeHost(5001, 'Work'), fakeHost(5002, 'Personal')], answers: [] })
  const picked = await chooseProfile(pc.$)
  expect(pc.asked).toEqual([])
  expect(picked.profile?.profileName).toBe('Personal')
  expect(picked.text).toContain('Using Chrome profile Personal, the one opened most recently. Also connected: Work.')
  // One profile that says beats the newest that does not.
  const older = fakeComputer({ hosts: [fakeHost(5001, 'Work', { tabs: [{ tabId: 1, title: 'A', lastAccessed: 7 }] }), fakeHost(5002, 'Personal')], answers: [] })
  expect((await chooseProfile(older.$)).profile?.profileName).toBe('Work')
})

test('the default kept on this computer comes before the most recent profile', async () => {
  const pc = fakeComputer({ hosts: [fakeHost(5001, 'Work'), fakeHost(5002, 'Personal', { tabs: [{ tabId: 1, title: 'A', lastAccessed: 7 }] })], answers: [] })
  await pc.$.store.set('chrome.lastProfile', idOf(5001))
  const picked = await chooseProfile(pc.$)
  expect(picked.profile?.profileName).toBe('Work')
  expect(picked.text).toContain('the default kept on this computer')
  expect(pc.asked).toEqual([])
})

test('with no profile connected Claude gets setup guidance and nobody is asked', async () => {
  const none = fakeComputer()
  const result = await chooseProfile(none.$)
  expect([result.profile, none.asked.length]).toEqual([undefined, 0])
  expect(result.text).toContain('call browser_connect')
})

test('profiles with the same name are told apart', () => {
  const base = { port: 1, token: 't', browser: 'chrome', startedAt: 0, file: 'f' }
  expect(choiceLabels([
    { ...base, instanceId: 'a', profileName: 'Person 1', email: 'a@example.com' },
    { ...base, instanceId: 'b', profileName: 'Person 1', browser: 'edge', profileDir: 'Default' },
    { ...base, instanceId: 'c', profileName: 'Work' },
  ])).toEqual(['Person 1 (a@example.com)', 'Person 1 (edge Default)', 'Work'])
})

test('a site is its registrable domain, with common two-part suffixes, and every loopback address is one site', () => {
  expect(registrableDomain('mail.google.com')).toBe('google.com')
  expect(registrableDomain('shop.example.co.uk')).toBe('example.co.uk')
  expect(registrableDomain('tin.vnexpress.com.vn')).toBe('vnexpress.com.vn')
  expect(registrableDomain('www.example.com.au')).toBe('example.com.au')
  expect(registrableDomain('example.com')).toBe('example.com')
  expect(registrableDomain('192.168.1.5')).toBe('192.168.1.5')
  expect([siteOf('http://localhost:3000/a')?.site, siteOf('http://127.0.0.1:8080')?.site, siteOf('http://app.localhost')?.site])
    .toEqual(['localhost', 'localhost', 'localhost'])
  expect(siteOf('file:///etc/passwd')).toBeUndefined()
  expect(siteOf('chrome://settings')).toBeUndefined()
  expect(siteOf('https://Mail.Google.com./inbox')).toEqual({ host: 'mail.google.com', site: 'google.com' })
})

test('the dashboard port is matched under every loopback name and nowhere else', () => {
  for (const url of ['http://127.0.0.1:4321/', 'http://localhost:4321/#phones', 'http://[::1]:4321/api/x', 'http://127.0.0.2:4321']) {
    expect(isLocalPort(url, 4321)).toBe(true)
  }
  for (const url of ['http://127.0.0.1:4322/', 'http://example.com:4321/', 'http://127.0.0.1/', 'file:///x', 'chrome://settings']) {
    expect(isLocalPort(url, 4321)).toBe(false)
  }
  expect(isLocalPort('http://127.0.0.1:80/', undefined)).toBe(false)
  expect(isLocalPort('http://localhost/', 80)).toBe(true)
})
