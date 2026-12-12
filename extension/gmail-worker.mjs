import {demoFeed, gmailBase, hasGmailOAuth, mailAddress, oauthRow, visibleSnapshot} from './gmail-data.mjs'

const alarmName = 'chust-gmail-refresh'
const defaults = {mailAccount:0, demo:false, mailInterval:5, mailNotify:'vip'}
const preferences = () => chrome.storage.local.get(defaults)
const activeMode = prefs => prefs.demo ? 'demo' : hasGmailOAuth() ? 'oauth' : 'atom'
const slotKey = prefs => activeMode(prefs) + ':' + prefs.mailAccount
const validSlot = account => Number.isInteger(account) && account >= 0 && account <= 9
const emptyRules = () => ({hidden:[], vip:[], ignored:[]})
const fail = (kind, status) => Object.assign(new Error(kind), {kind, status})

let epoch = 0
let pending
let updates = Promise.resolve()
// Only short state updates enter this queue. A slow fetch never blocks a new account.
function transaction(operation) {
  const run = updates.then(operation)
  updates = run.catch(() => {})
  return run
}

async function fetchChecked(url, options) {
  let response
  try { response = await fetch(url, options) }
  catch { throw fail('network') }
  if (response.type === 'opaqueredirect' || [401,403].includes(response.status)) throw fail('auth', response.status)
  if (!response.ok) throw fail('http', response.status)
  return response
}

let parserQueue = Promise.resolve()
function parseFeed(xml, account) {
  const operation = parserQueue.then(async () => {
    const path = 'gmail-parser.html'
    const contexts = await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'], documentUrls:[chrome.runtime.getURL(path)]})
    if (!contexts.length) await chrome.offscreen.createDocument({url:path, reasons:['DOM_PARSER'], justification:'Gmail Atom 받은편지함 응답을 XML로 읽습니다.'})
    try {
      const response = await chrome.runtime.sendMessage({type:'parseGmailAtom', xml, account})
      if (!response?.data) throw fail('invalid')
      return response.data
    } finally { await chrome.offscreen.closeDocument() }
  })
  parserQueue = operation.catch(() => {})
  return operation
}

async function readAtom(account, signal) {
  const response = await fetchChecked(gmailBase(account) + 'feed/atom/', {credentials:'include', cache:'no-store', redirect:'manual', signal})
  if (/text\/html/i.test(response.headers.get('content-type') || '')) throw fail('auth')
  return parseFeed(await response.text(), account)
}

async function readOAuth(interactive, signal) {
  const metadataScope = 'https://www.googleapis.com/auth/gmail.metadata'
  const scopes = chrome.runtime.getManifest().oauth2.scopes
  const scope = scopes.includes(metadataScope) && !scopes.includes('https://www.googleapis.com/auth/gmail.readonly')
    ? metadataScope : 'https://www.googleapis.com/auth/gmail.readonly'
  let token
  try { token = (await chrome.identity.getAuthToken({interactive, scopes:[scope]})).token }
  catch { throw fail('auth') }
  if (!token) throw fail('auth')
  async function api(path) {
    try {
      const res = await fetchChecked('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
        headers:{Authorization:'Bearer ' + token}, cache:'no-store', redirect:'error', signal
      })
      return await res.json()
    } catch (err) {
      if (err.status === 401) await chrome.identity.removeCachedAuthToken({token})
      throw err
    }
  }
  const [profile, list] = await Promise.all([api('profile'), api('messages?labelIds=INBOX&labelIds=UNREAD&maxResults=10')])
  const selector = mailAddress(profile.emailAddress)
  if (!selector) throw fail('invalid')
  const rows = await Promise.all((list.messages || []).map(async message => {
    if (!/^[a-f\d]+$/i.test(message.id)) throw fail('invalid')
    try {
      const data = await api('messages/' + message.id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject')
      if (!['INBOX','UNREAD'].every(label => data.labelIds?.includes(label))) return null
      return oauthRow(data, selector)
    } catch (err) {
      if (err.status === 404) return null
      throw err
    }
  }))
  return {accountKey:'oauth:' + selector, selector, rows:rows.filter(Boolean), total:null, more:!!list.nextPageToken, demo:false}
}

