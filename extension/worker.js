async function toggle(tab){
 if(!tab?.id)return
 try{
  if(await chrome.runtime.sendMessage({toggle:tab.id}).catch(()=>false))return
  const ticket=crypto.randomUUID()
  await chrome.storage.session.set({[ticket]:Date.now()})
  setTimeout(()=>chrome.storage.session.remove(ticket),10000)
  const handled=await chrome.tabs.sendMessage(tab.id,{openMenu:ticket}).catch(()=>false)
  if(handled)return
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['mount.js']})
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:key=>globalThis.chust(key),args:[ticket]})
 }catch{
  const popup='menu.html?popup='+tab.id
  await chrome.action.setPopup({tabId:tab.id,popup})
  try{
   await chrome.action.openPopup({windowId:tab.windowId})
  }finally{
   await chrome.action.setPopup({tabId:tab.id,popup:''}).catch(()=>{})
  }
 }
}
async function handleCommand(name,tab){
 const activeTab=tab??(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]
 if(activeTab?.id===undefined)return
 if(name==='menu')return toggle(activeTab)
 if(name!=='settings')return
 await chrome.runtime.sendMessage({settings:activeTab.id}).catch(()=>{})
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
 if(!sender.tab||sender.frameId!==0)return
 if(msg==='quickMenu')toggle(sender.tab)
 if(msg==='editSites')chrome.tabs.create({url:chrome.runtime.getURL('menu.html?start=edit')})
})
chrome.commands.onCommand.addListener(handleCommand)
chrome.action.onClicked.addListener(toggle)

// Tabs that were already open during installation can lack the content script.
async function ensureEdgeInTab(tabId) {
 const present=await chrome.tabs.sendMessage(tabId,{ensureEdge:true},{frameId:0}).catch(()=>false)
 if(present)return
 try{
  const tab=await chrome.tabs.get(tabId)
  if(tab.discarded || tab.status!=='complete' || !/^https?:\/\//.test(tab.url))return
  await chrome.scripting.executeScript({target:{tabId},files:['mount.js','page.js']})
 }catch{
  // The tab may have closed or Chrome may restrict scripts on this page.
 }
}
chrome.tabs.onActivated.addListener(({tabId})=>ensureEdgeInTab(tabId))
chrome.runtime.onInstalled.addListener(async()=>{
 const tabs=await chrome.tabs.query({url:['http://*/*','https://*/*'],discarded:false})
 for(const tab of tabs)await ensureEdgeInTab(tab.id)
})

async function fetchInbox(account){
 const response=await fetch('https://mail.google.com/mail/u/'+account+'/feed/atom/',{
  credentials:'include',
  cache:'no-store',
  redirect:'error',
  signal:AbortSignal.timeout(10000)
 })
 if(!response.ok)return {}
 return {xml:await response.text()}
}

chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type!=='gmailFeed'||sender.id!==chrome.runtime.id)return
 if(!sender.url||sender.url.split(/[?#]/)[0]!==chrome.runtime.getURL('menu.html'))return
 const account=message.account
 if(!Number.isInteger(account)||account<0||account>9)return
 fetchInbox(account).then(reply,()=>reply({}))
 return true
})
