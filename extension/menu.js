import {$,esc,get,save,logo,web,yt,theme,compose} from './lib.mjs'
import {readFeed,searchVideos} from './services.mjs'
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
chrome.storage.onChanged.addListener(c=>{if(c.theme)theme(c.theme.newValue)})
document.querySelector('main').hidden=false
const view=$('view'),openTab=url=>chrome.tabs.create({url})
const {mailAccount}=await chrome.storage.local.get({mailAccount:0})
const gmail='https://mail.google.com/mail/u/'+mailAccount+'/'
let page=0,query='',results=[],draft=(await session.get('draft')).draft||{to:'',subject:'',body:''}
function show(tab,height,html){
 page++
 for(const id of ['home','tube','mail'])$(id).setAttribute('aria-pressed',String(tab===id))
 view.innerHTML=html
 view.scrollTop=0
 document.querySelector('main').style.height=height+'px'
 if(top!==self)parent.postMessage(height,'*')
}
$('close').onclick=()=>top===self?window.close():parent.postMessage('close','*')
onkeydown=e=>{
 const toggle=e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyM'
 if(e.key!=='Escape'&&!toggle)return
 e.preventDefault()
 if(!e.repeat)$('close').click()
}
function home(){
 show('home',210,'<div class="row"><b>고정 사이트</b><button id="edit">편집</button></div><div class="grid">'+sites.map(s=>'<button>'+logo(s)+esc(s.name)+'</button>').join('')+'</div>')
 view.querySelectorAll('.grid button').forEach((b,i)=>b.onclick=()=>openTab(sites[i].url))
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
function write(){
 show('mail',365,'<div class="row"><b>새 메일</b><button id="list">받은편지함</button></div><input id="to" placeholder="받는 사람"><input id="subject" placeholder="제목"><textarea id="body" placeholder="내용"></textarea><div class="row"><button id="clear">초안 지우기</button><button class="blue" id="continue">Gmail에서 계속 ↗</button></div>')
 for(const k of Object.keys(draft)){
  $(k).value=draft[k]
  $(k).oninput=()=>{draft[k]=$(k).value;session.set({draft})}
 }
 $('list').onclick=()=>mail()
 $('clear').onclick=()=>{if(confirm('초안을 지울까요?')){draft={to:'',subject:'',body:''};session.remove('draft');write()}}
 $('continue').onclick=async()=>{
  try{await openTab(compose(draft,mailAccount))}catch{alert('작성창을 열 수 없습니다. 초안은 유지됩니다.')}
 }
}
const sample=[['디자인 팀','내일 회의 자료','10:24'],['여행 노트','이번 주 산책 코스','09:31'],['Chust','빠른 메뉴 시작하기','어제']]
async function inbox(interactive){
 if(prefs.demo)return sample
 if(!chrome.runtime.getManifest().oauth2)return readFeed(mailAccount)
 const {token}=await chrome.identity.getAuthToken({interactive})
 async function api(path){
  const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{headers:{Authorization:'Bearer '+token}})
  if(r.status===401)await chrome.identity.removeCachedAuthToken({token})
  if(!r.ok)throw Error()
  return r.json()
 }
 const list=await api('messages?labelIds=INBOX&labelIds=UNREAD&maxResults=10')
 return Promise.all((list.messages||[]).map(async m=>{
  const data=await api('messages/'+m.id+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject')
  const field=k=>data.payload.headers.find(h=>h.name.toLowerCase()===k)?.value
  return [field('from')||'알 수 없음',field('subject')||'(제목 없음)',new Date(+data.internalDate).toLocaleDateString(),m.threadId]
 }))
}
async function mail(interactive=false){
 show('mail',245,'<div class="row"><b>Gmail</b><button id="write">새 메일</button></div><p id="state">받은편지함 확인 중…</p><button id="connect" class="blue">계정 연결</button> <button id="external">Gmail 열기 ↗</button>')
 const id=page
 $('write').onclick=write
 if(!chrome.runtime.getManifest().oauth2)$('connect').textContent='다시 확인'
 $('connect').onclick=()=>mail(true)
 $('external').onclick=()=>openTab(gmail)
 let rows
 try{rows=await inbox(interactive)}catch{
  if(id===page)$('state').textContent=chrome.runtime.getManifest().oauth2?'연결되지 않았습니다. 계정 및 권한을 확인하세요.':'메일을 읽을 수 없습니다. Gmail에 로그인한 뒤 다시 확인하세요. 계정에 따라 OAuth 연결이 필요합니다.'
  return
 }
 if(id!==page)return
 show('mail',310,'<div class="row"><b>안 읽은 메일 '+(prefs.demo?'· 체험':'')+'</b><button class="blue" id="write">새 메일</button></div><input id="filter" placeholder="보낸 사람 또는 제목 검색">'+rows.map(([a,b,c])=>'<button class="letter"><b>'+esc(a)+'</b><span>'+esc(b)+'</span><small>'+esc(c)+'</small></button>').join('')+'<p id="none">표시할 메일이 없습니다.</p>')
 $('write').onclick=write
 const letters=[...view.querySelectorAll('.letter')]
 letters.forEach((el,i)=>el.onclick=()=>{
  if(prefs.demo)return alert(rows[i][1]+' · 예시 메일입니다.')
  openTab(gmail+'#inbox'+(rows[i][3]?'/'+rows[i][3]:''))
 })
 $('filter').oninput=()=>{
  letters.forEach(el=>el.hidden=!el.textContent.toLowerCase().includes($('filter').value.toLowerCase()))
  $('none').hidden=letters.some(el=>!el.hidden)
 }
 $('filter').oninput()
}
function tube(message='검색어 또는 YouTube 링크를 입력하세요.'){
 show('tube',295,'<form class="row"><input id="q" placeholder="YouTube 검색 또는 링크"><button id="find" class="blue">검색</button></form><p id="status"></p><div id="results"></div><button id="outside">YouTube에서 열기 ↗</button>')
 $('q').value=query
 $('q').focus()
 $('outside').onclick=()=>openTab('https://www.youtube.com/results?search_query='+encodeURIComponent($('q').value))
 $('status').textContent=results.length?(prefs.demo?'체험 결과':''):message
 $('results').innerHTML=results.map(r=>'<button class="result">'+(r.demo?'<i>▶</i>':'<img width="120" height="70" src="https://i.ytimg.com/vi/'+r.id+'/default.jpg" alt="">')+'<span>'+esc(r.title)+'</span></button>').join('')
 view.querySelectorAll('.result').forEach((el,i)=>el.onclick=()=>watch(results[i]))
 view.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  const term=$('q').value.trim()
  if(!term)return
  query=term
  const video=yt(query)
  if(video)return watch({id:video,title:'YouTube'})
  results=[]
  if(/^https?:/i.test(query))return tube('영상 링크를 확인하세요.')
  if(prefs.demo){results=[{demo:true,title:query+' · 미리보기'}];return tube()}
  const id=page
  $('status').textContent='검색 중…'
  $('find').disabled=true
  try{
   const {apiKey}=await session.get('apiKey')
   if(id!==page)return
   const videos=await searchVideos(query,apiKey)
   if(id!==page)return
   results=videos
   tube('검색 결과가 없습니다.')
  }catch{if(id===page)tube('검색 결과를 불러올 수 없습니다. YouTube에서 직접 열어 보세요.')}
 }
}
function watch(r){
 const url='https://www.youtube.com/watch?v='+r.id
 show('tube',405,'<div class="row"><button id="back">‹ 검색</button><span>'+esc(r.title)+'</span></div><div id="screen"></div><div class="row"><button id="copy">링크 복사</button><button id="ytopen">YouTube에서 열기 ↗</button></div>')
 $('back').onclick=()=>tube()
 $('ytopen').onclick=()=>openTab(r.demo?'https://www.youtube.com/':url)
 $('copy').disabled=!!r.demo
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('copy').textContent='복사됨'}catch{prompt('영상 링크',url)}}
 if(r.demo){$('screen').textContent='체험 화면 · 실제 시청은 영상 링크를 입력하세요.';return}
 if($('screen').clientWidth<200||innerHeight<200){$('screen').textContent='창을 넓히거나 YouTube에서 열어 주세요.';return}
 const frame=document.createElement('iframe')
 frame.title='YouTube'
 frame.allowFullscreen=true
 frame.referrerPolicy='strict-origin-when-cross-origin'
 frame.src='https://www.youtube.com/embed/'+r.id
 $('screen').append(frame)
}
$('home').onclick=home
$('mail').onclick=()=>mail()
$('tube').onclick=()=>tube()
const video=new URLSearchParams(location.search).get('v')
if(/^[\w-]{11}$/.test(video||''))watch({id:video,title:'YouTube'})
else if(new URLSearchParams(location.search).get('start')==='edit')edit()
else home()
