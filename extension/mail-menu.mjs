import {$,compose,esc} from './lib.mjs'
import {gmailBase,hasGmailOAuth} from './gmail-data.mjs'
import {confirmAction} from './confirm-action.mjs'

const filters = {all:'전체', today:'오늘', vip:'VIP', important:'중요'}
const maxAttachmentBytes = 25 * 1024 * 1024
const draftFields = ['to','subject','body']
const emptyDraft = () => ({to:'',subject:'',body:''})

export function matchesMail(row,filter,query,midnight = new Date().setHours(0,0,0,0)) {
  if (filter === 'today' && (!row.at || row.at < midnight)) return false
  if (filter === 'vip' && !row.vip) return false
  if (filter === 'important' && !(row.important || row.vip)) return false
  const sender = [row.name,row.address].join(' ').toLowerCase()
  const subject = (row.subject || '').toLowerCase()
  const all = [sender,subject,row.summary].join(' ').toLowerCase()
  const terms = query.toLowerCase().matchAll(/(?:(from|subject):)?(?:"([^"]+)"|(\S+))/g)
  for (const [,field,quoted,word] of terms) {
    const target = field === 'from' ? sender : field === 'subject' ? subject : all
    if (!target.includes(quoted ?? word)) return false
  }
  return true
}

export function recipients(value) {
  if (!value.trim()) return ''
  const addresses = value.split(',').map(address => address.trim())
  return addresses.every(address => /^[^\s@,]+@[^\s@,.]+(?:\.[^\s@,.]+)+$/u.test(address))
    ? addresses.join(', ') : null
}

