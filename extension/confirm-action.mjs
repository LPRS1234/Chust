// Keep confirmation inside the extension frame, including when a website embeds the menu.
export function confirmAction(message,signal){
 if(signal?.aborted)return Promise.resolve(false)
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog')
  dialog.className='confirm-action'
  dialog.innerHTML='<form method="dialog"><p></p><div><button value="cancel" autofocus>취소</button> <button value="accept" class="blue">확인</button></div></form>'
  dialog.querySelector('p').textContent=message
  dialog.setAttribute('aria-label',message)
  const cancel=()=>dialog.close('cancel')
  dialog.addEventListener('close',()=>{
   signal?.removeEventListener('abort',cancel)
   dialog.remove()
   resolve(dialog.returnValue==='accept')
  },{once:true})
  dialog.addEventListener('keydown',event=>{
   if(event.key==='Escape'){
    event.preventDefault()
    event.stopPropagation()
    cancel()
   }
  })
  document.body.append(dialog)
  signal?.addEventListener('abort',cancel,{once:true})
  dialog.showModal()
 })
}
