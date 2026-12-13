// Afar's dashboard page. Every view and action goes to /api/<op>, which
// afar-core hands to the Afar mod in Claude Code. Text from the mod is put in
// with textContent only; the pairing QR is an <img> of the mod's SVG.
// The link's one-time token arrives in the fragment, which no request ever
// carries; the page trades it once for its bearer and keeps that in this
// tab's sessionStorage alone, so a reload works and no cookie exists.
'use strict'

const $ = id => document.getElementById(id)
const SESSION_KEY = 'afar-session'
let session = null
let isActive = true
let isStopped = false
/** A relay setup this page started is under way: its steps are read every two seconds. */
let isSettingUp = false
let shownSetup = ''

/** The page's bearer: traded for the link's token once, or kept from before a reload. */
async function takeSession() {
  const link = /^#t=([\w-]+)$/.exec(location.hash)
  if (!link) return sessionStorage.getItem(SESSION_KEY)
  history.replaceState(null, '', '/')
  const response = await fetch('/session', { method: 'POST', headers: { 'x-afar-open': link[1] }, cache: 'no-store' }).catch(() => undefined)
  const data = response ? await response.json().catch(() => ({})) : {}
  if (!response || !response.ok || typeof data.session !== 'string') {
    stopped(data.error)
    return null
  }
  sessionStorage.setItem(SESSION_KEY, data.session)
  return data.session
}

async function api(op, body, auto) {
  const init = { method: body === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer ' + session }, cache: 'no-store' }
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  if (auto) init.headers['x-afar-auto'] = '1'
  let response
  try {
    response = await fetch('/api/' + op, init)
  } catch {
    stopped()
    throw new Error('stopped')
  }
  const data = await response.json().catch(() => ({}))
  if (response.status === 401) { stopped(); throw new Error('stopped') }
  return { status: response.status, data }
}

function stopped(text) {
  if (isStopped) return
  isStopped = true
  const banner = $('banner')
  banner.textContent = text || 'The dashboard has stopped. Type /afar dashboard in Claude Code to open it again.'
  banner.hidden = false
  for (const button of document.querySelectorAll('button')) button.disabled = true
}

function el(tag, props, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (key === 'class') node.className = value
    // Custom properties through CSSOM: the page's CSP refuses style attributes.
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, String(v))
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  for (const child of children) if (child != null && child !== false) node.append(child)
  return node
}

function fact(label, value, note) {
  return el('div', null, el('dt', null, label), el('dd', null, value, note ? el('small', null, note) : null))
}

function ago(at) {
  if (!at) return 'never'
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return Math.round(s / 60) + ' min ago'
  if (s < 86400) return Math.round(s / 3600) + ' h ago'
  return Math.round(s / 86400) + ' d ago'
}

const KINDS = { shared: "Afar's shared relay", own: 'Your own relay', home: 'Relay on this computer', env: 'Set by AFAR_RELAY_URL', development: 'Development relay' }
const LOADS = { ok: ['Normal load', 'good'], busy: ['Busy', 'warn'], full: ['Full today', 'bad'] }
const host = url => { try { return new URL(url).host } catch { return url } }

function said(target, text, isError) {
  target.replaceChildren(el('p', { class: isError ? 'said error' : 'said' }, text))
}

/** What a finished change says in its place, then what follows it. */
const report = (target, after) => answer => {
  said(target, answer.data.text || answer.data.error || 'Done.', answer.status >= 400)
  after && after()
}

/**
 * A change the mod asks about first: its question here, then the same request
 * with the single-use id the mod gave that question, which only this page can read.
 */
async function act(op, body, target, done, cancelled) {
  const answer = await api(op, body).catch(() => undefined)
  if (!answer) return
  if (answer.status === 409 && answer.data.confirm && answer.data.confirmId) {
    const yes = el('button', { type: 'button', class: op === 'devices.revoke' || op === 'relay.off' || op === 'accounts.remove' ? 'btn danger' : 'btn' }, 'Confirm')
    const no = el('button', { type: 'button', class: 'btn quiet' }, 'Cancel')
    const ask = el('div', { class: 'ask', role: 'alertdialog' }, el('p', null, answer.data.confirm), yes, no)
    no.addEventListener('click', () => {
      target.replaceChildren()
      cancelled && cancelled()
    })
    yes.addEventListener('click', () => {
      yes.disabled = no.disabled = true
      act(op, { ...body, confirmId: answer.data.confirmId }, target, done, cancelled)
    })
    target.replaceChildren(ask)
    yes.focus()
    return
  }
  done(answer)
}

