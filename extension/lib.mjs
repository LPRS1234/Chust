export function web(s){
 try{
  s=s.trim()
  const u=new URL(/^[a-z][\w+.-]*:/i.test(s)?s:'https://'+s)
  if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname.includes('.'))return u.href
 }catch{}
 return null
}
export function yt(s){
 const url=web(s)
 if(!url)return null
 const u=new URL(url),h=u.hostname.replace(/^(www|m)\./,'')
 const id=h==='youtu.be'?u.pathname.match(/^\/([\w-]{11})\/?$/)?.[1]:h==='youtube.com'?(u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/)?.[1]):''
 return /^[\w-]{11}$/.test(id||'')?id:null
}
export function compose({to='',subject='',body=''},account=0){
 const params=new URLSearchParams({view:'cm',fs:'1',to,su:subject,body})
 if(typeof account==='string'&&account.includes('@')){
  params.set('authuser',account)
  return 'https://mail.google.com/mail/u/?'+params
 }
 return 'https://mail.google.com/mail/u/'+account+'/?'+params
}
export const $=s=>document.querySelector('#'+s)
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
export const defaults={theme:'system',demo:false,loop:true,auto:true,volume:30,sites:['YouTube','Gmail','Google Drive','GitHub'].map((name,i)=>({name,url:'https://'+['www.youtube.com','mail.google.com','drive.google.com','github.com'][i]+'/',on:true}))}
export const get=()=>chrome.storage.local.get({...defaults,videoTarget:'menu',videoFocus:true,mailInterval:5,mailNotify:'vip',mailAccount:0})
export const save=data=>chrome.storage.local.set(data)
export function theme(mode){document.documentElement.dataset.theme=mode}
export function logo(site){
 const icon=chrome.runtime.getURL('_favicon/')+'?pageUrl='+encodeURIComponent(site.url)+'&size=32'
 const symbols={
 'www.youtube.com':'<rect y="4" width="24" height="16" rx="5" fill="#f00"/><path fill="white" d="M10 8v8l7-4z"/>',
 'mail.google.com':'<path stroke="#4285f4" d="M3 5v16"/><path stroke="#34a853" d="M21 5v16"/><path stroke="#ea4335" fill="none" d="M2 5l10 8 10-8"/>',
 'drive.google.com':'<path fill="#0ba66c" d="M9 2h7L6 21l-5-6z"/><path fill="#ffbf00" d="M9 2h7l8 14h-7z"/><path fill="#4285f4" d="M9 15h15l-4 6H5z"/>',
 'github.com':'<path fill="#161b22" d="M12 0A12 12 0 0 0 8 23.3v-3c-3 .8-4-1-4.4-2-.5-1-1.5-1.3-1-1.6 2-.3 2.1 3 5.5 2 .1-1 .5-1.5 1-1.8C5 16.5 3 14.6 3 11c0-1.6.6-3 1.7-4-.3-1-.3-2.3.2-3.6 1.4 0 3 .8 4 1.6 2-.5 4.2-.5 6.2 0 1-.8 2.6-1.6 4-1.6.5 1.3.5 2.6.2 3.6 1.1 1 1.7 2.4 1.7 4 0 3.6-2 5.5-6.1 5.9.7.6 1.1 1.5 1.1 2.9v3.5A12 12 0 0 0 12 0"/>'}
 const path=symbols[new URL(site.url).hostname]
 return '<i>'+(path?'<svg viewBox="0 0 24 24" stroke-width="4">'+path+'</svg>':'<img src="'+icon+'" alt="◎">')+'</i>'
}
