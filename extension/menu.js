import {$,esc,get,save,logo,web,theme} from './lib.mjs'
import {createMailMenu} from './mail-menu.mjs'
import {createVideoMenu} from './video-menu.mjs'
import {createYoutubeAccount} from './youtube-account.mjs'
const ticket=location.hash.slice(1),session=chrome.storage.session
if(top!==self&&location.ancestorOrigins[0]!==location.origin){
 if(!/^[a-f0-9-]{36}$/.test(ticket))throw Error('직접 접근할 수 없습니다.')
 const stamp=(await session.get(ticket))[ticket]
 if(typeof stamp!=='number'||Date.now()-stamp>30000)throw Error('메뉴를 다시 열어 주세요')
 await session.remove(ticket)
}
const prefs=await get(),sites=prefs.sites
const popupTab=new URLSearchParams(location.search).get('popup')
if(top===self && popupTab){
 document.body.classList.add('toolbar-popup')
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message.toggle!==Number(popupTab))return
  reply(true)
  window.close()
 })
}
theme(prefs.theme)
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return
 for(const key of ['videoTarget','videoFocus','mailAccount','demo'])if(changes[key])prefs[key]=changes[key].newValue
 if(changes.theme)theme(changes.theme.newValue)
 if(changes.sites){
  sites.splice(0,sites.length,...(changes.sites.newValue||[]))
  if(view.classList.contains('launcher'))home()
 }
})
document.querySelector('main').hidden=false
const view=$('view'),openTab=url=>chrome.tabs.create({url})
let page=0,screenController=new AbortController()
const context={show,isCurrent:id=>id===page,getScreenSignal:()=>screenController.signal,openTab,prefs}
const {mail}=createMailMenu(context)
const {tube,watch,openYoutubeHome}=createVideoMenu({...context,account:video=>account(video)})
const account=createYoutubeAccount({...context,tube:()=>tube('search'),watch})
function show(tab,height,html){
 screenController.abort()
 screenController=new AbortController()
 page++
 const launcher=tab==='launcher'
 if(tab!=='tube' && document.fullscreenElement===document.documentElement)void document.exitFullscreen()
 document.body.classList.toggle('youtube',tab==='tube')
 if(tab==='tube')height=500
 view.classList.toggle('launcher',launcher)
 $('detail-bar').hidden=launcher
 $('detail-title').textContent=({home:'바로가기 편집',mail:'Gmail',tube:'YouTube',tools:'Chust 도구'})[tab]||''
 view.innerHTML=html
 view.scrollTop=0
 document.querySelector('main').style.height=height+'px'
 if(top!==self)parent.postMessage(height,'*')
 return page
}
$('close').onclick=()=>top===self?window.close():parent.postMessage('close','*')
if(top!==self)window.addEventListener('blur',()=>parent.postMessage('check-focus','*'))
onkeydown=e=>{
 const toggle=e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyM'
 if(e.key!=='Escape'&&!toggle)return
 e.preventDefault()
 if(!e.repeat)$('close').click()
}
function home(){
 const pinned=sites.filter(site=>site.on).slice(0,5)
 show('launcher',184,`
  <div class="directory">
   <div class="directory-head"><h1>바로가기</h1><button id="edit">편집</button></div>
   <div id="all-sites"></div>
  </div>
  <div class="launch-dock">
   <button id="chust-mark" title="Chust 도구 열기" aria-label="Chust 도구 열기"><img src="logo.png" alt="">Chust 도구 <span aria-hidden="true">›</span></button>
   <h2>고정 사이트</h2><div id="pinned-sites"></div>
  </div>`)
 function siteButton(site,action){
  const button=document.createElement('button')
  button.type='button'
  button.innerHTML=logo(site)+'<span>'+esc(site.name)+'</span>'
  button.title=site.name
  button.onclick=action
  if(new URL(site.url).hostname==='github.com')button.classList.add('github')
  return button
 }
 for(const site of sites)$('all-sites').append(siteButton(site,()=>openTab(site.url)))
 for(const site of pinned){
  const host=new URL(site.url).hostname
  const action=host==='mail.google.com'?()=>mail():
   ['www.youtube.com','youtube.com','m.youtube.com'].includes(host)?openYoutubeHome:()=>openTab(site.url)
  const button=siteButton(site,action)
  button.style.setProperty('--slot',$('pinned-sites').childElementCount)
  if(host==='drive.google.com'&&site.name==='Google Drive'){
   button.querySelector('span').textContent='Drive'
   button.setAttribute('aria-label',site.name)
  }
  $('pinned-sites').append(button)
 }
 if(!sites.length)$('all-sites').textContent='편집에서 사이트를 추가하세요.'
 if(!pinned.length)$('pinned-sites').textContent='새 탭 설정에서 사이트를 선택하세요.'
 $('chust-mark').onclick=()=>{
  show('tools',232,`<div class="tool-list">
   <button id="tool-mail">${logo({url:'https://mail.google.com/'})}Gmail 받은편지함</button>
   <button id="tool-tube">${logo({url:'https://www.youtube.com/'})}YouTube 홈</button>
   <button id="tool-library"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></i>YouTube 검색·보관함</button>
  </div>`)
  $('tool-mail').onclick=()=>mail()
  $('tool-tube').onclick=openYoutubeHome
  $('tool-library').onclick=()=>tube('search')
 }
 $('edit').onclick=edit
}
function edit(){
 show('home',278,'<form class="row"><input id="name" placeholder="이름" required maxlength="24"><input id="url" placeholder="example.com" required><button class="blue" id="add">추가</button></form>'+sites.map(s=>'<div class="row item">'+logo(s)+'<span>'+esc(s.name)+'</span><button>삭제</button></div>').join('')+'<button id="done">완료</button>')
 $('done').onclick=home
 view.querySelectorAll('.item button').forEach((b,i)=>b.onclick=async()=>{sites.splice(i,1);await save({sites});edit()})
 view.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  const url=web($('url').value)
  if(!url||sites.some(s=>s.url===url)||!$('name').value.trim())return alert('이름과 중복되지 않는 웹 주소를 확인하세요.')
  sites.push({name:$('name').value.trim(),url,on:sites.filter(s=>s.on).length<5})
  await save({sites});edit()
 }
}
$('home').onclick=home
const video=new URLSearchParams(location.search).get('v')
if(/^[\w-]{11}$/.test(video||''))watch({id:video,title:'YouTube'})
else if(new URLSearchParams(location.search).get('start')==='edit')edit()
else home()
