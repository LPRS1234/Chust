export async function readFeed(account) {
  const response = await chrome.runtime.sendMessage({type:'gmailFeed', account})
  if (!response?.xml) throw Error('Gmail 연결 필요')
  const document = new DOMParser().parseFromString(response.xml, 'application/xml')
  if (document.documentElement.localName !== 'feed') throw Error('잘못된 메일 응답')

  return [...document.querySelectorAll('entry')].map(entry => {
    const field = selector => entry.querySelector(selector)?.textContent.trim()
    const date = new Date(field('issued') || field('modified'))
    const href = entry.querySelector('link[href]')?.getAttribute('href') || ''
    const id = href.match(/[?&]message_id=([a-f0-9]+)(?:&|$)/i)?.[1]
    return [
      field('author name') || field('author email') || '알 수 없음',
      field('title') || '(제목 없음)',
      Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(),
      id
    ]
  })
}

export function youtubeResults(html) {
  const raw = html.match(/(?:\bytInitialData|window\[['"]ytInitialData['"]\])\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/i)
  if (!raw) throw Error('검색 결과를 읽을 수 없습니다.')
  const data = JSON.parse(raw[1])
  const videos = new Map()
  function visit(item) {
    if (!item || typeof item !== 'object' || videos.size >= 24) return
    const video = item.videoRenderer
    const card = item.lockupViewModel
    if (video || card?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const id = video?.videoId ?? card?.contentId
      const label = video?.title ?? card?.metadata?.lockupMetadataViewModel?.title
      const title = label?.content ?? label?.simpleText ?? label?.runs?.map(run => run.text).join('')
      if (/^[\w-]{11}$/.test(id ?? '') && title && !videos.has(id)) {
        videos.set(id, {id, title})
      }
      return
    }
    for (const child of Object.values(item)) visit(child)
  }
  visit(data.contents ?? data)
  return [...videos.values()]
}

export async function searchVideos(query, apiKey) {
  const signal = AbortSignal.timeout(12000)
  if (!apiKey) {
    const params = new URLSearchParams({search_query:query, hl:'ko', gl:'KR'})
    const response = await fetch('https://www.youtube.com/results?' + params, {
      credentials:'omit', signal
    })
    if (!response.ok) throw Error('YouTube 검색 실패')
    return youtubeResults(await response.text())
  }
  const params = new URLSearchParams({
    part:'snippet', type:'video', videoEmbeddable:'true', q:query, maxResults:8
  })
  const response = await fetch('https://www.googleapis.com/youtube/v3/search?' + params, {
    headers:{'X-Goog-Api-Key':apiKey}, signal
  })
  if (!response.ok) throw Error('YouTube API 검색 실패')
  const data = await response.json()
  return data.items.map(item => ({id:item.id.videoId, title:item.snippet.title}))
    .filter(item => /^[\w-]{11}$/.test(item.id))
}
