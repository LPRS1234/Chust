
export function youtubeResults(html) {
  const raw = html.match(/(?:\bytInitialData|window\[['"]ytInitialData['"]\])\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/i)
  if (!raw) throw Error('검색 결과를 읽을 수 없습니다.')
  const data = JSON.parse(raw[1])
  const videos = new Map()
  const label = value => value?.content ?? value?.simpleText ?? value?.runs?.map(run => run.text).join('')
  function visit(item) {
    if (!item || typeof item !== 'object' || videos.size >= 24) return
    const video = item.videoRenderer
    const card = item.lockupViewModel
    if (video || card?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const id = video?.videoId ?? card?.contentId
      const metadata = card?.metadata?.lockupMetadataViewModel
      const title = label(video?.title ?? metadata?.title)
      if (/^[\w-]{11}$/.test(id ?? '') && title && !videos.has(id)) {
        const channel = label(video?.ownerText ?? video?.longBylineText) ??
          label(metadata?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text)
        const duration = label(video?.lengthText) ??
          card?.contentImage?.thumbnailViewModel?.overlays?.flatMap(overlay =>
            overlay.thumbnailOverlayBadgeViewModel?.thumbnailBadges ?? []).map(badge =>
            badge.thumbnailBadgeViewModel?.text).find(text => /^[\d:]+$/.test(text))
        videos.set(id, {id, title, channel, duration})
      }
      return
    }
    for (const child of Object.values(item)) visit(child)
  }
  visit(data.contents ?? data)
  return [...videos.values()]
}

export async function youtubeHomeVideos(signal) {
  const response = await fetch('https://www.youtube.com/', {
    credentials:'include', cache:'no-store', redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])
  })
  if (!response.ok) throw Error('YouTube 홈을 불러올 수 없습니다.')
  return youtubeResults(await response.text())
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
  const decode = text => text.replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/gi, entity =>
    ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'",'#x27':"'"})[entity.slice(1,-1).toLowerCase()])
  return data.items.filter(item => /^[\w-]{11}$/.test(item.id?.videoId ?? '') && item.snippet?.title)
    .slice(0,8).map(({id,snippet}) => ({
      id:id.videoId, title:decode(snippet.title), channel:snippet.channelTitle
    }))
}
