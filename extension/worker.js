async function toggle(tab){
 if(!tab?.id)return
 try{
  if(await chrome.runtime.sendMessage({toggle:tab.id}).catch(()=>false))return
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['mount.js']})
  const ticket=crypto.randomUUID()
  await chrome.storage.session.set({[ticket]:Date.now()})
  setTimeout(()=>chrome.storage.session.remove(ticket),10000)
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:key=>globalThis.chust(key),args:[ticket]})
 }catch{
  await chrome.tabs.create({url:chrome.runtime.getURL('menu.html')})
 }
}
async function handleCommand(name,tab){
 if(name==='menu')return toggle(tab)
 if(name!=='settings')return
 const activeTab=tab??(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]
 if(activeTab?.id===undefined)return
 await chrome.runtime.sendMessage({settings:activeTab.id}).catch(()=>{})
}
chrome.commands.onCommand.addListener(handleCommand)
chrome.action.onClicked.addListener(toggle)
