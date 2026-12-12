import {$,get,save,theme,logo,esc,web,yt} from './lib.mjs'
const p=await get(),side=document.querySelector('aside'),v=$('wall')
theme(p.theme)
globalThis.chustLauncher=$('quick')
const dateFormat=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'long'})
let clockTimer
function updateTime(){
 clearTimeout(clockTimer)
 if(document.hidden)return
 const now=new Date()
 $('clock').textContent=[now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
 $('today').textContent=dateFormat.format(now)
 clockTimer=setTimeout(updateTime,60000-now.getTime()%60000)
}
updateTime()
document.addEventListener('visibilitychange',updateTime)
function settings(){
 globalThis.dismiss?.()
 side.hidden=!side.hidden
 side.inert=side.hidden
 $('settings').setAttribute('aria-expanded',String(!side.hidden))
 document.body.classList.toggle('settings',!side.hidden)
 if(!side.hidden)$('exit').focus()
 else $('settings').focus()
}
function menu(video=''){
 if(!side.hidden)settings()
 globalThis.chust('',video)
}
$('settings').onclick=$('exit').onclick=settings
$('quick').onclick=()=>menu()
$('manage').onclick=()=>{settings();globalThis.chust('','','edit')}
const tab=await chrome.tabs.getCurrent()
chrome.runtime.onMessage.addListener((msg,s,respond)=>{
 if(!tab)return
 if(msg.settings===tab.id)settings()
 else if(msg.toggle===tab.id)menu()
 else return
 respond(true)
})
onkeydown=e=>{
 if(e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyM'){
  e.preventDefault()
  if(!e.repeat)menu()
 }
 if(e.key==='Escape'){
  if(!side.hidden)settings()
 }
}
$('search').onsubmit=e=>{
 e.preventDefault()
 const q=$('term').value.trim()
 if(q)location.href=web(q)||'https://www.google.com/search?q='+encodeURIComponent(q)
}
function render(){
 const chosen=p.sites.filter(site=>site.on)
 const links=chosen.slice(0,5).map(site=>{
  const link=document.createElement('a')
  link.href=site.url
  link.title=site.name
  link.innerHTML=logo(site)+'<span>'+esc(site.name)+'</span>'
  return link
 })
 $('favorites').replaceChildren(...links)
 $('site-count').textContent=chosen.length+' / 5'
 $('sites').innerHTML=p.sites.map((s,i)=>'<div class="row item"><input type="checkbox" aria-label="'+esc(s.name)+'" '+(s.on?'checked':chosen.length>=5?'disabled':'')+'>'+logo(s)+'<span>'+esc(s.name)+'</span><button aria-label="위로" '+(!i?'disabled':'')+'>↑</button><button aria-label="아래로" '+(i===p.sites.length-1?'disabled':'')+'>↓</button></div>').join('')
 ;[...$('sites').children].forEach((row,i)=>{
  if(new URL(p.sites[i].url).hostname==='github.com')row.classList.add('github')
  row.firstChild.onchange=e=>{p.sites[i].on=e.target.checked;save({sites:p.sites})}
  row.querySelectorAll('button').forEach((b,n)=>b.onclick=()=>{
   const j=i+(n?1:-1)
   ;[p.sites[i],p.sites[j]]=[p.sites[j],p.sites[i]]
   save({sites:p.sites})
  })
 })
}
render()
chrome.storage.onChanged.addListener((c,area)=>{
 if(area!=='local')return
 if(c.sites){p.sites=c.sites.newValue;render()}
 if(c.theme)applyTheme(c.theme.newValue)
})
function applyTheme(mode){
 theme(mode)
 for(const input of $('theme').querySelectorAll('input'))input.checked=input.value===mode
}
applyTheme(p.theme)
$('theme').onchange=e=>save({theme:e.target.value})
for(const key of ['auto','loop']){
 $(key).checked=p[key]
 $(key).onchange=e=>{p[key]=e.target.checked;save({[key]:p[key]});v.loop=p.loop}
}
$('video').onsubmit=e=>{
 e.preventDefault()
 const id=yt($('link').value)
 if(id)menu(id)
 else alert('YouTube 영상 주소를 확인하세요.')
}
$('videoTarget').value=p.videoTarget
$('videoTarget').onchange=e=>{
 $('videoFocus').disabled=e.target.value!=='tab'
 save({videoTarget:e.target.value})
}
$('videoFocus').disabled=p.videoTarget!=='tab'
$('videoFocus').checked=p.videoFocus
$('videoFocus').onchange=()=>save({videoFocus:$('videoFocus').checked})
const db=new Promise((resolve,reject)=>{
 const req=indexedDB.open('wallpaper',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('files')
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
})
async function media(file){
 const conn=await db
 return new Promise((resolve,reject)=>{
  const tx=conn.transaction('files','readwrite'),store=tx.objectStore('files')
  const r=file===undefined?store.get(1):file?store.put(file,1):store.delete(1)
  tx.oncomplete=()=>resolve(r.result)
  tx.onabort=()=>reject(tx.error)
 })
}
function info(s){$('info').textContent=s}
function volume(){
 v.volume=Number($('volume').value)/100
 $('amount').textContent=$('volume').value+'%'
}
$('volume').value=p.volume
volume()
$('volume').oninput=()=>{volume();save({volume:+$('volume').value})}
$('mute').onchange=e=>v.muted=e.target.checked
v.loop=p.loop
v.onplay=()=>$('play').textContent='일시정지'
v.onpause=()=>$('play').textContent='재생'
v.onerror=()=>info('이 영상은 재생할 수 없습니다. 다른 파일을 선택하세요.')
async function play(){
 try{await v.play()}catch{info('재생 버튼을 누르거나 다른 파일을 선택하세요.')}
}
let resume=false
document.onvisibilitychange=()=>{
 if(document.hidden){resume=!v.paused;v.pause()}
 else if(resume){resume=false;play()}
}
function apply(file,start){
 resume=false
 v.pause()
 if(v.src)URL.revokeObjectURL(v.src)
 v.removeAttribute('src')
 v.load()
 $('play').disabled=!file
 if(!file){info('기본 배경');return}
 info(file.name)
 v.src=URL.createObjectURL(file)
 $('mute').checked=v.muted=true
 if(start&&!document.hidden)play()
 else resume=start
}
$('play').onclick=()=>v.paused?play():v.pause()
$('file').onchange=async e=>{
 const f=e.target.files[0]
 if(!f)return
 e.target.value=''
 if(!v.canPlayType(f.type))return info('지원하지 않는 형식입니다.')
 const probe=document.createElement('video')
 const src=URL.createObjectURL(f)
 const valid=await new Promise(resolve=>{
  probe.onloadeddata=()=>resolve(true)
  probe.onerror=()=>resolve(false)
  probe.src=src
 })
 URL.revokeObjectURL(src)
 if(!valid)return info('파일을 읽을 수 없습니다. 기존 배경을 유지합니다.')
 apply(f,true)
 try{await media(f)}catch{info('저장 공간이 부족하거나 파일을 저장할 수 없습니다.')}
}
$('reset').onclick=async()=>{await media(null);apply(null,false)}
try{apply(await media(),p.auto)}catch{info('배경을 불러올 수 없습니다.')}
