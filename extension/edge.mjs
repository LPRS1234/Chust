import {defaults, logo, save} from './lib.mjs'

export async function setupEdge(root, onEmpty) {
  const edge = root.getElementById('edge')
  const arc = root.getElementById('arc')
  const state = await chrome.storage.local.get({sites: defaults.sites, edgeOpen:false})

  function update() {
    const open = state.edgeOpen && arc.childElementCount > 0
    arc.hidden = !open
    arc.inert = !open
    edge.setAttribute('aria-expanded', String(open))
  }

  function setOpen(open) {
    if (state.edgeOpen === open) return
    state.edgeOpen = open
    update()
    save({edgeOpen:open})
  }

  function render() {
    const sites = state.sites.filter(site => site.on).slice(0,5)
    arc.replaceChildren()
    sites.forEach((site,index) => {
      const angle = sites.length === 1 ? 0 : (index/(sites.length-1)-0.5)*2.62
      const link = document.createElement('a')
      link.href = site.url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.title = site.name
      link.setAttribute('aria-label',site.name)
      link.style.right = Math.round(121*Math.cos(angle)+3)+'px'
      link.style.top = Math.round(121*Math.sin(angle)+125)+'px'
      link.style.setProperty('--shortcut-delay', index*24+'ms')
      link.innerHTML = logo(site)
      link.addEventListener('click', () => setOpen(false))
      link.addEventListener('auxclick', event => {
        if (event.button === 1) setOpen(false)
      })
      arc.append(link)
    })
    update()
  }

  render()
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return
    if (changes.edgeOpen) state.edgeOpen = !!changes.edgeOpen.newValue
    if (changes.sites) {
      state.sites = changes.sites.newValue ?? defaults.sites
      render()
    } else if (changes.edgeOpen) update()
  })

  edge.onclick = () => {
    if (!arc.childElementCount) return onEmpty()
    setOpen(arc.hidden)
    if (!arc.hidden) arc.firstElementChild.focus({preventScroll:true})
  }
  arc.onkeydown = event => {
    if (!event.key.startsWith('Arrow')) return
    event.preventDefault()
    const items = [...arc.children]
    const step = ['ArrowUp','ArrowLeft'].includes(event.key) ? -1 : 1
    items[(items.indexOf(event.target)+step+items.length)%items.length].focus({preventScroll:true})
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || arc.hidden) return
    setOpen(false)
    edge.focus({preventScroll:true})
  })
  document.addEventListener('pointerdown', event => {
    if (arc.hidden) return
    const path = event.composedPath()
    if (path.includes(root.host) || path.includes(edge) || path.includes(arc)) return
    setOpen(false)
  }, true)
  return () => setOpen(false)
}
