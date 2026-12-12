// Runs in the isolated world of the selected YouTube player.
;(() => {
  if (globalThis.chustVideoAdapter) return
  globalThis.chustVideoAdapter = true
  const embed = /^\/embed\/([\w-]{11})$/.exec(location.pathname)
  const extensionOrigin = new URL(chrome.runtime.getURL('/')).origin
  let session
  const currentId = () => embed?.[1] ?? new URL(location.href).searchParams.get('v')
  function media() {
    if (!session || currentId() !== session.id) return null
    const player = document.querySelector('#movie_player')
    if (player?.classList.contains('ad-showing') || player?.classList.contains('ad-interrupting')) return null
    return player?.querySelector('video') ?? document.querySelector('video.html5-main-video')
  }
  function state(video) {
    return {
      playing:!video.paused && !video.ended && video.readyState >= 3,
      time:video.currentTime || 0, duration:Number.isFinite(video.duration) ? video.duration : 0,
      title:document.querySelector('.ytp-title-link')?.textContent?.trim() ||
        document.title.replace(/\s*[-–]\s*YouTube\s*$/, '').trim()
    }
  }
  function report(event, video) {
    const data = {type:'chustVideoMedia', ...session, event, ...state(video)}
    if (embed) parent.postMessage(data, extensionOrigin)
    else chrome.runtime.sendMessage(data).catch(() => {})
  }
  for (const event of ['playing','ended','timeupdate']) {
    document.addEventListener(event, e => {
      const video = media()
      if (!video || e.target !== video || (!embed && event === 'timeupdate')) return
      report(event, video)
    }, true)
  }
  async function command(message) {
    if (currentId() !== message.id || !message.key) return null
    if (message.action === 'bind') {
      session = {id:message.id,key:message.key}
      const video = media()
      if (video && state(video).playing) report('playing', video)
      else if (video && !embed) video.play().catch(() => {})
      return true
    }
    if (message.key !== session?.key) return null
    const video = media()
    if (!video) return null
    if (message.action === 'toggle') {
      if (video.paused) await video.play()
      else video.pause()
    }
    if (message.action === 'seek' && Number.isFinite(video.duration) && Number.isFinite(message.time))
      video.currentTime = Math.min(video.duration, Math.max(0, message.time))
    return state(video)
  }
  if (embed && top !== self) {
    window.addEventListener('message', e => {
      if (e.origin === extensionOrigin && e.source === parent && e.data?.type === 'chustVideoCommand')
        command(e.data).catch(() => {})
    })
    parent.postMessage({type:'chustVideoReady',id:embed[1]}, extensionOrigin)
  } else {
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (sender.id !== chrome.runtime.id || message?.type !== 'chustVideoCommand') return
      command(message).then(reply, () => reply(null))
      return true
    })
  }
})()
