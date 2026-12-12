if (!globalThis.chustPageReady) {
  globalThis.chustPageReady = true
  initializePage()
}

function initializePage() {
  let mounting = false
  let restore
  async function ensureLauncher() {
    if (restore) return restore()
    if (mounting || !chrome.runtime.id) return
    mounting = true
    try {
      restore = await mountLauncher()
    } catch (error) {
      if (chrome.runtime.id) console.warn('Chust 메뉴 로고를 표시할 수 없습니다.', error.name)
    } finally {
      mounting = false
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.ensureLauncher) {
      ensureLauncher()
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
    if (!document.hidden) ensureLauncher()
  })
  window.addEventListener('pageshow', ensureLauncher)
  ensureLauncher()
}

async function mountLauncher() {
  const url = chrome.runtime.getURL
  const css = await fetch(url('launcher.css')).then(response => response.text())
  const host = document.createElement('chust-launcher')
  host.lang = 'ko'
  host.popover = 'manual'
  host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;inset:0 auto auto 0!important;width:0!important;height:0!important;overflow:visible!important;pointer-events:none!important'
  const root = host.attachShadow({mode:'closed'})
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  const button = document.createElement('button')
  button.id = 'quick'
  button.title = 'Chust 메뉴 (Alt + M)'
  button.setAttribute('aria-expanded','false')
  button.setAttribute('aria-label',button.title)
  const img = document.createElement('img')
  img.src = url('logo.png')
  img.alt = ''
  button.append(img)
  root.append(button)
  globalThis.chustLauncher = button
  button.onclick = event => {
    if (event.isTrusted && chrome.runtime.id) chrome.runtime.sendMessage('quickMenu')
  }
  // A tab can still contain the previous extension's inactive shadow host after a reload.
  for (const stale of document.querySelectorAll('html > chust-edge,html > chust-launcher')) {
    if (chrome.dom.openOrClosedShadowRoot(stale)?.querySelector('#arc,#quick')) stale.remove()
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