const showPairAnswer = answer => answer.status >= 400 ? said($('pair'), answer.data.error, true) : showPair(answer.data)

async function loadOverview(auto) {
  const { data } = await api('overview', undefined, auto)
  const relay = data.relay || {}
  const load = LOADS[relay.load] || [relay.load || 'Unknown', '']
  $('overview-facts').replaceChildren(
    fact('Relay', KINDS[relay.kind] || relay.kind || 'Unknown', host(relay.relayUrl || '') + ', ' + load[0].toLowerCase()),
    fact('Link', data.link === 'direct' ? 'Direct' : 'Via relay', data.directOff ? 'Direct links are off here' : null),
    fact('Phones', String(data.phones ?? 0), (data.connected ?? 0) + ' connected now'),
    fact('Keep on', data.keep && data.keep.isOn ? 'On' : 'Off', data.keep && data.keep.isOn ? (data.keep.isRunning ? 'Background Claude Code running' : 'Not running right now') : 'Reachable while a session is open'),
    fact('Sessions', String(data.sessions ?? 0), 'Open on this computer'),
    fact('Helper', data.helperVersion ? 'afar-core ' + data.helperVersion : 'Unknown'),
    fact('Chrome', data.chrome && data.chrome.connected.length ? 'Connected' : 'Not connected', data.chrome && data.chrome.connected.length ? data.chrome.connected.join(', ') : null),
  )
}

async function loadPhones(auto) {
  const { data } = await api('phones', undefined, auto)
  const list = data.phones || []
  if (!list.length) { $('phone-rows').replaceChildren(el('li', { class: 'empty' }, 'No phone is paired yet. Pair a phone to start.')); return }
  $('phone-rows').replaceChildren(...list.map(phone => el('li', { 'data-device': phone.deviceId },
    el('div', { class: 'main' }, el('div', { class: 'title' }, phone.label),
      el('div', { class: 'meta' }, 'Last seen ' + ago(phone.lastSeen) + ', paired ' + new Date(phone.addedAt).toLocaleDateString())),
    phone.isConnected ? el('span', { class: 'tag good' }, 'Connected') : el('span', { class: 'tag' }, 'Away'),
    el('button', { type: 'button', class: 'btn quiet', onclick: () => act('devices.revoke', { deviceId: phone.deviceId }, $('pair'), report($('pair'), refresh)) }, 'Remove'))))
}

/** An <img> of a QR code the mod drew as SVG. */
const qrImage = (svg, alt) => el('img', { alt, src: 'data:image/svg+xml;base64,' + btoa(svg) })

/** Copies the pairing link; where the browser will not, selects it to copy by hand. */
function copyLink(node, text, button) {
  const select = () => {
    const range = document.createRange()
    range.selectNodeContents(node)
    getSelection().removeAllRanges()
    getSelection().addRange(range)
  }
  const copied = navigator.clipboard?.writeText(text)
  if (copied) copied.then(() => { button.textContent = 'Copied' }, select)
  else select()
}

