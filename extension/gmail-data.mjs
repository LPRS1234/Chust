export function mailAddress(value) {
  const address = String(value || '').trim().toLowerCase()
  return /^[^\s<>@/?#]+@[^\s<>@/?#]+\.[^\s<>@/?#]+$/.test(address) ? address : ''
}

export function gmailBase(selector) {
  if (typeof selector === 'string' && mailAddress(selector)) {
    return 'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(selector)
  }
  return 'https://mail.google.com/mail/u/' + encodeURIComponent(selector) + '/'
}

export function hasGmailOAuth() {
  const scopes = chrome.runtime.getManifest().oauth2?.scopes || []
  return scopes.some(scope => scope === 'https://mail.google.com/' ||
    /^https:\/\/www\.googleapis\.com\/auth\/gmail\.(readonly|modify|metadata)$/.test(scope))
}

function messageLink(selector, thread) {
  return /^[a-f\d]+$/i.test(thread || '') ? gmailBase(selector) + '#inbox/' + thread : ''
}

export function parseAtom(xml, account) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (root.localName !== 'feed' || doc.querySelector('parsererror')) throw Error('invalid')
  const field = (node, name) => node.querySelector(name)?.textContent.trim() || ''
  const title = field(root, ':scope > title')
  const selector = mailAddress(title.match(/[^\s<>@]+@[^\s<>@]+/u)?.[0]) || account
  const rows = []
  for (const entry of root.querySelectorAll(':scope > entry')) {
    let messageId = ''
    try {
      const link = new URL(entry.querySelector('link[href]')?.getAttribute('href'))
      if (link.origin === 'https://mail.google.com' && !link.username && !link.password) {
        const id = link.searchParams.get('message_id')
        if (/^[a-f\d]+$/i.test(id || '')) messageId = id
      }
    } catch {}
    const id = field(entry, 'id') || messageId
    if (!id) continue
    const address = mailAddress(field(entry, 'author email'))
    rows.push({id, name:field(entry, 'author name') || address || '알 수 없음', address,
      subject:field(entry, 'title') || '(제목 없음)', summary:field(entry, 'summary'),
      at:Date.parse(field(entry, 'issued') || field(entry, 'modified')) || 0,
      important:false, url:messageLink(selector, messageId)})
  }
  const count = field(root, ':scope > fullcount')
  const total = /^\d+$/.test(count) ? Number(count) : null
  return {accountKey:'atom:' + selector, selector, rows, total, more:total !== null && total > rows.length, demo:false}
}

export function oauthRow(data, selector) {
  const header = name => data.payload?.headers?.find(h => h.name.toLowerCase() === name)?.value || ''
  const from = header('from')
  const parts = /^(.*?)\s*<([^<>]+)>\s*$/.exec(from)
  const address = mailAddress(parts?.[2] || from)
  const name = parts ? parts[1].replace(/^"|"$/g, '').trim() : from
  return {id:data.id, threadId:data.threadId, name:name || address || '알 수 없음', address,
    subject:header('subject') || '(제목 없음)', summary:data.snippet || '', important:!!data.labelIds?.includes('IMPORTANT'),
    at:Number(data.internalDate) || 0, url:messageLink(selector, data.threadId)}
}

export function demoFeed(account) {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  const rows = [
    ['design', '디자인 팀', '내일 회의 자료', '내일 회의에서 살펴볼 자료를 공유합니다.', day.getTime() + 37440000],
    ['travel', '여행 노트', '이번 주 산책 코스', '이번 주에 걸을 만한 산책 코스입니다.', day.getTime() + 34260000],
    ['chust', 'Chust', '빠른 메뉴 시작하기', 'Alt+M으로 빠른 메뉴를 열어 보세요.', day.getTime() - 3600000]
  ].map(([id, name, subject, summary, at]) => ({id, name, subject, summary, at, address:id + '@example.invalid',
    important:id === 'design', url:''}))
  return {accountKey:'demo:' + account, selector:account, rows, total:rows.length, more:false, demo:true}
}

export function visibleSnapshot(feed, rules) {
  const rows = feed.rows.filter(row => !rules.hidden.includes(row.id) && !rules.ignored.includes(row.address))
    .map(row => ({...row, vip:rules.vip.includes(row.address)}))
    .sort((a,b) => Number(b.vip) - Number(a.vip) || b.at - a.at)
  return {...feed, rows}
}
