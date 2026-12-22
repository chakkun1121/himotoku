import { button } from './controls'

// Remember only the selected application, never the IIIF URL. The two
// editions share a Pages origin and must not share this preference.
function preference(link:string){
  return 'himotoku:launch:'+new URL(link).protocol
}

export function prefersApp(link:string){
  try{return localStorage.getItem(preference(link))==='app'}catch{return false}
}

export function setPreferredApp(link:string,enabled:boolean){
  try{
    if(enabled)localStorage.setItem(preference(link),'app')
    else localStorage.removeItem(preference(link))
  }catch{}
}

export function launchApp(link:string){
  setPreferredApp(link,true)
  const anchor=document.createElement('a')
  anchor.href=link
  anchor.click()
}

export function offerApp(root:HTMLElement,link:string,signal:AbortSignal){
  const beta=new URL(link).protocol==='himotoku-beta:'
  const automatic=prefersApp(link)
  const dialog=document.createElement('dialog')
  dialog.className='app-choice'
  dialog.setAttribute('aria-labelledby','app-question')
  dialog.innerHTML=`
    <h2 id="app-question">${beta?'ベータ版':'アプリ'}で開きますか？</h2>
    <p>${automatic?'再試行できます。Web 版を選ぶと自動起動を解除します。':
    'アプリを選ぶと、次回から自動で起動します。'}</p>
    ${button('launch-app','アプリで開く')}
    ${button('stay-web','Web 版で続ける')}
    <a href="/download/" target="_blank" rel="noopener noreferrer">入手方法</a>`
  root.append(dialog)
  const finish=()=>{
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',switched)
    signal.removeEventListener('abort',finish)
    dialog.remove()
  }
  const switched=()=>{if(document.hidden)finish()}
  const show=()=>{if(dialog.isConnected&&!dialog.open)dialog.showModal()}
  // Some browsers require a fresh user gesture. Keep a manual path available
  // when a remembered launch does not move the browser into the background.
  const timer=window.setTimeout(show,automatic?1500:0)
  signal.addEventListener('abort',finish,{once:true})
  dialog.onclose=finish
  dialog.querySelector<HTMLButtonElement>('.stay-web')!.onclick=()=>{
    setPreferredApp(link,false)
    finish()
  }
  dialog.querySelector<HTMLButtonElement>('.launch-app')!.onclick=()=>{
    launchApp(link)
    finish()
  }
  if(automatic){
    document.addEventListener('visibilitychange',switched)
    try{launchApp(link)}catch{show()}
  }
}