function showPair(view) {
  const box = $('pair')
  if (view.step === 'scan') {
    const img = qrImage(view.qr, 'QR code to pair a phone')
    // The QR's own link, the same one-time ticket, as plain as the code: laptops rarely scan.
    const link = el('p', { class: 'mono pair-link' }, view.url)
    const copy = el('button', { type: 'button', class: 'btn quiet', onclick: () => copyLink(link, view.url, copy) }, 'Copy')
    box.replaceChildren(el('div', { class: 'pair' }, img, el('div', null,
      el('p', { class: 'strong' }, 'Scan with your phone, or open this link on any device'),
      el('div', { class: 'field-row' }, link, copy),
      el('p', null, 'Scan this with your phone\'s camera, or open the Afar app and tap Scan code. The device then shows a 6-digit code to type here.'),
      el('p', { class: 'meta' }, 'Computer ' + view.computer + ', key ', el('span', { class: 'mono' }, view.fingerprint)),
      el('p', { class: 'meta' }, 'Good for about ' + Math.max(1, Math.round((view.expiresAt - Date.now()) / 60000)) + ' min.'))))
  } else if (view.step === 'code') {
    const input = el('input', { inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code', id: 'pair-code', 'aria-label': '6-digit code' })
    const form = el('form', { class: 'inline-form' }, el('label', { for: 'pair-code' }, view.phone + ' scanned the code. Type the 6 digits it shows.'),
      el('div', { class: 'field-row' }, input, el('button', { type: 'submit', class: 'btn' }, 'Pair')),
      view.isWrong ? el('p', { class: 'said error' }, 'That code did not match. ' + view.triesLeft + ' tries left.') : null)
    form.addEventListener('submit', event => {
      event.preventDefault()
      act('pair.code', { code: input.value.trim() }, box, showPairAnswer)
    })
    box.replaceChildren(form)
  } else if (view.step === 'done') {
    said(box, view.phone + ' is paired with this computer.')
    refresh()
  } else if (view.step === 'failed') {
    said(box, 'Afar could not show a pairing code. Try Pair a phone again.', true)
  } else if (view.step === 'starting') {
    said(box, 'Making a pairing code...')
  }
}

async function loadRelay(auto) {
  const { data } = await api('relay', undefined, auto)
  showSetup(data.setup)
  const relay = data.relay || {}
  const load = LOADS[relay.load] || [relay.load || 'Unknown', '']
  $('relay-facts').replaceChildren(
    fact('Relay', KINDS[relay.kind] || relay.kind || 'Unknown'),
    fact('Address', el('span', { class: 'mono' }, host(relay.relayUrl || ''))),
    fact('Today', el('span', { class: 'tag ' + load[1] }, load[0])),
    fact('Phone app', el('span', { class: 'mono' }, host(relay.appOrigin || ''))))
}

/** The ways the pane's first question offers, in its order and words, the first recommended. */
async function showWays() {
  const box = $('relay-ways')
  said(box, 'Looking at what this computer can run...')
  const answer = await api('relay.ways').catch(() => undefined)
  if (!answer) return
  if (answer.status >= 400) return said(box, answer.data.error || 'Afar could not list the ways.', true)
  const pick = way => act('relay.pick', { way }, $('relay-ask'), done => {
    report($('relay-ask'))(done)
    if (done.status < 400) {
      box.replaceChildren()
      loadRelay()
    }
  })
  const rows = (answer.data.ways || []).map(row => {
    const main = el('div', { class: 'main' },
      el('div', { class: 'title' }, row.label, row.isRecommended ? el('span', { class: 'tag good' }, 'Recommended') : null),
      el('div', { class: 'meta' }, row.line))
    if (!row.isAddress) {
      return el('li', null, main, el('button', { type: 'button', class: row.isRecommended ? 'btn' : 'btn quiet', onclick: () => pick(row.way) }, 'Choose'))
    }
    const input = el('input', { type: 'url', placeholder: 'https://relay.example.com', 'aria-label': 'Relay address', autocomplete: 'off', maxlength: '300' })
    const form = el('form', { class: 'field-row' }, input, el('button', { type: 'submit', class: 'btn quiet' }, 'Use'))
    form.addEventListener('submit', event => {
      event.preventDefault()
      if (input.value.trim()) pick(input.value.trim())
    })
    main.append(form)
    return el('li', { class: 'tall' }, main)
  })
  box.replaceChildren(el('div', { class: 'panel' },
    el('div', { class: 'panel-head' }, el('p', { class: 'panel-title' }, 'How should your phone reach this computer?'),
      el('button', { type: 'button', class: 'btn link', onclick: () => box.replaceChildren() }, 'Close')),
    el('ul', { class: 'rows' }, ...rows),
    el('p', { class: 'hint' }, 'You can switch any time here or with /afar relay. Your phones follow, no new scan.')))
}

/** The question a setup asks: its options as buttons, or words typed under Other, sent with the question's single-use id. */
function questionForm(question) {
  const other = el('input', { 'aria-label': 'Other answer', placeholder: 'Or type an answer', maxlength: '300', autocomplete: 'off' })
  const form = el('form', { class: 'question' }, el('p', null, question.text))
  const send = text => {
    for (const control of form.querySelectorAll('button, input')) control.disabled = true
    api('relay.answer', { answer: text, confirmId: question.confirmId }).then(answer => {
      if (answer.status >= 400) said($('relay-ask'), answer.data.error, true)
      loadRelay()
    }, () => {})
  }
  form.append(el('div', { class: 'actions wrap' }, ...question.options.map(option =>
    el('button', { type: 'button', class: 'btn quiet', onclick: () => send(option) }, option))),
  el('div', { class: 'field-row' }, other, el('button', { type: 'submit', class: 'btn quiet' }, 'Send')))
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (other.value.trim()) send(other.value.trim())
  })
  return form
}

