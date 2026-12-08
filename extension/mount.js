globalThis.chust??=function(ticket='',video='',start=''){
 if(globalThis.dismiss){globalThis.dismiss();return}
 const previous=document.activeElement,host=document.createElement('div'),frame=document.createElement('iframe')
 host.style.cssText='all:initial!important;position:fixed!important;top:12px!important;left:50%!important;transform:translateX(-50%)!important;z-index:2147483647!important;width:min(520px,96vw)!important;display:block!important'
 frame.style.cssText='width:100%;height:210px;max-height:95vh;border:none;border-radius:20px;display:block;box-shadow:0 14px 44px #06142f40;transform-origin:top center;opacity:0'
 const motion=matchMedia('(prefers-reduced-motion: no-preference)')
 const resting={opacity:1,transform:'none'}
 const tucked={opacity:0,transform:'translateY(-14px) scale(.98)'}
 let ready=false,animation
 frame.title='Chust 빠른 메뉴'
 frame.allow='fullscreen; clipboard-write'
 frame.src=chrome.runtime.getURL('menu.html')+'?v='+video+'&start='+start+'#'+ticket
 host.attachShadow({mode:'closed'}).append(frame)
 function message(e){
  if(e.source!==frame.contentWindow)return
  if(e.data==='close')globalThis.dismiss()
  else if(Number.isInteger(e.data)&&e.data>=210&&e.data<=405){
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
 globalThis.dismiss=()=>{
  removeEventListener('message',message)
  removeEventListener('keydown',escape,true)
  globalThis.dismiss=null
  host.inert=true
  previous?.focus()
  if(!ready||!motion.matches){host.remove();return}
  const {opacity,transform}=getComputedStyle(frame)
  animation?.cancel()
  animation=frame.animate([{opacity,transform},tucked],{duration:170,easing:'ease-in',fill:'forwards'})
  animation.finished.then(()=>host.remove(),()=>host.remove())
 }
 addEventListener('message',message)
 addEventListener('keydown',escape,true)
 document.documentElement.append(host)
 frame.focus()
}
