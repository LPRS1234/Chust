if (!globalThis.chustPageReady) {
  globalThis.chustPageReady = true
  initializePage()
}

function initializePage() {
  let mounting = false
  let restore
  async function ensureEdge() {
    if (restore) return restore()
    if (mounting || !chrome.runtime.id) return
    mounting = true
    try {
      restore = await mountEdge()
    } catch (error) {
      if (chrome.runtime.id) console.warn('Chust 엣지 메뉴를 열 수 없습니다.', error.name)
    } finally {
      mounting = false
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.ensureEdge) {
      ensureEdge()
      respond(true)
      return
    }
    if (!message.openMenu) return
    globalThis.chust(message.openMenu)
    respond(true)
  })

  window.addEventListener('keydown', event => {
    if (!event.isTrusted || !event.altKey || event.code !== 'KeyM') return
    if (event.ctrlKey || event.metaKey || event.shiftKey || !chrome.runtime.id) return
    event.preventDefault()
    if (!event.repeat) chrome.runtime.sendMessage('quickMenu')
  }, true)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ensureEdge()
  })
  window.addEventListener('pageshow', ensureEdge)
  ensureEdge()
}

async function mountEdge() {
  const url = chrome.runtime.getURL
  const [{setupEdge}, css] = await Promise.all([
    import(url('edge.mjs')),
    fetch(url('edge.css')).then(response => response.text())
  ])
  const host = document.createElement('chust-edge')
  host.lang = 'ko'
  host.popover = 'manual'
  host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;right:0!important;top:0!important;width:0!important;height:100dvh!important;overflow:visible!important;z-index:2147483646!important;pointer-events:none!important'
  const root = host.attachShadow({mode:'closed'})
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  root.innerHTML = '<button id="edge" aria-label="바로가기" aria-controls="arc" aria-expanded="false">⠿</button><nav id="arc" aria-label="고정 사이트" hidden inert></nav>'
  await setupEdge(root, () => chrome.runtime.sendMessage('editSites'))
  // A tab can still contain the previous extension's inactive shadow host after a reload.
  for (const stale of document.querySelectorAll('html > chust-edge')) {
    if (chrome.dom.openOrClosedShadowRoot(stale)?.getElementById('arc')) stale.remove()
  }

  function restore() {
    if (!chrome.runtime.id) {
      observer.disconnect()
      host.remove()
      return
    }
    if (!document.documentElement || document.hidden) return
    if (!host.isConnected) document.documentElement.append(host)
    if (!host.matches(':popover-open')) host.showPopover()
  }

  const observer = new MutationObserver(() => {
    if (!host.isConnected && !document.hidden) requestAnimationFrame(restore)
  })
  observer.observe(document.documentElement, {childList:true})
  host.addEventListener('toggle', event => {
    if (event.newState === 'closed' && host.isConnected) requestAnimationFrame(restore)
  })
  document.addEventListener('fullscreenchange', () => {
    if (host.matches(':popover-open')) host.hidePopover()
    restore()
  })
  restore()
  return restore
}