function prettyTime(at) {
  return at && Number.isFinite(at) ? new Date(at).toLocaleString('ko-KR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : ''
}

function errorText(error,status) {
  if (error === 'auth') return 'Gmail에 로그인하고 계정의 읽기 권한을 확인하세요.'
  if (error === 'http') return 'Gmail 요청에 실패했습니다.' + (status ? ' (HTTP ' + status + ')' : '')
  if (error === 'network') return 'Gmail에 연결할 수 없습니다. 네트워크 연결을 확인하세요.'
  if (error === 'stale') return '계정이 변경되었습니다. 다시 확인하세요.'
  return '메일을 불러오지 못했습니다. 다시 확인하세요.'
}

function originalURL(row,selector) {
  if (!row.url || selector == null) return ''
  try {
    const url = new URL(row.url)
    if (url.href === gmailBase(selector) + url.hash && /^#inbox\/[a-f\d]+$/i.test(url.hash)) return url.href
  } catch {}
  return ''
}

export function createMailMenu({show,isCurrent,openTab,getScreenSignal}) {
  const session = chrome.storage.session
  const attachments = new Map()
  let activePage, account, demo, snapshot, query = '', filter = 'all'
  function screen(height,html) {
    activePage = show('mail',height,'<div class="mail-screen">' + html + '</div>')
    return activePage
  }
  function selector() {
    return snapshot?.selector ?? (demo || !hasGmailOAuth() ? account : null)
  }
  async function request(type,extra={}) {
    try {
      return await chrome.runtime.sendMessage({type,account,...extra}) || {ok:false,error:'network'}
    } catch {
      return {ok:false,error:'network'}
    }
  }
  async function open(url,id) {
    try { await openTab(url) }
    catch { if (isCurrent(id)) $('state').textContent = '탭을 열지 못했습니다. 다시 시도하세요.' }
  }

  function list() {
    const id = screen(snapshot ? 384 : 245,`
      <div class="mail-heading"><b>${demo ? '안 읽은 메일 · 체험' : '안 읽은 메일'}</b>
        <button id="write" class="blue">새 메일</button></div>
      <div class="mail-toolbar"><button id="external">Gmail 열기 ↗</button><button id="refresh">다시 확인</button>
        <button id="connect" hidden>계정 연결</button></div>
      <p id="state" role="status"></p>
      <div id="mail-items" hidden>
        <input id="filter" type="search" aria-label="가져온 메일 검색" placeholder="검색 · from:발신자 또는 subject:제목">
        <div id="mail-filters" class="mail-filters" aria-label="메일 필터"></div>
        <small id="mail-count"></small><div id="letters"></div><p id="none"></p>
        <button id="more-mail" hidden>Gmail에서 안 읽은 메일 더 보기 ↗</button>
      </div>`)
    $('external').onclick = () => open(selector() == null ? 'https://mail.google.com/' : gmailBase(selector()),id)
    $('refresh').onclick = () => refresh(id)
    $('connect').onclick = () => refresh(id,true)
    $('write').onclick = () => write()
    $('write').disabled = selector() == null
    if (!snapshot) return id
    $('mail-items').hidden = false
    const rows = snapshot.rows
    $('mail-count').textContent = (typeof selector() === 'string' ? selector() + ' · ' : '') +
      (snapshot.total == null ? '' : '안 읽음 ' + snapshot.total + '개 · ') + '가져온 목록 ' + rows.length + '개'
    $('more-mail').hidden = !snapshot.more
    $('more-mail').onclick = () => open(gmailBase(selector()) + '#search/in%3Ainbox%20is%3Aunread',id)
    $('letters').innerHTML = rows.map(row =>
      '<button class="letter"><b>' + esc(row.name || row.address || '보낸 사람 미상') + '</b><span>' +
      esc(row.subject || '(제목 없음)') + '</span>' + (row.vip ? '<small>VIP</small>' : row.important ? '<small>중요</small>' : '') +
      '<small>' + esc(prettyTime(row.at)) + '</small></button>').join('')
    const letters = Array.from($('letters').children)
    letters.forEach((button,i) => button.onclick = () => preview(rows[i]))
    for (const [key,label] of Object.entries(filters)) {
      const button = document.createElement('button')
      button.textContent = label
      button.dataset.filter = key
      button.onclick = () => { filter = key; applyFilter() }
      $('mail-filters').append(button)
    }
    function applyFilter() {
      query = $('filter').value
      for (const button of $('mail-filters').children)
        button.setAttribute('aria-pressed',String(button.dataset.filter === filter))
      rows.forEach((row,i) => letters[i].hidden = !matchesMail(row,filter,query))
      $('none').hidden = letters.some(el => !el.hidden)
      $('none').textContent = filter !== 'all' || query.trim() ? '조건에 맞는 메일이 없습니다.' :
        snapshot.total === 0 || (!rows.length && !snapshot.more && snapshot.total == null)
          ? '표시할 안 읽은 메일이 없습니다.' : '현재 목록에 표시할 메일이 없습니다.'
    }
    $('filter').value = query
    $('filter').oninput = applyFilter
    $('filter').onkeydown = event => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter' && query.trim()) {
        event.preventDefault()
        open(gmailBase(selector()) + '#search/' + encodeURIComponent(query.trim()),id)
      } else if (event.key === 'Escape' && query) {
        event.preventDefault()
        event.stopPropagation()
        $('filter').value = ''
        applyFilter()
      }
    }
    applyFilter()
    return id
  }

  function display(data) {
    const editingQuery = $('filter') && document.activeElement === $('filter')
    snapshot = data
    const id = list()
    if (editingQuery) $('filter').focus({preventScroll:true})
    if (isCurrent(id)) void request('gmailSeen',{accountKey:data.accountKey,ids:data.rows.map(row => row.id)})
    return id
  }
  async function refresh(id,interactive=false) {
    $('state').textContent = snapshot ? '목록 업데이트 중…' : '받은편지함 확인 중…'
    $('refresh').disabled = true
    $('connect').disabled = true
    const response = await request('gmailFeed',{interactive})
    if (!isCurrent(id)) return
    if (response.ok && response.data) { display(response.data); return }
    if (response.error === 'auth' && snapshot) { snapshot = null; list() }
    $('refresh').disabled = false
    $('connect').disabled = false
    $('connect').hidden = response.error !== 'auth' || demo || !hasGmailOAuth()
    $('state').textContent = errorText(response.error,response.status)
  }
  async function mail() {
    const id = screen(245,'<p id="state" role="status">받은편지함 확인 중…</p>')
    let settings
    try { settings = await chrome.storage.local.get({mailAccount:0,demo:false}) }
    catch {
      if (isCurrent(id)) $('state').textContent = '계정 설정을 불러오지 못했습니다.'
      return
    }
    if (!isCurrent(id)) return
    if (account !== settings.mailAccount || demo !== settings.demo) { query = ''; filter = 'all' }
    account = settings.mailAccount
    demo = settings.demo
    snapshot = null
    const cached = await request('gmailCache')
    if (!isCurrent(id)) return
    const listId = cached.ok && cached.data ? display(cached.data) : list()
    await refresh(listId)
  }
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area === 'local' && (changes.mailAccount || changes.demo) &&
        activePage !== undefined && isCurrent(activePage)) void mail()
  })
  chrome.identity.onSignInChanged.addListener(() => {
    if (!demo && hasGmailOAuth() && activePage !== undefined && isCurrent(activePage)) void mail()
  })

  function preview(row) {
    const data = snapshot
    const source = data.demo ? '' : originalURL(row,data.selector)
    const id = screen(310,`
      <button id="back-mail">‹ 받은편지함</button>
      <article class="mail-preview"><h2>${esc(row.subject || '(제목 없음)')}</h2>
        <div>${esc(row.name)} ${esc(row.address)}</div>
        <small>${[prettyTime(row.at),row.vip ? 'VIP' : '',row.important ? '중요' : ''].filter(Boolean).map(esc).join(' · ')}</small>
        <p>${esc(row.summary || (source ? '요약이 없습니다. Gmail에서 원문을 확인하세요.' : '요약이 없습니다.'))}</p></article>
      <div class="mail-toolbar"><button id="original">${source ? 'Gmail에서 열기' : 'Gmail 받은편지함 열기'} ↗</button>
        <button id="reply">답장 ↗</button></div>
      <div class="mail-toolbar"><button id="vip"></button><button id="hide-mail">목록에서 숨기기</button>
        <button id="ignore-mail">보낸 사람 무시</button></div><p id="state" role="status"></p>`)
    $('back-mail').onclick = () => mail()
    document.querySelector('.mail-screen').onkeydown = event => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) mail()
      }
    }
    $('original').onclick = () => open(source || gmailBase(data.selector),id)
    $('reply').disabled = data.demo || (!source && !recipients(row.address || ''))
    $('reply').onclick = () => open(source || compose({
      to:row.address,subject:/^re:/i.test(row.subject) ? row.subject : 'Re: ' + row.subject
    },data.selector),id)
    $('vip').textContent = row.vip ? 'VIP 해제' : 'VIP 등록'
    $('vip').disabled = $('ignore-mail').disabled = !row.address
    async function rule(action) {
      for (const button of document.querySelectorAll('#vip,#hide-mail,#ignore-mail')) button.disabled = true
      const result = await request('gmailRule',{accountKey:data.accountKey,id:row.id,action})
      if (!isCurrent(id)) return
      if (!result.ok || !result.data) {
        $('state').textContent = errorText(result.error,result.status)
        $('vip').disabled = $('ignore-mail').disabled = !row.address
        $('hide-mail').disabled = false
        return
      }
      display(result.data)
    }
    $('vip').onclick = () => rule(row.vip ? 'unvip' : 'vip')
    $('hide-mail').onclick = () => rule('hide')
    $('ignore-mail').onclick = async () => {
      if (await confirmAction('이 주소를 메일 목록, 배지, 알림에서 제외하고 VIP 등록을 해제할까요?',getScreenSignal()) && isCurrent(id)) rule('ignore')
    }
    $('back-mail').focus()
  }

  async function write() {
    const selected = selector()
    if (selected == null) return
    const accountKey = snapshot?.accountKey ?? (demo ? 'demo:' : 'atom:') + account
    const key = 'draft:' + accountKey
    const id = screen(365,`
      <div class="mail-heading"><b>새 메일</b><button id="list">받은편지함</button></div>
      <form id="mail-compose" novalidate><fieldset id="draft-fields" disabled>
        <input id="to" inputmode="email" aria-label="받는 사람" placeholder="받는 사람 (여러 주소는 쉼표로 구분)">
        <input id="subject" aria-label="제목" placeholder="제목"><textarea id="body" aria-label="본문" placeholder="내용"></textarea>
        <label id="drop-files" class="file">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20 11-9 9a6 6 0 0 1-8-9l9-9a4.2 4.2 0 0 1 6 6l-9 9a2.1 2.1 0 0 1-3-3l8-8"/></svg>
          파일 선택 또는 여기에 놓기<input id="mail-files" type="file" multiple>
        </label>
        <div id="files-list"></div><p id="file-notice" aria-live="polite"></p>
        <div class="mail-toolbar"><button type="button" id="clear">초안 지우기</button>
          <button id="continue" type="submit" class="blue">Gmail에서 계속 ↗</button></div>
      </fieldset></form><p id="state" role="status"></p>`)
    $('list').onclick = () => mail()
    let draft = emptyDraft()
    try {
      const stored = await session.get([key,'draft'])
      if (!isCurrent(id)) return
      const legacy = stored.draft
      const restored = stored[key] || (legacy && !legacy.accountKey ? legacy : null)
      if (restored) for (const field of draftFields) draft[field] = typeof restored[field] === 'string' ? restored[field] : ''
      // Claim the old, unscoped session draft once before enabling the editor.
      if (!stored[key] && restored) await session.set({[key]:draft,draft:{accountKey}})
    } catch {
      if (isCurrent(id)) $('state').textContent = '초안을 읽을 수 없습니다. 받은편지함에서 다시 열어 주세요.'
      return
    }
    if (!isCurrent(id)) return
    $('draft-fields').disabled = false
    const files = attachments.get(key) || []
    attachments.set(key,files)
    function saveDraft() {
      session.set({[key]:{...draft}}).catch(() => {
        if (isCurrent(id)) $('state').textContent = '초안을 저장하지 못했습니다. 이 화면에서 Gmail로 계속할 수 있습니다.'
      })
    }
    for (const field of draftFields) {
      $(field).value = draft[field]
      $(field).oninput = () => {
        draft[field] = $(field).value
        $('to').setCustomValidity('')
        saveDraft()
      }
    }
    function showFiles(skipped=false) {
      const total = files.reduce((sum,file) => sum + file.size,0)
      $('files-list').replaceChildren()
      for (const [index,file] of files.entries()) {
        const entry = document.createElement('div')
        entry.className = 'mail-file'
        const label = document.createElement('span')
        label.textContent = file.name + ' (' + Math.ceil(file.size/1024) + ' KB)'
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.textContent = '제거'
        remove.setAttribute('aria-label',file.name + ' 제거')
        remove.onclick = () => { files.splice(index,1); showFiles() }
        entry.append(label,remove)
        $('files-list').append(entry)
      }
      $('continue').disabled = total > maxAttachmentBytes
      const notice = total > maxAttachmentBytes ? '첨부 합계가 25 MiB를 넘습니다. 파일을 제거해 주세요.' :
        files.length ? '작성창에는 텍스트가 전달됩니다. Gmail에서 이 파일을 직접 선택한 뒤 보내세요.' : ''
      $('file-notice').textContent = (skipped ? '이름과 크기가 같은 파일을 건너뛰었습니다. ' : '') + notice
    }
    function addFiles(incoming) {
      let skipped = false
      for (const file of incoming) {
        if (files.some(f => f.name === file.name && f.size === file.size)) skipped = true
        else files.push(file)
      }
      showFiles(skipped)
    }
    $('mail-files').onchange = event => { addFiles(event.target.files); event.target.value = '' }
    $('mail-compose').ondragover = event => event.preventDefault()
    $('mail-compose').ondrop = event => { event.preventDefault(); addFiles(event.dataTransfer.files) }
    $('clear').onclick = async () => {
      if (!await confirmAction('초안과 선택한 첨부파일을 지울까요?',getScreenSignal()) || !isCurrent(id)) return
      $('draft-fields').disabled = true
      try { await session.remove(key) }
      catch {
        if (isCurrent(id)) { $('draft-fields').disabled = false; $('state').textContent = '초안을 지우지 못했습니다.' }
        return
      }
      files.length = 0
      if (!isCurrent(id)) return
      draft = emptyDraft()
      for (const field of draftFields) $(field).value = ''
      $('to').setCustomValidity('')
      $('state').textContent = '초안을 지웠습니다.'
      $('draft-fields').disabled = false
      showFiles()
    }
    $('mail-compose').onsubmit = async event => {
      event.preventDefault()
      if ($('continue').disabled) return
      const to = recipients(draft.to)
      if (to == null) {
        $('to').setCustomValidity('받는 사람의 이메일 주소를 확인하고, 여러 주소는 쉼표로 구분하세요.')
        $('to').reportValidity()
        return
      }
      $('continue').disabled = true
      try { await openTab(compose({...draft,to},selected)) }
      catch { if (isCurrent(id)) $('state').textContent = '작성창을 열 수 없습니다. 초안은 유지됩니다.' }
      finally { if (isCurrent(id)) showFiles() }
    }
    showFiles()
  }
  return {mail}
}