/** The setup this page started: its step, the page it needs as a link and a QR, its question, its way out, or what it did. */
function showSetup(setup) {
  const box = $('relay-setup')
  isSettingUp = Boolean(setup && !setup.isDone && !setup.isElsewhere)
  // Drawn again only when it changed, so an answer being typed survives the next read.
  const seen = JSON.stringify(setup || null)
  if (seen === shownSetup) return
  shownSetup = seen
  if (!setup) return box.replaceChildren()
  if (setup.isElsewhere) return said(box, 'A relay setup is under way in Claude Code. Answer it there.')
  const parts = [el('p', { class: 'panel-title' }, setup.label)]
  if (setup.isDone) {
    parts.push(el('p', { class: setup.isError ? 'said error' : 'said' }, setup.text))
    if (setup.isError) parts.push(el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn quiet', onclick: showWays }, 'Choose another way')))
    return box.replaceChildren(el('div', { class: 'panel' }, ...parts))
  }
  parts.push(el('p', { class: 'step', role: 'status' }, el('span', { class: 'pulse', 'aria-hidden': 'true' }), setup.step))
  if (setup.link) {
    parts.push(el('div', { class: 'pair' }, qrImage(setup.qr, 'QR code of the page to open'), el('div', null,
      el('p', null, 'Open this page to go on, here or on your phone. Afar goes on by itself once it is done.'),
      el('a', { href: setup.link, target: '_blank', rel: 'noopener noreferrer', class: 'mono' }, setup.link))))
  }
  if (setup.question) parts.push(questionForm(setup.question))
  parts.push(el('p', { class: 'hint' }, 'Your phone\'s QR code shows in Phones once this is done.'),
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn quiet', onclick: () => act('relay.leave', {}, $('relay-ask'), report($('relay-ask'), loadRelay)) }, setup.escape)))
  box.replaceChildren(el('div', { class: 'panel' }, ...parts))
}

// Accounts: a card per sign-in (Claude Desktop's read only), the account new
// sessions from phones use, and Move sessions, which the mod runs three at a time.
let board = { accounts: [] }
let movable = []
let moveRows = []
let isMoving = false
const picked = new Set()
const DESKTOP = 'desktop'

const SVG = 'http://www.w3.org/2000/svg'
const GLYPHS = {
  desktop: [['rect', { x: 2.5, y: 3.5, width: 15, height: 10.5, rx: 2 }], ['path', { d: 'M7 17h6M10 14v3' }]],
  terminal: [['rect', { x: 2.5, y: 3.5, width: 15, height: 13, rx: 2 }], ['path', { d: 'M6.5 8.5 9 10.5l-2.5 2M11 12.5h3' }]],
  add: [['path', { d: 'M10 5v10M5 10h10' }]],
}
/** A small drawn mark: the kind of sign-in, made of plain SVG shapes. */
function glyph(kind, isOn) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 20 20')
  svg.setAttribute('aria-hidden', 'true')
  for (const [tag, attrs] of GLYPHS[kind]) {
    const shape = document.createElementNS(SVG, tag)
    for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, value)
    svg.append(shape)
  }
  return el('span', { class: isOn ? 'glyph on' : 'glyph' }, svg)
}

const plural = (n, one, many) => n === 1 ? '1 ' + one : n + ' ' + many
const accountName = id => id === DESKTOP ? 'Claude Desktop' : (board.accounts.find(a => a.id === id) || {}).label || 'Another account'
const signedIn = () => board.accounts.filter(a => !a.isWaiting)
const liveIds = () => new Set([...(board.desktop ? board.desktop.live : []), ...board.accounts.flatMap(a => a.live)].map(l => l.sessionId))

/** The sessions live on a card now: how many, and the first few by title. */
function liveList(live) {
  const shown = live.slice(0, 3).map(l => el('span', { class: 'item' }, l.title || 'Untitled session'))
  const more = live.length > 3 ? el('span', { class: 'item' }, 'and ' + (live.length - 3) + ' more') : null
  return el('div', { class: 'card-live' },
    el('p', null, el('span', { class: live.length ? 'dot on' : 'dot', 'aria-hidden': 'true' }),
      el('span', { class: live.length ? 'count' : '' }, live.length ? plural(live.length, 'live session', 'live sessions') : 'No live sessions')),
    ...shown, more)
}

function desktopCard(desktop, i) {
  return el('article', { class: 'card', vars: { '--i': i }, 'data-account': DESKTOP },
    el('div', { class: 'card-top' }, glyph('desktop', desktop.live.length > 0),
      el('div', { class: 'who' }, el('p', { class: 'card-name' }, 'Claude Desktop'), el('p', { class: 'card-kind' }, 'Its own sign-in')),
      el('span', { class: 'badge' }, 'Read only')),
    el('div', { class: 'card-who' },
      el('p', { class: desktop.email ? 'card-email' : 'card-email none' }, desktop.email || 'Account not reported'),
      el('p', { class: 'card-sub' }, 'Desktop switches accounts in Desktop itself.')),
    liveList(desktop.live),
    el('div', { class: 'card-actions' },
      el('button', { type: 'button', class: 'btn quiet', onclick: () => pickFrom(DESKTOP) }, 'Move its sessions')))
}

