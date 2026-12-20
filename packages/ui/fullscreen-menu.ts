// Reuse the live actions so edit mode, gallery limits and OS capabilities carry over.
export function fullscreenMenu(root:HTMLElement, nav:HTMLElement, signal:AbortSignal, stop:()=>void) {
  const menu = document.createElement('dialog')
  menu.className = 'fullscreen-menu'
  menu.setAttribute('aria-label','全画面の操作')
  root.append(menu)
  let hold: {timer:number,id:number,x:number,y:number}|undefined
  function cancel(){
    if(hold) clearTimeout(hold.timer)
    hold=undefined
  }
  function close(){
    cancel()
    menu.close()
  }
  function available(){
    return root.classList.contains('immersive') && !root.classList.contains('settings-page') &&
      !root.querySelector('dialog[open]')
  }
  function show(){
    cancel()
    if(!available())return
    stop()
    menu.replaceChildren()
    function add(name:string,label:string,action?:HTMLButtonElement){
      const button=document.createElement('button')
      button.dataset.action=name
      const text=document.createElement('span')
      text.textContent=label
      button.append(text)
      button.disabled=!!action?.disabled
      button.onclick=()=>{close();action?.click()}
      menu.append(button)
    }
    add('dismiss','閉じる')
    const actions=nav.querySelectorAll<HTMLButtonElement>('.actions > button')
    for(const button of actions) {
      if(button.hidden || getComputedStyle(button).display==='none')continue
      add(button.classList[0],button.getAttribute('aria-label') || button.textContent!,button)
    }
    menu.showModal()
  }
  menu.onpointerdown=e=>{if(e.target===menu)close()}
  const surface=(e:Event)=>e.target instanceof Element &&
    (e.target===root || e.target.matches('main > canvas') ||
      (e.target.closest('.cover') && !e.target.closest('button,a')))
  root.addEventListener('contextmenu',e=>{
    if(!available() || !surface(e))return
    e.preventDefault()
    if((e as PointerEvent).pointerType!=='touch' && e.button===2)show()
  },{signal})
  root.addEventListener('pointerdown',e=>{
    cancel()
    if(!available() || !surface(e) || !e.isPrimary || e.pointerType!=='touch')return
    hold={id:e.pointerId,x:e.clientX,y:e.clientY,timer:window.setTimeout(show,550)}
  },{signal,capture:true})
  root.addEventListener('pointermove',e=>{
    if(hold && hold.id===e.pointerId && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)cancel()
  },{signal})
  for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,cancel,{signal})
  window.addEventListener('blur',cancel,{signal})
  signal.addEventListener('abort',close)
  return close
}
