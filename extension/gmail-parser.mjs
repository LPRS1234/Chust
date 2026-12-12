import {parseAtom} from './gmail-data.mjs'

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'parseGmailAtom' || sender.id !== chrome.runtime.id || sender.tab ||
      sender.url !== chrome.runtime.getURL('worker.js')) return
  try { reply({data:parseAtom(message.xml, message.account)}) }
  catch { reply({error:'invalid'}) }
})