function accountCard(account, i) {
  const badge = account.isWaiting ? el('span', { class: 'badge warn' }, el('span', { class: 'pulse', 'aria-hidden': 'true' }), 'Waiting for sign-in')
    : account.isPreferred ? el('span', { class: 'badge good' }, 'New sessions') : null
  const primary = account.isWaiting
    ? el('button', { type: 'button', class: 'btn', onclick: () => act('accounts.switch', { accountId: account.id }, $('accounts-ask'), report($('accounts-ask'), loadBoard)) }, 'Open sign-in')
    : el('button', { type: 'button', class: 'btn quiet', onclick: () => moveHere(account.id) }, 'Move sessions here')
  const remove = account.isDefault || account.isCurrent ? null
    : el('button', { type: 'button', class: 'btn subtle', onclick: () => act('accounts.remove', { accountId: account.id }, $('accounts-ask'), report($('accounts-ask'), loadAccounts)) }, 'Remove')
  return el('article', { class: 'card', vars: { '--i': i }, 'data-account': account.id },
    el('div', { class: 'card-top' }, glyph('terminal', account.live.length > 0),
      el('div', { class: 'who' }, el('p', { class: 'card-name' }, account.label), el('p', { class: 'card-kind' }, account.isDefault ? 'Terminal, default' : 'Terminal profile')),
      badge),
    el('div', { class: 'card-who' },
      el('p', { class: account.email ? 'card-email' : 'card-email none' }, account.email || 'Sign in with /login in the terminal Afar opened.'),
      account.organization ? el('p', { class: 'card-sub' }, account.organization) : null,
      el('p', { class: 'card-sub mono' }, account.folder)),
    liveList(account.live),
    el('div', { class: 'card-actions' }, primary, remove))
}

function addCard(i) {
  const input = el('input', { id: 'account-label', maxlength: '32', autocomplete: 'off', placeholder: 'Name, like Work', 'aria-label': 'Account name' })
  const form = el('form', null, el('div', { class: 'field-row' }, input, el('button', { type: 'submit', class: 'btn' }, 'Add')))
  form.addEventListener('submit', event => {
    event.preventDefault()
    const label = input.value.trim()
    if (!label) return input.focus()
    const ask = $('accounts-ask')
    act('accounts.add', { label }, ask, answer => { report(ask)(answer); loadBoard() })
  })
  return el('article', { class: 'card add', vars: { '--i': i } },
    el('div', { class: 'card-top' }, glyph('add'),
      el('div', { class: 'who' }, el('p', { class: 'card-name' }, 'Add account'),
        el('p', { class: 'card-kind' }, 'Afar makes a profile folder and opens Claude Code in a terminal, where you sign in with /login yourself.'))),
    form)
}

/** New sessions use: the signed-in terminal accounts, the one set marked; going back if its question is cancelled. */
function showPrefer() {
  const choices = signedIn()
  $('prefer').hidden = choices.length < 2
  const select = $('prefer-select')
  if (document.activeElement === select) return
  const current = (choices.find(a => a.isPreferred) || choices[0] || {}).id
  select.replaceChildren(...choices.map(a => el('option', { value: a.id }, a.label + (a.email ? ' (' + a.email + ')' : ''))))
  if (current) select.value = current
}

let shownBoard = ''
async function loadBoard(auto) {
  const { data } = await api('accounts.board', undefined, auto)
  board = { accounts: data.accounts || [], ...(data.desktop && { desktop: data.desktop }) }
  // Typing a name in Add account survives the refresh.
  const typing = document.activeElement && document.activeElement.id === 'account-label' ? document.activeElement.value : null
  // Drawn again only when a card changed; they rise in once, on the first draw.
  const seen = JSON.stringify(board)
  if (seen !== shownBoard) {
    const isFirst = !shownBoard
    shownBoard = seen
    const cards = [...(board.desktop ? [desktopCard(board.desktop, 0)] : []), ...board.accounts.map((a, i) => accountCard(a, i + 1))]
    cards.push(addCard(cards.length))
    $('account-cards').replaceChildren(...cards)
    $('account-cards').classList.toggle('drawn', !isFirst)
    if (typing !== null) { const input = $('account-label'); input.value = typing; input.focus() }
  }
  showPrefer()
  showTargets()
  showMovable()
}

async function loadMovable(auto) {
  const { data } = await api('accounts.movable', undefined, auto)
  movable = data.sessions || []
  showProjects()
  showMovable()
}

