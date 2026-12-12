import assert from 'node:assert/strict'
import {installGmail} from './extension/gmail-worker.mjs'

function event() {
  const subscribers = []
  return {addListener:listener => subscribers.push(listener), fire:(...args) => subscribers.map(fn => fn(...args))}
}
function memoryStorage() {
  const values = {}
  return {
    async get(key) {
      return structuredClone(typeof key === 'string' ? {[key]:values[key]} : {...key, ...values})
    },
    async set(items) { Object.assign(values, structuredClone(items)) },
    async remove(key) { delete values[key] },
    async setAccessLevel({accessLevel}) { assert.equal(accessLevel, 'TRUSTED_CONTEXTS') }
  }
}
const notices = new Map()
const alarms = new Map()
const tabs = []
let badge
let oauth = false
const extensionURL = file => 'chrome-extension://test/' + file
globalThis.chrome = {
  runtime:{id:'test', getURL:extensionURL, onMessage:event(), getContexts:async () => [],
    getManifest:() => oauth ? {oauth2:{scopes:['https://www.googleapis.com/auth/gmail.readonly']}} : {}},
  storage:{session:memoryStorage(), local:memoryStorage(), onChanged:event()},
  alarms:{onAlarm:event(), get:async name => alarms.get(name), create:async (name, args) => alarms.set(name, args)},
  action:{setBadgeText:async ({text}) => { badge = text }},
  identity:{onSignInChanged:event()},
  notifications:{onClicked:event(), onClosed:event(), create:async (id, options) => notices.set(id, options),
    clear:async id => notices.delete(id)},
  offscreen:{createDocument:async () => {}, closeDocument:async () => {}},
  tabs:{create:async ({url}) => tabs.push(url)}
}
const tick = () => new Promise(resolve => setImmediate(resolve))
const sender = {id:'test', url:extensionURL('menu.html?popup=3')}
function request(message) {
  return new Promise(resolve => {
    const [handled] = chrome.runtime.onMessage.fire(message, sender, resolve)
    assert.equal(handled, true)
  })
}
const message = (type, fields = {}) => request({type, account:0, ...fields})
const refresh = () => message('gmailFeed')
async function settings(items) {
  await chrome.storage.local.set(items)
  chrome.storage.onChanged.fire(Object.fromEntries(Object.keys(items).map(key => [key, {newValue:items[key]}])), 'local')
  await tick()
}
function row(id, address) {
  return {id, name:'예시', address, at:1, subject:'예시 메일', summary:'', url:'', important:false}
}
const feed = {selector:0, accountKey:'atom:0', total:1, more:false, demo:false, rows:[row('a','one@example.invalid')]}
let readCount = 0
chrome.runtime.sendMessage = async ({type}) => {
  assert.equal(type, 'parseGmailAtom')
  return {data:structuredClone(feed)}
}
let read = async () => new Response('<feed/>', {headers:{'Content-Type':'application/atom+xml'}})
globalThis.fetch = async (...args) => { readCount++; return read(...args) }
installGmail()
await tick()
assert.equal(alarms.get('chust-gmail-refresh').periodInMinutes, 5)
const alarm = () => Promise.all(chrome.alarms.onAlarm.fire({name:'chust-gmail-refresh'}))
await alarm()
assert.equal(readCount, 0)
assert.deepEqual(chrome.runtime.onMessage.fire({type:'gmailFeed',account:0}, {id:'test',url:'https://example.invalid'}, () => {}), [undefined])
assert.deepEqual(chrome.runtime.onMessage.fire({type:'gmailFeed',account:10}, sender, () => {}), [undefined])
assert.equal((await message('gmailCache')).data, null)
const [first, shared] = await Promise.all([refresh(),refresh()])
assert.deepEqual(first, shared)
assert.equal(readCount, 1)
assert.equal(badge, '')
assert.equal(notices.size, 0)
const rule = (id, action) => message('gmailRule', {accountKey:'atom:0', id, action})
assert.equal((await rule('a','vip')).data.rows[0].vip, true)
feed.rows.push(row('b','one@example.invalid'), row('c','two@example.invalid'))
await alarm()
assert.equal(badge, '2')
assert.equal(notices.size, 1)
const noticeID = [...notices.keys()][0]
await message('gmailSeen', {accountKey:'atom:0', ids:['b']})
assert.equal(badge, '1')
await rule('c','hide')
assert.equal(badge, '')
assert.deepEqual((await rule('a','ignore')).data.rows, [])
await settings({mailNotify:'all', mailInterval:2})
assert.equal(alarms.get('chust-gmail-refresh').periodInMinutes, 2)
feed.rows.push(row('d','one@example.invalid'), row('e','three@example.invalid'))
await alarm()
assert.equal(notices.size, 2)
assert.equal(badge, '1')
await settings({mailNotify:'off'})
feed.rows.push(row('f','three@example.invalid'))
await alarm()
assert.equal(notices.size, 2)
assert.equal(badge, '2')
let release
read = () => new Promise(resolve => { release = () => resolve(new Response('<feed/>')) })
const oldRequest = refresh()
await tick()
await settings({mailAccount:1})
release()
assert.equal((await oldRequest).error, 'stale')
assert.equal(badge, '')
feed.selector = 1
feed.accountKey = 'atom:1'
read = async () => new Response('<feed/>')
assert.equal((await message('gmailFeed', {account:1})).data.rows.length, 6)
assert.equal(badge, '')
await Promise.all(chrome.notifications.onClicked.fire(noticeID))
assert.deepEqual(tabs, ['https://mail.google.com/mail/u/0/#inbox'])
read = async () => new Response('', {status:503})
assert.deepEqual(await message('gmailFeed', {account:1}), {ok:false,error:'http',status:503})
read = async () => { throw Error('offline') }
assert.equal((await message('gmailFeed',{account:1})).error, 'network')
read = async () => new Response('', {status:401})
assert.equal((await message('gmailFeed',{account:1})).error, 'auth')
assert.equal((await message('gmailCache',{account:1})).data, null)
const beforeAlarm = readCount
await alarm()
assert.equal(readCount, beforeAlarm)

