const local = chrome.storage.local
const session = chrome.storage.session
const validId = id => typeof id === 'string' && /^[\w-]{11}$/.test(id)
const tabKey = id => 'videoTab.' + id
const watchUrl = (id, time) => 'https://www.youtube.com/watch?v=' + id +
  (Number.isFinite(time) && time >= 1 ? '&t=' + Math.floor(time) + 's' : '')
function watchId(url) {
  try {
    const u = new URL(url)
    return ['www.youtube.com','m.youtube.com','youtube.com'].includes(u.hostname) && u.pathname === '/watch'
      ? u.searchParams.get('v') : null
  } catch { return null }
}
function cleanVideo(item) {
  if (!validId(item?.id)) throw Error('영상 링크를 확인하세요.')
  return {id:item.id, title:String(item.title || 'YouTube').slice(0,500),
    channel:String(item.channel || '').slice(0,250), duration:String(item.duration || '').slice(0,32)}
}
async function library(message) {
  const {videoFavorites,videoHistory} = await local.get({videoFavorites:[],videoHistory:[]})
  const cutoff = Date.now() - 30 * 86400000
  let favorites = videoFavorites
  let history = videoHistory.filter(item => item.playedAt >= cutoff)
  const {action,id} = message
  if (action === 'favorite') {
    const video = cleanVideo(message.video)
    favorites = favorites.filter(item => item.id !== video.id)
    if (message.enabled && !videoFavorites.some(item => item.id === video.id))
      favorites = [...videoFavorites,{...video,folder:''}]
    else if (message.enabled) favorites = videoFavorites
  }
  if (action === 'move' && validId(id)) {
    const folder = String(message.folder || '').trim().slice(0,80)
    favorites = favorites.map(item => item.id === id ? {...item,folder} : item)
  }
  if (action === 'played') {
    const video = cleanVideo(message.video)
    history = [{...video,playedAt:Date.now()}, ...history.filter(item => item.id !== video.id)].slice(0,500)
  }
  if (action === 'removeHistory') history = history.filter(item => item.id !== id)
  if (action === 'clearHistory') history = []
  const changes = {}
  if (favorites !== videoFavorites) changes.videoFavorites = favorites
  if (history.length !== videoHistory.length || ['played','clearHistory','removeHistory'].includes(action))
    changes.videoHistory = history
  if (Object.keys(changes).length) await local.set(changes)
  return {favorites,history}
}
const getTabSession = async tabId => (await session.get(tabKey(tabId)))[tabKey(tabId)]
const sendControl = (tabId, record, action, time) =>
  chrome.tabs.sendMessage(tabId, {type:'chustVideoCommand',key:record.key,
    id:record.queue[record.index].id,action,time}, {frameId:0}).catch(() => null)
async function attach(tabId) {
  const record = await getTabSession(tabId)
  if (!record) return
  const tab = await chrome.tabs.get(tabId)
  if (tab.status !== 'complete' || watchId(tab.url) !== record.queue[record.index].id) return
  await chrome.scripting.executeScript({target:{tabId},files:['video-player.js']})
  await sendControl(tabId, record, 'bind')
}
async function startTab(message) {
  const queue = message.queue.map(cleanVideo)
  const index = message.index
  if (!Number.isInteger(index) || !queue[index]) throw Error('재생할 영상을 선택하세요.')
  const tabs = await chrome.tabs.query({url:['https://www.youtube.com/watch*','https://m.youtube.com/watch*','https://youtube.com/watch*']})
  const candidates = tabs.filter(tab => validId(watchId(tab.url)))
  const existing = !message.newTab && (candidates.find(tab => watchId(tab.url) === queue[index].id) ??
    candidates.find(tab => tab.active) ?? candidates[0])
  const url = watchUrl(queue[index].id, message.time)
  const focus = message.focus !== false
  const tab = existing
    ? await chrome.tabs.update(existing.id, {url,...(focus ? {active:true} : {})})
    : await chrome.tabs.create({url,active:focus})
  const record = {queue,index,key:crypto.randomUUID(),played:false}
  await session.set({[tabKey(tab.id)]:record})
  attach(tab.id).catch(() => {})
  if (focus) await chrome.windows.update(tab.windowId,{focused:true}).catch(() => {})
  return {tabId:tab.id,key:record.key}
}
async function navigate(tabId, record, index) {
  if (!record.queue[index]) return
  await chrome.tabs.update(tabId, {url:watchUrl(record.queue[index].id)})
  await session.set({[tabKey(tabId)]:{...record,index,played:false}})
  attach(tabId).catch(() => {})
}
async function tabAction(message) {
  const {tabId,key,action} = message
  const record = await getTabSession(tabId)
  const tab = await chrome.tabs.get(tabId)
  if (!record || record.key !== key || watchId(tab.pendingUrl || tab.url) !== record.queue[record.index].id)
    throw Error('연결된 시청 탭이 변경되었습니다.')
  if (action === 'focus') {
    await chrome.tabs.update(tabId,{active:true})
    await chrome.windows.update(tab.windowId,{focused:true})
  }
  if (action === 'previous' || action === 'next') {
    if (record.index === message.index)
      await navigate(tabId,record,record.index + (action === 'next' ? 1 : -1))
    return {}
  }
  const state = await sendControl(tabId, record, action, message.time)
  return {index:record.index,state}
}
async function mediaEvent(message, sender) {
  const tabId = sender.tab?.id
  if (sender.frameId !== 0 || !Number.isInteger(tabId) || watchId(sender.url) !== message.id) return
  const record = await getTabSession(tabId)
  if (!record || record.key !== message.key || record.queue[record.index].id !== message.id) return
  if (message.event === 'playing' && message.playing && !record.played) {
    const video = record.queue[record.index]
    await library({action:'played',video:{...video,title:message.title || video.title}})
    await session.set({[tabKey(tabId)]:{...record,played:true}})
  }
  if (message.event === 'ended' && record.played) await navigate(tabId,record,record.index + 1)
}
// Serialize read/modify/write operations from simultaneous menus and playback events.
let pending = Promise.resolve()
function enqueue(work) {
  const job = pending.then(work)
  pending = job.catch(() => {})
  return job
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  const menu = sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL('menu.html')
  let work
  if (menu && message?.type === 'videoLibrary') work = () => library(message)
  if (menu && message?.type === 'videoTabStart') work = () => startTab(message)
  if (menu && message?.type === 'videoTabAction') work = () => tabAction(message)
  if (message?.type === 'chustVideoMedia') work = () => mediaEvent(message,sender)
  if (!work) return
  enqueue(work).then(data => reply({data}), () => reply({error:'작업을 완료할 수 없습니다.'}))
  return true
})
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === 'complete') attach(id).catch(() => {})
})
chrome.tabs.onRemoved.addListener(id => session.remove(tabKey(id)).catch(() => {}))