const loadAccounts = auto => Promise.all([loadBoard(auto), loadMovable(auto)])

/** The accounts a session can move to; the one new sessions use until the person picks another. */
function showTargets() {
  const select = $('mover-target')
  const was = select.value
  const choices = signedIn()
  select.replaceChildren(...choices.map(a => el('option', { value: a.id }, a.label + (a.email ? ' (' + a.email + ')' : ''))))
  const keep = choices.some(a => a.id === was) ? was : (choices.find(a => a.isPreferred) || choices[0] || {}).id
  if (keep) select.value = keep
}

function showProjects() {
  const select = $('mover-project')
  const was = select.value
  const folders = [...new Set(movable.map(s => s.folder).filter(Boolean))].sort()
  select.replaceChildren(el('option', { value: '' }, 'All projects'), ...folders.map(f => el('option', { value: f }, f)))
  select.value = folders.includes(was) ? was : ''
}

const STEPS = { queued: 'Queued', copying: 'Copying', opening: 'Opening a terminal', starting: 'Starting', stopping: 'Ending the old one', done: 'Moved', failed: 'Not moved' }

/** A row's progress while it moves, and what it came to. */
function progressOf(row) {
  if (row.step === 'done') return el('span', { class: row.isWarning ? 'badge warn' : 'badge good' }, row.isWarning ? 'Check' : 'Moved')
  if (row.step === 'failed') return el('span', { class: 'badge bad' }, 'Not moved')
  if (row.step === 'queued') return el('span', { class: 'badge' }, 'Queued')
  return el('span', { class: 'badge good' }, el('span', { class: 'pulse', 'aria-hidden': 'true' }), STEPS[row.step] || row.step)
}

function shownSessions() {
  const project = $('mover-project').value
  const live = liveIds()
  return movable.filter(s => !project || s.folder === project)
    .map(s => ({ ...s, isLive: live.has(s.sessionId) }))
    .sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.usedAt - a.usedAt)
}

let shownMovable = ''
function showMovable() {
  const target = $('mover-target').value
  const rows = shownSessions()
  const progress = new Map(moveRows.map(r => [r.sessionId, r]))
  for (const id of [...picked]) if (!movable.some(s => s.sessionId === id && s.from !== target)) picked.delete(id)
  // Drawn again only when something shown changed, so a refresh never takes the focus from a row.
  const seen = JSON.stringify([target, rows, moveRows, [...picked], isMoving, board.accounts.map(a => a.label)])
  if (seen === shownMovable) return showPicked()
  shownMovable = seen
  if (!rows.length) {
    $('mover-list').replaceChildren(el('li', { class: 'empty' }, movable.length ? 'No session in this project.' : 'No session to move yet.'))
  } else {
    $('mover-list').replaceChildren(...rows.map(s => {
      const moving = progress.get(s.sessionId)
      const isHere = s.from === target
      const box = el('input', { type: 'checkbox', 'aria-label': 'Move ' + (s.title || 'Untitled session') })
      box.checked = picked.has(s.sessionId)
      box.disabled = isHere || isMoving && moving && !['done', 'failed'].includes(moving.step)
      box.addEventListener('change', () => { box.checked ? picked.add(s.sessionId) : picked.delete(s.sessionId); showPicked() })
      const meta = [s.folder, isHere ? 'Already on ' + accountName(s.from) : accountName(s.from), s.isLive ? 'live now' : 'closed, used ' + ago(s.usedAt)]
      const result = moving && moving.text
        ? el('div', { class: 'result' + (moving.step === 'failed' ? ' error' : moving.isWarning ? ' warn' : '') }, moving.text) : null
      return el('li', { class: isHere ? 'off' : '', 'data-session': s.sessionId }, box,
        el('div', { class: 'main' }, el('div', { class: 'title' }, s.title || 'Untitled session'), el('div', { class: 'meta' }, meta.filter(Boolean).join(' · ')), result),
        moving ? progressOf(moving) : s.isLive ? el('span', { class: 'badge good' }, 'Live') : null)
    }))
  }
  showPicked()
}

function showPicked() {
  const target = $('mover-target').value
  const open = shownSessions().filter(s => s.from !== target)
  const all = $('mover-all')
  all.checked = open.length > 0 && open.every(s => picked.has(s.sessionId))
  all.indeterminate = !all.checked && open.some(s => picked.has(s.sessionId))
  all.disabled = !open.length
  $('mover-all-label').textContent = picked.size ? plural(picked.size, 'session picked', 'sessions picked') : 'Select all'
  const go = $('mover-go')
  go.disabled = !picked.size || !target || isStopped
  go.textContent = picked.size ? 'Move ' + plural(picked.size, 'session', 'sessions') : 'Move'
}