oauth = true
let cachedTokenRemoved = false
chrome.identity.removeCachedAuthToken = async () => { cachedTokenRemoved = true }
chrome.identity.getAuthToken = async ({interactive, scopes}) => {
  assert.deepEqual(scopes, ['https://www.googleapis.com/auth/gmail.readonly'])
  if (!interactive) throw Error('consent required')
  return {token:'fixture'}
}
assert.equal((await message('gmailFeed', {account:1})).error, 'auth')
read = async (url, options) => {
  assert.ok(options.headers.Authorization)
  if (url.endsWith('/profile')) return Response.json({emailAddress:'OTHER@example.invalid'})
  if (url.includes('/messages?')) return Response.json({messages:[{id:'ab'}], nextPageToken:'page2'})
  return Response.json({id:'ab', threadId:'cd', labelIds:['INBOX','UNREAD','IMPORTANT'], internalDate:'123',
    snippet:'example', payload:{headers:[{name:'From',value:'"Example" <USER@example.invalid>'}]}})
}
const authorized = await message('gmailFeed',{account:1,interactive:true})
assert.equal(authorized.data.selector,'other@example.invalid')
assert.deepEqual(authorized.data.rows[0], {id:'ab',threadId:'cd',name:'Example',address:'user@example.invalid',
  subject:'(제목 없음)',summary:'example',important:true,at:123,url:'https://mail.google.com/mail/u/?authuser=other%40example.invalid#inbox/cd',vip:false})
assert.equal(authorized.data.total,null)
assert.equal(authorized.data.more,true)
read = async () => new Response('',{status:401})
assert.equal((await message('gmailFeed',{account:1,interactive:true})).error,'auth')
assert.equal(cachedTokenRemoved,true)
await settings({demo:true})
assert.equal((await message('gmailFeed',{account:1})).data.rows.length,3)
assert.equal(badge,'')
console.log('Gmail worker checks passed')
