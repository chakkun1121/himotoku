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

export function offerApp(root:HTMLElement,link:string,signal:AbortSignal,openWeb:()=>void){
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
  let timer:number|undefined
  let launchedAt=-Infinity
  const switched=()=>{
    if(!document.hidden || performance.now()-launchedAt>5000)return
    // Only a disposable window opened by a script. Never close a normal
    // browsing tab, or treat a timeout as proof of a successful handoff.
    if(window.opener && history.length===1)window.close()
    launchedAt=-Infinity
  }
  const finish=()=>{
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',switched)
    signal.removeEventListener('abort',finish)
    dialog.remove()
  }
  const show=()=>{if(dialog.isConnected&&!dialog.open)dialog.showModal()}
  const launch=()=>{
    launchedAt=performance.now()
    dialog.querySelector('p')!.textContent='再試行できます。Web 版を選ぶと自動起動を解除します。'
    try{launchApp(link)}catch{show()}
  }
  signal.addEventListener('abort',finish,{once:true})
  document.addEventListener('visibilitychange',switched)
  dialog.onclose=finish
  dialog.querySelector<HTMLButtonElement>('.stay-web')!.onclick=()=>{
    setPreferredApp(link,false)
    finish()
    openWeb()
  }
  dialog.querySelector<HTMLButtonElement>('.launch-app')!.onclick=launch
  if(automatic)launch()
  timer=window.setTimeout(show,automatic?1500:0)
}