/** A card's Move sessions here: that account as the target, the list in view. */
function moveHere(id) {
  $('mover-target').value = id
  showMovable()
  $('mover').scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** Desktop's Move its sessions: every one of its sessions picked. */
function pickFrom(id) {
  $('mover-project').value = ''
  for (const s of movable) if (s.from === id) picked.add(s.sessionId)
  showMovable()
  $('mover').scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function startMove() {
  const ask = $('mover-ask')
  const body = { sessionIds: [...picked], accountId: $('mover-target').value, stopOld: $('mover-stop').checked }
  act('accounts.move', body, ask, answer => {
    if (answer.status >= 400) return said(ask, answer.data.error || 'Afar could not move them.', true)
    ask.replaceChildren()
    picked.clear()
    followMoves()
  })
}

/** The moves' rows, read every second while any runs; the cards and the list read again once all are done. */
async function followMoves() {
  const answer = await api('accounts.moves', undefined, true).catch(() => undefined)
  if (!answer || answer.status >= 400) return
  moveRows = answer.data.rows || []
  const wasMoving = isMoving
  isMoving = Boolean(answer.data.isBusy)
  showMovable()
  if (isMoving) setTimeout(followMoves, 1000)
  else if (wasMoving) loadAccounts(true).catch(() => {})
}

const STATES = { working: ['Working', 'good'], waiting: ['Needs you', 'warn'], idle: ['Idle', ''], ended: ['Ended', ''] }
async function loadSessions(auto) {
  const { data } = await api('sessions', undefined, auto)
  const list = data.sessions || []
  if (!list.length) { $('session-rows').replaceChildren(el('li', { class: 'empty' }, 'No Afar session is open on this computer.')); return }
  $('session-rows').replaceChildren(...list.map(s => {
    const state = STATES[s.status] || [s.status, '']
    return el('li', null, el('div', { class: 'main' }, el('div', { class: 'title' }, s.title || 'Untitled session'),
      el('div', { class: 'meta mono' }, s.folder || s.sessionId)), el('span', { class: 'tag ' + state[1] }, state[0]))
  }))
}

async function loadChrome(auto) {
  const { data } = await api('chrome', undefined, auto)
  const chrome = data.chrome || { connected: [], away: [] }
  const profiles = data.profiles || []
  $('chrome-facts').replaceChildren(
    fact('Link', chrome.connected.length ? 'Working' : 'Not connected', chrome.problem || (chrome.connected.length ? null : 'Type /afar chrome connect in Claude Code to connect.')),
    fact('Profiles', chrome.connected.length + ' connected', chrome.away.length ? chrome.away.join(', ') + ' not connected now' : 'None away'))
  $('chrome-profiles').replaceChildren(...profiles.flatMap(p => {
    const state = p.devtools === true ? 'On' : p.devtools === false ? 'Off' : 'Unknown'
    const row = el('li', null,
      el('div', { class: 'main' }, el('div', { class: 'title' }, p.name), el('div', { class: 'meta' }, p.isConnected ? 'Link answering now' : 'Link not answering')),
      p.isConnected ? el('span', { class: 'tag good' }, 'Connected') : el('span', { class: 'tag' }, 'Away'),
      el('span', { class: 'devtools' }, el('span', { class: 'devtools-label' }, 'Full DevTools access'),
        el('span', { class: 'switch' + (p.devtools === true ? ' on' : ''), role: 'switch', 'aria-checked': String(p.devtools === true), 'aria-disabled': 'true', 'aria-label': 'Full DevTools access ' + state.toLowerCase() }),
        el('span', { class: 'devtools-state' }, state)))
    return p.careful ? [row, carefulRow(p)] : [row]
  }))
  $('chrome-hint').textContent = profiles.length ? data.devtoolsPlace || '' : ''
}

const KIND_WORDS = { send: 'Sending', delete: 'Deleting', share: 'Sharing', submit: 'Submitting forms' }

/** Careful mode for one profile, switched here, and what it always allows, each with Forget. */
function carefulRow(p) {
  const careful = p.careful
  const target = el('div', { class: 'said' })
  const toggle = el('button', { type: 'button', class: 'btn quiet' }, careful.on ? 'Turn off' : 'Turn on')
  toggle.addEventListener('click', () => act('chrome.careful', { id: p.id, on: !careful.on }, target, report(target, refresh)))
  const forget = (body, name) => {
    const button = el('button', { type: 'button', class: 'btn quiet' }, 'Forget')
    button.setAttribute('aria-label', 'Forget ' + name)
    button.addEventListener('click', () => act('chrome.forget', { id: p.id, ...body }, target, report(target, refresh)))
    return el('li', null, el('div', { class: 'main' }, el('div', { class: 'title' }, name)), button)
  }
  const remembered = [
    ...careful.sites.map(site => forget({ site }, site)),
    ...careful.actions.map(a => forget({ kind: a.kind, host: a.host }, (KIND_WORDS[a.kind] || a.kind) + ' on ' + a.host)),
  ]
  return el('li', { class: 'careful' },
    el('div', { class: 'main' },
      el('div', { class: 'title' }, 'Careful mode: ' + (careful.on ? 'on' : 'off')),
      el('div', { class: 'meta' }, careful.on
        ? 'Afar asks before Claude uses a new site or clicks something that pays, sends, deletes or submits.'
        : 'Claude decides on its own. Afar never types into password, code or card fields.'),
      remembered.length ? el('ul', { class: 'rows' }, ...remembered) : null,
      target),
    toggle)
}

async function loadLog(auto) {
  const { data } = await api('log', undefined, auto)
  const lines = (data.lines || []).slice().reverse()
  if (!lines.length) { $('log-lines').replaceChildren(el('li', null, el('time', null, ''), 'Nothing yet.')); return }
  $('log-lines').replaceChildren(...lines.map(line => el('li', null,
    el('time', null, new Date(line.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })), line.text)))
}

async function refresh(auto) {
  if (isStopped) return
  await Promise.allSettled([loadOverview(auto), loadPhones(auto), loadRelay(auto), loadBoard(auto), loadSessions(auto), loadChrome(auto), loadLog(auto)])
}

$('pair-start').addEventListener('click', () => act('pair.start', {}, $('pair'), showPairAnswer))
$('relay-change').addEventListener('click', showWays)
$('relay-off').addEventListener('click', () => act('relay.off', {}, $('relay-ask'), report($('relay-ask'), refresh)))
$('prefer-select').addEventListener('change', event => {
  const ask = $('prefer-ask')
  act('accounts.prefer', { accountId: event.target.value }, ask, answer => { report(ask)(answer); loadBoard() }, () => { event.target.blur(); showPrefer() })
})
$('mover-project').addEventListener('change', showMovable)
$('mover-target').addEventListener('change', showMovable)
$('mover-all').addEventListener('change', event => {
  const target = $('mover-target').value
  for (const s of shownSessions()) if (s.from !== target) event.target.checked ? picked.add(s.sessionId) : picked.delete(s.sessionId)
  showMovable()
})
$('mover-go').addEventListener('click', startMove)

// Section links follow the scroll.
const links = [...document.querySelectorAll('.side a')]
// The section across the line a quarter down the window, so a tall one stays marked while it scrolls past.
const watcher = new IntersectionObserver(() => {
  const line = innerHeight * 0.25
  const here = [...document.querySelectorAll('main section')].find(section => {
    const box = section.getBoundingClientRect()
    return box.top <= line && box.bottom > line
  })
  if (here) for (const a of links) a.classList.toggle('on', a.getAttribute('href') === '#' + here.id)
}, { rootMargin: '-20% 0px -70% 0px' })
for (const section of document.querySelectorAll('main section')) watcher.observe(section)

// The helper stops on 15 idle minutes, a closed page, or no word for 90 s.
for (const kind of ['pointerdown', 'keydown', 'wheel']) addEventListener(kind, () => { isActive = true }, { passive: true })

takeSession().then(taken => {
  session = taken
  if (!session) return stopped()
  setInterval(() => {
    if (isStopped) return
    api('alive', { active: isActive }).catch(() => {})
    isActive = false
  }, 20_000)
  setInterval(() => { if (document.visibilityState === 'visible') refresh(true) }, 10_000)
  // A setup under way moves on by itself (a sign-in finished in the browser): its steps are read more often.
  setInterval(() => { if (isSettingUp && !isStopped && document.visibilityState === 'visible') loadRelay(true).catch(() => {}) }, 2_000)
  addEventListener('pagehide', () => {
    fetch('/api/bye', { method: 'POST', keepalive: true, headers: { authorization: 'Bearer ' + session, 'content-type': 'application/json' }, body: '{}' }).catch(() => {})
  })
  // A new account's card turns from Waiting for sign-in into its email soon after the person signs in.
  setInterval(() => {
    if (!isStopped && document.visibilityState === 'visible' && board.accounts.some(a => a.isWaiting)) loadBoard(true).catch(() => {})
  }, 3_000)
  refresh()
  loadMovable().catch(() => {})
  followMoves()
})
