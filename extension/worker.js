import './video-worker.mjs'

import {installGmail} from './gmail-worker.mjs'
installGmail()

// Extension pages have no HTTP referrer. Identify Chust to its own YouTube embeds.
const embedRule=1
async function identifyPlayer(){
 await chrome.declarativeNetRequest.updateSessionRules({
  removeRuleIds:[embedRule],
  addRules:[{
   id:embedRule,priority:1,
   action:{type:'modifyHeaders',requestHeaders:[{
    header:'Referer',operation:'set',value:'https://chust.'+chrome.runtime.id+'/'
   }]},
   condition:{initiatorDomains:[chrome.runtime.id],urlFilter:'|https://www.youtube.com/embed/',resourceTypes:['sub_frame']}
  }]
 })
}
identifyPlayer().catch(()=>{})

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
})
chrome.commands.onCommand.addListener(handleCommand)
chrome.action.onClicked.addListener(toggle)

// Tabs that were already open during installation can lack the content script.
async function ensureLauncherInTab(tabId) {
 const present=await chrome.tabs.sendMessage(tabId,{ensureLauncher:true},{frameId:0}).catch(()=>false)
 if(present)return
 try{
  const tab=await chrome.tabs.get(tabId)
  if(tab.discarded || tab.status!=='complete' || !/^https?:\/\//.test(tab.url))return
  await chrome.scripting.executeScript({target:{tabId},files:['mount.js','page.js']})
 }catch{
  // The tab may have closed or Chrome may restrict scripts on this page.
 }
}
chrome.tabs.onActivated.addListener(({tabId})=>ensureLauncherInTab(tabId))
chrome.runtime.onInstalled.addListener(async()=>{
 const tabs=await chrome.tabs.query({url:['http://*/*','https://*/*'],discarded:false})
 for(const tab of tabs)await ensureLauncherInTab(tab.id)
})
