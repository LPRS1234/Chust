import {$,esc,yt} from './lib.mjs'
import {searchVideos,youtubeHomeVideos} from './services.mjs'
import {confirmAction} from './confirm-action.mjs'

const site = 'https://www.youtube.com'
const validId = id => typeof id === 'string' && /^[\w-]{11}$/.test(id)
const urlFor = id => site + '/watch?v=' + id
const formatTime = seconds => {
  const n = Math.max(0,Math.floor(seconds || 0))
  return Math.floor(n/60) + ':' + String(n%60).padStart(2,'0')
}
async function request(type, fields = {}) {
  const response = await chrome.runtime.sendMessage({type,...fields})
  if (!response || response.error) throw Error(response?.error || '연결할 수 없습니다.')
  return response.data
}
export function createVideoMenu({show,isCurrent,getScreenSignal,openTab,prefs,account}) {
  let query = '', results = [], searchStatus = '검색어 또는 YouTube 링크를 입력하세요.'
  const topics = ['홈','게임','뉴스','라이브','음악','스포츠','요리','여행']
  let topic = topics[0], feed = []
  let filter = null, favorites = [], libraryRevision = 0
  const status = text => { if ($('video-status')) $('video-status').textContent = text }
  function handle(element, fn, token) {
    element.onclick = async () => {
      try { await fn() }
      catch { if (isCurrent(token)) status('작업을 완료할 수 없습니다. 다시 시도해 주세요.') }
    }
  }
  function nav(active) {
    return '<nav class="video-nav" aria-label="YouTube 메뉴">' +
      [['home','탐색'],['search','검색'],['account','내 계정'],['favorites','즐겨찾기'],['history','기록']].map(([key,label]) =>
        '<button data-video-nav="'+key+'" '+(key === active ? 'aria-current="page"' : '')+'>'+label+'</button>').join('')+'</nav>'
  }
  function bindNav() {
    for (const el of document.querySelectorAll('[data-video-nav]')) el.onclick = () => {
      const key = el.dataset.videoNav
      if (key === 'account') account()
      else if (key === 'home' || key === 'search') tube(key)
      else libraryView(key)
    }
  }
  async function loadLibrary(token, fields = {}) {
    const revision = ++libraryRevision
    const data = await request('videoLibrary', fields)
    if (!isCurrent(token) || revision !== libraryRevision) return
    favorites = data.favorites
    return data
  }
  function heart(video) {
    if (!validId(video.id)) return ''
    const saved = favorites.some(item => item.id === video.id)
    const label = saved ? '즐겨찾기 해제' : '즐겨찾기 추가'
    return '<button class="video-heart" data-heart="'+video.id+'" aria-label="'+label+'" title="'+label+
      '" aria-pressed="'+saved+'">'+(saved ? '♥' : '♡')+'</button>'
  }
  function bindHearts(items, token, updated) {
    for (const el of document.querySelectorAll('[data-heart]')) handle(el, async () => {
      const video = items.find(item => item.id === el.dataset.heart)
      el.disabled = true
      try {
        if (await loadLibrary(token,{action:'favorite',video,enabled:el.getAttribute('aria-pressed') !== 'true'})) updated()
      } finally { el.disabled = false }
    }, token)
  }
  function rows(items, source, token, back) {
    $('results').innerHTML = items.map(item => {
      const stamp = source === 'history' ? new Date(item.playedAt).toLocaleString() : ''
      const details = [item.channel,stamp,source === 'favorites' && (item.folder || '기본 폴더')].filter(Boolean).join(' · ')
      const thumbnail = '<div class="video-cover">'+(item.demo ? '<i>▶</i>' :
        '<img loading="lazy" alt="" src="https://i.ytimg.com/vi/'+esc(item.id)+'/mqdefault.jpg">')+
        (item.duration ? '<small>'+esc(item.duration)+'</small>' : '')+'</div>'
      return '<div class="video-row"><button class="result">'+thumbnail+'<span>'+esc(item.title)+
        (details ? '<small>'+esc(details)+'</small>' : '')+'</span></button>'+heart(item)+
        (source === 'favorites' ? '<button data-move="'+esc(item.id)+'">이동</button>' : '')+
        (source === 'history' ? '<button data-remove="'+esc(item.id)+'">제거</button>' : '')+'</div>'
    }).join('')
    const single = source === 'search' || source === 'home'
    document.querySelectorAll('.result').forEach((el,i) => el.onclick = () =>
      play(single ? [items[i]] : [...items.slice(i),...items.slice(0,i)],0,back))
    bindHearts(items,token,single ? () => rows(items,source,token,back) : back)
  }
  function openYoutubeHome(){
    topic = topics[0]
    feed = []
    tube()
  }
  function tube(mode='home',scrollTop=0) {
    const token = show('tube',500,`
      <div class="video-top"><img src="logo.png" alt="">${nav(mode)}
        <form class="video-search" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input id="q" aria-label="YouTube 검색 또는 링크" placeholder="유튜브 검색 또는 링크">
          <button id="find" aria-label="검색"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button>
        </form>
        <button id="expand-video" title="전체화면" aria-label="전체화면"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg></button>
        <button id="reset-video" title="유튜브 홈으로" aria-label="유튜브 홈으로"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m2 9 8-7 8 7m-14-2v10h4v-5h4v5h4V7"/></svg></button>
        <button id="outside" title="YouTube에서 열기" aria-label="YouTube에서 열기">↗</button>
      </div>
      <div id="discover">
        <button id="yt-home" aria-label="YouTube 홈"><svg viewBox="0 0 30 21" aria-hidden="true"><rect width="30" height="21" rx="6" fill="#ff0033"/><path fill="white" d="M12 6v9l8-4.5z"/></svg>YouTube</button>
        <div class="topics">${topics.map(t=>'<button aria-pressed="'+(topic===t)+'">'+t+'</button>').join('')}</div>
      </div>
      <p id="status" role="status"></p><div id="results"></div><p id="video-status" role="status"></p>`)
    bindNav()
    const q = $('q'), submit = $('find')
    q.value = mode==='home' ? '' : query
    q.focus()
    let seq = 0, composing = false
    const render = () => {
      const home = mode==='home'
      $('discover').hidden = !home
      for(const button of document.querySelectorAll('[data-video-nav]')){
        if(button.dataset.videoNav===mode) button.setAttribute('aria-current','page')
        else button.removeAttribute('aria-current')
      }
      $('status').textContent = home ? feedStatus : searchStatus
      rows(home ? feed : results,mode,token,()=>tube(mode,listPosition))
    }
    let feedStatus = '', listPosition = scrollTop
    $('view').addEventListener('scroll',()=>{listPosition=$('view').scrollTop},{signal:getScreenSignal()})
    $('reset-video').onclick = openYoutubeHome
    $('expand-video').hidden = !document.fullscreenEnabled
    handle($('expand-video'),()=>document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),token)
    $('yt-home').onclick = openYoutubeHome
    for(const button of document.querySelectorAll('.topics button'))button.onclick = () => {
      topic = button.textContent
      feed = []
      tube()
    }
    async function discover(){
      if(prefs.demo){
        feed = (topic==='전체' ? topics.slice(1) : [topic]).map(title=>({demo:true,title,channel:'체험 미리보기'}))
        return render()
      }
      feedStatus = '영상을 불러오는 중…'
      render()
      const current = () => isCurrent(token) && mode==='home'
      try{
        const videos = topic===topics[0] ? await youtubeHomeVideos(getScreenSignal()) : await searchVideos(topic)
        if(!current())return
        feed = videos
        feedStatus = videos.length ? '' : topic===topics[0]
          ? '홈에 표시할 영상이 없습니다. ↗ 버튼으로 YouTube 로그인을 확인하거나 다른 주제를 선택하세요.'
          : '표시할 영상이 없습니다. 다른 주제를 선택해 주세요.'
      }catch{
        if(!current())return
        feedStatus = '영상을 불러올 수 없습니다. 주제를 다시 선택하거나 YouTube에서 열어 보세요.'
      }
      render()
    }
    render()
    const selected = document.querySelector('.topics [aria-pressed=true]')
    if(mode==='home')selected.parentElement.scrollLeft = selected.offsetLeft - selected.parentElement.clientWidth/2
    $('view').scrollTop = scrollTop
    if(mode==='home' && !feed.length)void discover()
    loadLibrary(token).then(data => { if (data) render() }).catch(() => {})
    handle($('outside'),() => openTab(!q.value.trim() ? site : yt(q.value) ? urlFor(yt(q.value)) : site+'/results?search_query='+encodeURIComponent(q.value.trim())),token)
    q.addEventListener('compositionstart',() => { composing = true })
    q.addEventListener('compositionend',() => { composing = false })
    q.onkeydown = e => {
      if (e.key === 'Enter' && (composing || e.isComposing || e.keyCode === 229)) e.preventDefault()
    }
    q.oninput = () => {
      mode = 'search'
      seq++
      submit.disabled = false
      query = q.value
      results = []
      searchStatus = ''
      $('status').textContent = ''
      render()
    }
    q.form.onsubmit = async event => {
      event.preventDefault()
      const term = q.value.trim()
      if (!term || composing || submit.disabled) return
      query = term
      const id = yt(term)
      if (id) return play([{id,title:'YouTube'}],0,()=>tube('search'))
      if (/^(?:[a-z][\w+.-]*:\/|www\.|(?:m\.)?youtube\.com(?:\/|$)|youtu\.be(?:\/|$))/i.test(term)) {
        $('status').textContent = searchStatus = '영상 링크를 확인하세요.'
        return
      }
      if (prefs.demo) {
        results = [{demo:true,title:query+' · 미리보기'}]
        searchStatus = '체험 결과'
        return tube('search')
      }
      const requestId = ++seq
      const current = () => isCurrent(token) && seq === requestId
      submit.disabled = true
      $('status').textContent = '검색 중…'
      try {
        const {apiKey} = await chrome.storage.session.get('apiKey')
        if (!current()) return
        const found = await searchVideos(term,apiKey)
        if (!current()) return
        results = found
        searchStatus = found.length ? '' : '검색 결과가 없습니다.'
      } catch {
        if (!current()) return
        results = []
        searchStatus = '검색 결과를 불러올 수 없습니다. YouTube에서 직접 열어 보세요.'
      }
      submit.disabled = false
      $('status').textContent = searchStatus
      render()
    }
  }
  async function libraryView(source) {
    const saved = source === 'favorites', back = () => libraryView(source)
    const token = show('tube',345,nav(source)+'<div id="video-tools" class="video-actions"></div>'+
      '<div id="video-edit"></div><p id="video-status" role="status">불러오는 중…</p><div id="results"></div>')
    bindNav()
    let data
    try { data = await loadLibrary(token) }
    catch { if (isCurrent(token)) status('목록을 불러올 수 없습니다.'); return }
    if (!data) return
    const folders = [...new Set(['',...favorites.map(item => item.folder || '')])]
    if (filter !== null && !folders.includes(filter)) filter = null
    const options = folders.map((name,i) => '<option value="'+i+'">'+esc(name || '기본 폴더')+'</option>').join('')
    const items = saved ? favorites.filter(item => filter === null || (item.folder || '') === filter) : data.history
    $('video-tools').innerHTML = (saved ? '<select id="video-folder" aria-label="폴더 필터"><option value="all">모든 폴더</option>'+options+'</select>' : '')+
      '<button id="play-all" '+(items.length ? '' : 'disabled')+'>전체 재생</button>'+
      (!saved && items.length ? '<button id="history-clear">기록 전체 삭제</button>' : '')
    if (saved) {
      $('video-folder').value = filter === null ? 'all' : String(folders.indexOf(filter))
      $('video-folder').onchange = e => { filter = folders[e.target.value] ?? null; back() }
    }
    $('play-all').onclick = () => play(items,0,back)
    status(items.length ? '' : (saved ? '이 폴더에 저장한 영상이 없습니다.' : '최근 30일 동안 재생한 영상이 없습니다.'))
    rows(items,source,token,back)
    async function update(fields) {
      await request('videoLibrary',fields)
      if (isCurrent(token)) back()
    }
    if ($('history-clear')) handle($('history-clear'),async () => {
      if (await confirmAction('이 기기의 시청 기록을 모두 지울까요?',getScreenSignal()))
        await update({action:'clearHistory'})
    },token)
    for (const el of document.querySelectorAll('[data-remove]'))
      handle(el,() => update({action:'removeHistory',id:el.dataset.remove}),token)
    for (const el of document.querySelectorAll('[data-move]')) el.onclick = () => {
      const item = favorites.find(video => video.id === el.dataset.move)
      $('video-edit').innerHTML = '<p>'+esc(item.title)+'</p><div class="video-actions">'+
        '<select id="move-folder" aria-label="옮길 폴더">'+options+'<option value="new">새 폴더…</option></select>'+
        '<input id="folder-name" maxlength="80" placeholder="새 폴더 이름" aria-label="새 폴더 이름" hidden>'+
        '<button id="save-folder">저장</button><button id="cancel-folder">취소</button></div>'
      const select = $('move-folder'), input = $('folder-name')
      select.value = String(folders.indexOf(item.folder || ''))
      select.onchange = () => { input.hidden = select.value !== 'new'; if (!input.hidden) input.focus() }
      handle($('save-folder'),() => {
        if (select.value === 'new' && !input.value.trim()) { input.focus(); return }
        return update({action:'move',id:item.id,folder:select.value === 'new' ? input.value.trim() : folders[select.value]})
      },token)
      $('cancel-folder').onclick = () => $('video-edit').replaceChildren()
      select.focus()
    }
  }
  function watch(video) { play([video],0,tube) }
  function play(queue,index,back,external) {
    const video = queue[index]
    if (!video?.demo && !validId(video?.id)) {
      searchStatus = '영상 링크를 확인하세요.'
      return tube()
    }
    const tabMode = !video.demo && (!!external || prefs.videoTarget === 'tab')
    const token = show('tube',405,'<div class="row"><button id="back">‹ 목록</button><span id="video-title">'+esc(video.title)+'</span><div id="watch-heart"></div></div>'+
      '<div id="screen"></div><div id="video-controls" class="video-actions"></div><div class="video-actions">'+
      '<button id="copy">링크 복사</button><button id="ytopen">YouTube에서 열기 ↗</button>'+
      (!video.demo ? '<button id="video-account">계정에 저장</button>' : '')+
      '</div><p id="video-status" role="status"></p>')
    const signal = getScreenSignal(), screen = $('screen')
    $('back').onclick = () => back()
    const renderHeart = () => {
      $('watch-heart').innerHTML = heart(video)
      bindHearts([video],token,renderHeart)
    }
    renderHeart()
    loadLibrary(token).then(data => { if (data) renderHeart() }).catch(() => {})
    if ($('video-account')) $('video-account').onclick = () => account(video)
    $('copy').disabled = !!video.demo
    handle($('copy'),async () => {
      const url = urlFor(video.id)
      try { await navigator.clipboard.writeText(url); if (isCurrent(token)) $('copy').textContent = '복사됨' }
      catch { if (isCurrent(token)) { status(url); const range = document.createRange(); range.selectNodeContents($('video-status')); getSelection().removeAllRanges(); getSelection().addRange(range) } }
    },token)
    let time = 0, handleTab = external, recorded = false
    handle($('ytopen'), async () => {
      if (video.demo) return openTab(site)
      if (handleTab) {
        try { return await request('videoTabAction',{...handleTab,action:'focus'}) } catch {}
      }
      const url = urlFor(video.id) + (time >= 1 ? '&t='+Math.floor(time)+'s' : '')
      // Leave the iframe playing if Chrome fails to open the destination.
      const tab = await request('videoTabStart',{queue,index,time,focus:true,newTab:true}).catch(async () => {
        await openTab(url)
        return null
      })
      if (isCurrent(token)) {
        if (tab) play(queue,index,back,tab)
        else { screen.replaceChildren(); screen.textContent = 'YouTube에서 열었습니다.' }
      }
    },token)
    if (video.demo) { screen.textContent = '체험 화면 · 실제 시청은 영상 링크를 입력하세요.'; return }
    const controls = $('video-controls')
    if (queue.length > 1) controls.innerHTML = '<button id="previous-video" '+(index ? '' : 'disabled')+'>이전</button>'+
      '<span>'+ (index+1)+' / '+queue.length+'</span><button id="next-video" '+(index+1 < queue.length ? '' : 'disabled')+'>다음</button>'
    for (const [id,step] of [['previous-video',-1],['next-video',1]]) if ($(id)) handle($(id), async () => {
      if (!tabMode) return play(queue,index+step,back)
      if (!handleTab) return
      await request('videoTabAction',{...handleTab,index,action:step === 1 ? 'next' : 'previous'})
      if (isCurrent(token)) play(queue,index+step,back,handleTab)
    },token)
    if (tabMode) {
      screen.classList.add('video-tab')
      screen.textContent = '시청 탭에 연결 중…'
      async function connect() {
        handleTab ??= await request('videoTabStart',{queue,index,focus:prefs.videoFocus})
        if (!isCurrent(token)) return
        controls.insertAdjacentHTML('beforeend','<button id="toggle-video" disabled>재생</button><span id="video-time"></span><input id="video-seek" type="range" aria-label="재생 위치" min="0" value="0" disabled>')
        const toggle = $('toggle-video'), seek = $('video-seek')
        const control = (action,time) => request('videoTabAction',{...handleTab,index,action,time})
        handle(toggle,async () => { await control('toggle'); await refresh() },token)
        seek.onchange = () => control('seek',Number(seek.value)).catch(() => status('시청 탭에서 재생 위치를 조절해 주세요.'))
        let timer
        async function refresh() {
          let result
          try { result = await control('state') } catch {}
          if (!isCurrent(token)) return
          if (result && result.index !== index) return play(queue,result.index,back,handleTab)
          const state = result?.state
          screen.textContent = state ? 'YouTube 탭에서 재생 중인 영상' : 'YouTube에서 열어 플레이어를 조작하세요.'
          toggle.disabled = !state
          seek.disabled = !state?.duration
          if (!state) return
          time = state.time
          toggle.textContent = state.playing ? '일시정지' : '재생'
          $('video-time').textContent = formatTime(time)+' / '+formatTime(state.duration)
          seek.max = state.duration
          if (document.activeElement !== seek) seek.value = time
        }
        async function poll() { await refresh(); if (isCurrent(token)) timer = setTimeout(poll,800) }
        signal.addEventListener('abort',() => clearTimeout(timer),{once:true})
        await poll()
      }
      connect().catch(() => { if (isCurrent(token)) screen.textContent = '시청 탭에 연결할 수 없습니다. YouTube에서 열어 주세요.' })
      return
    }
    if (screen.clientWidth < 200) { screen.textContent = '창을 넓히거나 YouTube에서 열어 주세요.'; return }
    const frame = document.createElement('iframe'), key = crypto.randomUUID()
    frame.title = video.title
    frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture'
    frame.allowFullscreen = true
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.src = site+'/embed/'+video.id+'?autoplay=1&playsinline=1'
    function bind() {
      frame.contentWindow?.postMessage({type:'chustVideoCommand',action:'bind',id:video.id,key},site)
    }
    frame.addEventListener('load',bind,{signal})
    window.addEventListener('message', e => {
      const m = e.data
      if (e.origin !== site || e.source !== frame.contentWindow || m?.id !== video.id) return
      if (m.type === 'chustVideoReady') return bind()
      if (m.type !== 'chustVideoMedia' || m.key !== key) return
      if (Number.isFinite(m.time)) time = m.time
      if (!recorded && m.playing) {
        recorded = true
        request('videoLibrary',{action:'played',video:{...video,title:m.title || video.title}}).catch(() => { recorded = false })
      }
      if (m.event === 'ended' && recorded && index+1 < queue.length) play(queue,index+1,back)
    },{signal})
    screen.append(frame)
  }
  return {tube,watch,openYoutubeHome}
}
