import {$,esc} from './lib.mjs'
import {confirmAction} from './confirm-action.mjs'

const origin='https://www.youtube.com'
const scope='https://www.googleapis.com/auth/youtube.'
const read=scope+'readonly',write=scope+'force-ssl'
const siteLinks=[
 ['재생목록','/feed/playlists'],['좋아요','/playlist?list=LL'],['구독','/feed/channels'],
 ['나중에 볼 동영상','/playlist?list=WL'],['계정 시청 기록','/feed/history']
]

export function createYoutubeAccount({show,isCurrent,getScreenSignal,openTab,watch,tube}){
 const scopes=chrome.runtime.getManifest().oauth2?.scopes||[]
 const canRead=scopes.includes(read)||scopes.includes(write)
 const canWrite=scopes.includes(write)
 let target,selection

 async function api(path,params,options={}){
  const {token}=await chrome.identity.getAuthToken({
   interactive:options.interactive===true,scopes:[options.write||!scopes.includes(read)?write:read]
  })
  if(!token)throw Error('auth')
  const response=await fetch('https://www.googleapis.com/youtube/v3/'+path+'?'+new URLSearchParams(params),{
   method:options.method||'GET',signal:AbortSignal.timeout(12000),
   headers:{Authorization:'Bearer '+token,...(options.body?{'Content-Type':'application/json'}:{})},
   body:options.body?JSON.stringify(options.body):undefined
  })
  if(response.status===401)await chrome.identity.removeCachedAuthToken({token})
  if(!response.ok)throw Error(String(response.status))
  return response.status===204?null:response.json()
 }
 function view(title){
  const id=show('tube',310,'<div class="row"><b>'+esc(title)+'</b><button id="account-back">‹ 검색</button></div><div id="yt-actions"></div><p id="yt-feedback" role="status"></p><div id="yt-items"></div><div id="yt-links"></div>')
  $('account-back').onclick=tube
  return id
 }
 function button(where,label,fn){
  const el=document.createElement('button')
  el.type='button'
  el.textContent=label
  where.append(el)
  el.onclick=async()=>{
   el.disabled=true
   try{await fn()}catch{if(el.isConnected)$('yt-feedback').textContent='요청을 완료할 수 없습니다. 연결 및 권한을 확인하거나 YouTube에서 계속하세요.'}
   finally{el.disabled=false}
  }
  return el
 }
 function links(){
  for(const [label,path] of siteLinks)button($('yt-links'),label+' ↗',()=>openTab(origin+path))
 }
 async function browse(section='playlists',interactive=false){
  const titles={playlists:'내 재생목록',likes:'좋아요 표시한 영상',subscriptions:'구독 채널',contents:selection?.title}
  const id=view(titles[section])
  for(const key of ['playlists','likes','subscriptions'])button($('yt-actions'),titles[key],()=>browse(key))
  links()
  if(!canRead){
   $('yt-feedback').textContent='계정 연동을 사용하려면 확장 프로그램에 YouTube OAuth 클라이언트를 설정하세요. 아래 링크에서 내 목록을 열 수 있습니다.'
   return
  }
  const config={
   playlists:['playlists',{mine:true,part:'snippet'}],
   likes:['videos',{myRating:'like',part:'snippet'}],
   subscriptions:['subscriptions',{mine:true,part:'snippet'}],
   contents:['playlistItems',{playlistId:selection?.id,part:'snippet'}]
  }
  const [path,params]=config[section]
  let next
  async function load(){
   const data=await api(path,{...params,maxResults:50,...(next?{pageToken:next}:{})},{interactive})
   if(!isCurrent(id))return
   $('yt-feedback').textContent=data.items?.length?'':'목록이 비어 있습니다.'
   for(const item of data.items||[]){
    const row=document.createElement('div')
    row.className='account-item'
    $('yt-items').append(row)
    const title=item.snippet.title
    if(section==='playlists'){
     button(row,title,()=>{selection={id:item.id,title};return browse('contents')})
     if(canWrite&&target)button(row,'영상 추가',async()=>{
      await api('playlistItems',{part:'snippet'},{write:true,interactive:true,method:'POST',body:{snippet:{playlistId:item.id,resourceId:{kind:'youtube#video',videoId:target.id}}}})
      if(isCurrent(id))$('yt-feedback').textContent='재생목록에 추가했습니다.'
     })
     if(canWrite)button(row,'목록 삭제',async()=>{
      if(!await confirmAction('“'+title+'” 재생목록을 YouTube에서 삭제할까요?',getScreenSignal()))return
      await api('playlists',{id:item.id},{write:true,interactive:true,method:'DELETE'})
      if(isCurrent(id))row.remove()
     })
    }else if(section==='subscriptions'){
     const channel=item.snippet.resourceId?.channelId
     if(channel)button(row,title,()=>openTab(origin+'/channel/'+encodeURIComponent(channel)))
    }else{
     const videoId=section==='likes'?item.id:item.snippet.resourceId?.videoId
     if(!/^[\w-]{11}$/.test(videoId||''))continue
     button(row,title,()=>watch({id:videoId,title}))
     if(canWrite)button(row,section==='likes'?'좋아요 취소':'목록에서 제거',async()=>{
      if(!await confirmAction('“'+title+'” 항목을 이 목록에서 제거할까요?',getScreenSignal()))return
      if(section==='likes')await api('videos/rate',{id:videoId,rating:'none'},{write:true,interactive:true,method:'POST'})
      else await api('playlistItems',{id:item.id},{write:true,interactive:true,method:'DELETE'})
      if(isCurrent(id))row.remove()
     })
    }
   }
   next=data.nextPageToken
   if(next){
    const more=button($('yt-items'),'더 보기',async()=>{await load();more.remove()})
   }
  }
  $('yt-feedback').textContent='계정 목록 확인 중…'
  try{await load()}catch{
   if(!isCurrent(id))return
   $('yt-feedback').textContent='계정 연결 또는 조회 권한을 확인하세요.'
   button($('yt-actions'),'계정 연결 · 다시 확인',()=>browse(section,true))
   return
  }
  if(!isCurrent(id)||!canWrite)return
  if(section==='playlists'){
   const nameInput=document.createElement('input')
   nameInput.placeholder='새 비공개 재생목록 이름'
   nameInput.setAttribute('aria-label',nameInput.placeholder)
   nameInput.maxLength=150
   $('yt-actions').append(nameInput)
   button($('yt-actions'),'비공개 목록 만들기',async()=>{
   const name=nameInput.value.trim()
   if(!name)return
   await api('playlists',{part:'snippet,status'},{write:true,interactive:true,method:'POST',body:{snippet:{title:name},status:{privacyStatus:'private'}}})
   if(isCurrent(id))await browse()
   })
  }
  if(target)button($('yt-actions'),'선택한 영상 좋아요',async()=>{
   await api('videos/rate',{id:target.id,rating:'like'},{write:true,interactive:true,method:'POST'})
   if(isCurrent(id))$('yt-feedback').textContent='좋아요에 추가했습니다.'
  })
 }
 return video=>{target=/^[\w-]{11}$/.test(video?.id||'')?video:null;return browse()}
}