async function rulesFor(key) {
  const name = 'gmailRules:' + key
  return (await chrome.storage.local.get(name))[name] || emptyRules()
}

async function cached(slot) {
  const name = 'gmailCache:' + slot
  return (await chrome.storage.session.get(name))[name]
}

async function setBadge(count) {
  await chrome.action.setBadgeText({text:count ? String(count) : ''})
}

async function notify(feed, rows) {
  for (const row of rows) {
    const id = 'chust-mail-' + crypto.randomUUID()
    const key = 'gmailNotice:' + id
    await chrome.storage.session.set({[key]:row.url || gmailBase(feed.selector) + '#inbox'})
    try {
      await chrome.notifications.create(id, {type:'basic', iconUrl:'logo.png', title:row.name, message:row.subject})
    } catch {
      await chrome.storage.session.remove(key)
    }
  }
}

async function assertCurrent(slot, version) {
  const prefs = await preferences()
  if (version !== epoch || slotKey(prefs) !== slot) throw fail('stale')
  return prefs
}

async function commitFeed(slot, version, data) {
  const prefs = await assertCurrent(slot, version)
  const previous = await cached(slot)
  const rules = await rulesFor(data.accountKey)
  const feed = {...data, updatedAt:Date.now()}
  const snapshot = visibleSnapshot(feed, rules)
  const continuing = previous?.feed.accountKey === feed.accountKey && !previous.baseline
  const oldIds = new Set(continuing ? previous.observed || previous.feed.rows.map(row => row.id) : [])
  // Removing an unread item can expose an older item on the first page.
  const newest = continuing ? previous.newest || 0 : 0
  const fresh = continuing ? snapshot.rows.filter(row => !oldIds.has(row.id) && (!row.at || row.at >= newest)) : []
  const pendingIds = new Set(continuing ? previous.unseen : [])
  for (const row of fresh) pendingIds.add(row.id)
  const unseen = snapshot.rows.filter(row => pendingIds.has(row.id)).map(row => row.id)
  await assertCurrent(slot, version)
  const observed = [...new Set([...oldIds, ...feed.rows.map(row => row.id)])].slice(-1000)
  await chrome.storage.session.set({['gmailCache:' + slot]:{feed, unseen, observed,
    newest:Math.max(newest, ...feed.rows.map(row => row.at))}})
  if (!feed.demo) await chrome.storage.local.set({['gmailEnabled:' + slot]:true})
  await setBadge(feed.demo ? 0 : unseen.length)
  if (!feed.demo && prefs.mailNotify !== 'off') {
    await notify(feed, fresh.filter(row => prefs.mailNotify === 'all' || row.vip))
  }
  return snapshot
}

async function refresh(prefs, interactive = false) {
  const slot = slotKey(prefs)
  if (pending?.slot === slot && (!interactive || pending.interactive || activeMode(prefs) !== 'oauth')) return pending.promise
  pending?.controller.abort()
  const version = epoch
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
  const request = {slot, interactive, controller}
  request.promise = (async () => {
    try {
      const mode = activeMode(prefs)
      const data = mode === 'demo' ? demoFeed(prefs.mailAccount) :
        mode === 'oauth' ? await readOAuth(interactive, signal) : await readAtom(prefs.mailAccount, signal)
      if (controller.signal.aborted) throw fail('stale')
      return await transaction(() => commitFeed(slot, version, data))
    } catch (err) {
      if (controller.signal.aborted || version !== epoch) throw fail('stale')
      if (err.kind === 'auth') await transaction(async () => {
        await assertCurrent(slot, version)
        await chrome.storage.session.remove('gmailCache:' + slot)
        await chrome.storage.local.remove('gmailEnabled:' + slot)
        await setBadge(0)
      })
      throw err
    } finally { if (pending === request) pending = undefined }
  })()
  pending = request
  return request.promise
}

