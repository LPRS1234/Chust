import {$,get,save,theme,logo,esc,web,yt} from './lib.mjs'
const p=await get(),side=document.querySelector('aside'),arc=$('arc'),v=$('wall')
theme(p.theme)
function closeArc(){
 arc.hidden=true
 arc.inert=true
 $('edge').setAttribute('aria-expanded','false')
}
function settings(){
 closeArc()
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
 closeArc()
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
 if(e.altKey&&e.code==='KeyM'){e.preventDefault();menu()}
 if(e.key==='Escape'){
  if(!side.hidden)settings()
  else if(!arc.hidden){closeArc();$('edge').focus()}
 }
}
$('search').onsubmit=e=>{
 e.preventDefault()
 const q=$('term').value.trim()
 if(q)location.href=web(q)||'https://www.google.com/search?q='+encodeURIComponent(q)
}
function render(){
 const chosen=p.sites.filter(s=>s.on).slice(0,5)
 arc.innerHTML=chosen.map((s,i)=>{
  const a=chosen.length===1?0:(i/(chosen.length-1)-.5)*2.62
  return '<a target="_blank" rel="noopener" href="'+esc(s.url)+'" title="'+esc(s.name)+'" aria-label="'+esc(s.name)+'" style="right:'+Math.round(121*Math.cos(a)+3)+'px;top:'+Math.round(121*Math.sin(a)+125)+'px;--shortcut-delay:'+i*24+'ms">'+logo(s)+'</a>'
 }).join('')
 $('sites').innerHTML=p.sites.map((s,i)=>'<div class="row item"><input type="checkbox" aria-label="'+esc(s.name)+'" '+(s.on?'checked':chosen.length>=5?'disabled':'')+'>'+logo(s)+'<span>'+esc(s.name)+'</span><button aria-label="위로" '+(!i?'disabled':'')+'>↑</button><button aria-label="아래로" '+(i===p.sites.length-1?'disabled':'')+'>↓</button></div>').join('')
 ;[...$('sites').children].forEach((row,i)=>{
  row.firstChild.onchange=e=>{p.sites[i].on=e.target.checked;save({sites:p.sites})}
  row.querySelectorAll('button').forEach((b,n)=>b.onclick=()=>{
   const j=i+(n?1:-1)
   ;[p.sites[i],p.sites[j]]=[p.sites[j],p.sites[i]]
   save({sites:p.sites})
  })
 })
}
render()
$('edge').onclick=()=>{
 if(!arc.children.length){settings();$('sites').scrollIntoView();return}
 if(!arc.hidden)return closeArc()
 arc.hidden=false
 arc.inert=false
 $('edge').setAttribute('aria-expanded','true')
 arc.firstChild.focus()
}
arc.onkeydown=e=>{
 if(!e.key.startsWith('Arrow'))return
 e.preventDefault()
 const items=[...arc.children],d=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1
 items[(items.indexOf(e.target)+d+items.length)%items.length].focus()
}
document.addEventListener('pointerdown',e=>{if(!arc.contains(e.target)&&e.target!==$('edge'))closeArc()})
chrome.storage.onChanged.addListener((c,area)=>{
 if(area!=='local')return
 if(c.sites){p.sites=c.sites.newValue;render()}
 if(c.theme){theme(c.theme.newValue);$('theme').value=c.theme.newValue}
 if(c.demo)$('demo').checked=c.demo.newValue
})
$('theme').value=p.theme
$('theme').onchange=e=>save({theme:e.target.value})
for(const key of ['auto','loop','demo']){
 $(key).checked=p[key]
 $(key).onchange=e=>{p[key]=e.target.checked;save({[key]:p[key]});v.loop=p.loop}
}
$('video').onsubmit=e=>{
 e.preventDefault()
 const id=yt($('link').value)
 if(id)menu(id)
 else alert('YouTube 영상 주소를 확인하세요.')
}
$('keys').onsubmit=async e=>{
 e.preventDefault()
 const key=$('api').value.trim()
 await chrome.storage.session.set({apiKey:key})
 $('api').value=''
 $('keymsg').textContent=key?'이 세션에 적용했습니다. 빈칸으로 적용하면 해제됩니다.':'검색 키를 해제했습니다.'
}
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
 if(!file){info('사용 권한이 있는 로컬 영상을 선택하세요.');return}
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
