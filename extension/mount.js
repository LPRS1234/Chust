globalThis.chust??=function(ticket='',video='',start=''){
 if(globalThis.dismiss){globalThis.dismiss();return}
 const launcher=globalThis.chustLauncher,launcherHost=launcher?.getRootNode().host
 const previous=launcherHost===document.activeElement?launcher:document.activeElement
 const host=document.createElement('div'),frame=document.createElement('iframe')
 host.popover='manual'
 host.style.cssText='all:initial!important;position:fixed!important;inset:42px auto auto 50%!important;transform:translateX(-50%)!important;width:min(520px,96vw)!important;display:block!important'
 frame.style.cssText='width:100%;height:184px;max-height:calc(100dvh - 46px);border:none;border-radius:20px;display:block;box-shadow:0 14px 44px #06142f40;transform-origin:top center;opacity:0'
 const motion=matchMedia('(prefers-reduced-motion: no-preference)')
 const resting={opacity:1,transform:'none'}
 const tucked={opacity:0,transform:'translateY(-14px) scale(.98)'}
 let ready=false,animation
 frame.title='Chust 빠른 메뉴'
 frame.allow='fullscreen; autoplay; clipboard-write'
 frame.src=chrome.runtime.getURL('menu.html')+'?v='+video+'&start='+start+'#'+ticket
 host.attachShadow({mode:'closed'}).append(frame)
 function message(e){
  if(e.source!==frame.contentWindow)return
  if(e.data==='close')globalThis.dismiss()
  else if(e.data==='check-focus')checkFrameFocus()
  else if(Number.isInteger(e.data)&&((e.data>=184&&e.data<=405)||e.data===500)){
   host.style.setProperty('width',e.data===500?'min(640px,96vw)':'min(520px,96vw)','important')
   frame.style.height=e.data+'px'
   if(!ready){
    ready=true
    if(motion.matches){
     animation=frame.animate([tucked,resting],{duration:240,easing:'cubic-bezier(.2,.8,.25,1)'})
    }
    frame.style.opacity='1'
    frame.style.transition=motion.matches?'height 180ms cubic-bezier(.2,.8,.25,1)':'none'
   }
  }
 }
 function escape(e){if(e.key==='Escape')globalThis.dismiss()}
 function tabVisibility(){if(document.hidden)dismiss(false)}
 function checkFrameFocus(){
  // Chrome updates activeElement after focus crosses a frame boundary.
  setTimeout(()=>{
   if(globalThis.dismiss===dismiss&&document.activeElement?.matches('iframe,frame'))dismiss(false)
  },0)
 }
 function outside(e){
  const path=e.composedPath()
  if(!path.includes(host)&&!path.includes(launcherHost||launcher))globalThis.dismiss(false)
 }
 function dismiss(restoreFocus=true){
  removeEventListener('message',message)
  removeEventListener('keydown',escape,true)
  removeEventListener('pointerdown',outside,true)
  removeEventListener('blur',checkFrameFocus)
  document.removeEventListener('visibilitychange',tabVisibility)
  launcher?.setAttribute('aria-expanded','false')
  globalThis.dismiss=null
  host.inert=true
  if(restoreFocus)previous?.focus({preventScroll:true})
  if(!ready||!motion.matches){host.remove();return}
  const {opacity,transform}=getComputedStyle(frame)
  animation?.cancel()
  animation=frame.animate([{opacity,transform},tucked],{duration:170,easing:'ease-in',fill:'forwards'})
  animation.finished.then(()=>host.remove(),()=>host.remove())
 }
 globalThis.dismiss=dismiss
 addEventListener('message',message)
 addEventListener('keydown',escape,true)
 addEventListener('pointerdown',outside,true)
 addEventListener('blur',checkFrameFocus)
 document.addEventListener('visibilitychange',tabVisibility)
 document.documentElement.append(host)
 host.showPopover()
 launcher?.setAttribute('aria-expanded','true')
 frame.focus()
}