async function handle(message) {
  const prefs = await preferences()
  if (prefs.mailAccount !== message.account) throw fail('stale')
  if (message.type === 'gmailFeed') return refresh(prefs, message.interactive === true)
  const slot = slotKey(prefs)
  const version = epoch
  return transaction(async () => {
    await assertCurrent(slot, version)
    const cache = await cached(slot)
    if (!cache) {
      if (message.type === 'gmailCache') return null
      throw fail('stale')
    }
    const {feed} = cache
    const rules = await rulesFor(feed.accountKey)
    if (message.type === 'gmailCache') return visibleSnapshot(feed, rules)
    if (message.accountKey !== feed.accountKey) throw fail('stale')
    if (message.type === 'gmailSeen') {
      if (!Array.isArray(message.ids)) throw fail('invalid')
      const seen = new Set(message.ids)
      cache.unseen = cache.unseen.filter(id => !seen.has(id))
    } else {
      const row = feed.rows.find(item => item.id === message.id)
      if (!row) throw fail('stale')
      if (message.action === 'hide') {
        if (!rules.hidden.includes(row.id)) rules.hidden.push(row.id)
      } else if (row.address && message.action === 'ignore') {
        if (!rules.ignored.includes(row.address)) rules.ignored.push(row.address)
        rules.vip = rules.vip.filter(address => address !== row.address)
      } else if (row.address && message.action === 'vip' && !rules.ignored.includes(row.address)) {
        if (!rules.vip.includes(row.address)) rules.vip.push(row.address)
      } else if (row.address && message.action === 'unvip') {
        rules.vip = rules.vip.filter(address => address !== row.address)
      } else throw fail('invalid')
      await chrome.storage.local.set({['gmailRules:' + feed.accountKey]:rules})
    }
    const snapshot = visibleSnapshot(feed, rules)
    const visible = new Set(snapshot.rows.map(row => row.id))
    cache.unseen = cache.unseen.filter(id => visible.has(id))
    await chrome.storage.session.set({['gmailCache:' + slot]:cache})
    await setBadge(feed.demo ? 0 : cache.unseen.length)
    return snapshot
  })
}

async function schedule() {
  const {mailInterval} = await preferences()
  const periodInMinutes = [2,5,10,30].includes(mailInterval) ? mailInterval : 5
  const alarm = await chrome.alarms.get(alarmName)
  if (alarm?.periodInMinutes !== periodInMinutes) await chrome.alarms.create(alarmName, {periodInMinutes})
}

async function backgroundRefresh() {
  const prefs = await preferences()
  if (prefs.demo || !validSlot(prefs.mailAccount)) return
  const enabled = 'gmailEnabled:' + slotKey(prefs)
  if ((await chrome.storage.local.get(enabled))[enabled]) await refresh(prefs).catch(() => {})
}

function switchAccount(clear = false) {
  epoch++
  pending?.controller.abort()
  pending = undefined
  return transaction(async () => {
    const slot = slotKey(await preferences())
    const cache = await cached(slot)
    if (cache) {
      if (clear) await chrome.storage.session.remove('gmailCache:' + slot)
      else await chrome.storage.session.set({['gmailCache:' + slot]:{...cache, baseline:true, unseen:[]}})
    }
    await setBadge(0)
  })
}

export function installGmail() {
  // The session cache is trusted-only by default. Persisted sender rules also stay in extension pages.
  const trusted = chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (!['gmailFeed','gmailCache','gmailSeen','gmailRule'].includes(message?.type) ||
        sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('menu.html') ||
        !validSlot(message.account)) return
    trusted.then(() => handle(message)).then(data => reply({ok:true, data}),
      err => reply({ok:false, error:err.kind || 'invalid', status:err.status}))
    return true
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.mailAccount || changes.demo) switchAccount().then(backgroundRefresh)
    if (changes.mailInterval) schedule()
  })
  chrome.identity.onSignInChanged.addListener(() => {
    if (hasGmailOAuth()) switchAccount(true).then(backgroundRefresh)
  })
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === alarmName) return trusted.then(backgroundRefresh)
  })
  chrome.notifications.onClicked.addListener(async id => {
    if (!id.startsWith('chust-mail-')) return
    const key = 'gmailNotice:' + id
    const url = (await chrome.storage.session.get(key))[key]
    if (url && new URL(url).origin === 'https://mail.google.com') await chrome.tabs.create({url})
    await chrome.notifications.clear(id)
    await chrome.storage.session.remove(key)
  })
  chrome.notifications.onClosed.addListener(id => {
    if (id.startsWith('chust-mail-')) chrome.storage.session.remove('gmailNotice:' + id)
  })
  schedule()
}
