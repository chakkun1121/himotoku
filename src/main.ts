import "./update-notice.css"
import {loadPreferences} from '../packages/ui/preferences'
import { setupUpdates, needsUpdateCheck, showAptNotice } from "./updates"
import { getBundleType } from "@tauri-apps/api/app"
import build from '../public/version.json'
import { isTauri, invoke } from "@tauri-apps/api/core"
import { TauriDesktopAdapter } from "./adapters/desktop"
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from '../packages/ui'
import { FileAdapter } from './adapters/pwa'
import { platform } from '../packages/file-launch'
const native = isTauri()
const target = platform(native)
if (target==='desktop') {
  void listen('iiif-trim',()=>window.dispatchEvent(new Event('himotoku-iiif-trim'))).catch(console.error)
}
if(target==='android'){
  const host=window as Window & {
    himotokuMemory?:(freeMiB:number,trim:boolean,thresholdMib:number)=>void
    himotokuInsets?:(...values:number[])=>void
  }
  const html=document.documentElement
  html.classList.add('android')
  let insets:number[]=[]
  function layoutInsets() {
    const edges=['left','top','right','bottom']
    insets.forEach((pixels,i)=>{
      const name=(i<4?'--frame-':'--native-')+edges[i%4]
      html.style.setProperty(name,Math.ceil(pixels/devicePixelRatio)+'px')
    })
  }
  host.himotokuInsets=(...values)=>{insets=values;layoutInsets()}
  window.addEventListener('resize',layoutInsets)
  let underPressure=false
  host.himotokuMemory=(freeMib,trim,thresholdMib)=>{
    void invoke('mobile_memory',{freeMib,trim,thresholdMib}).catch(console.error)
    if(trim || (freeMib<384 && !underPressure)) window.dispatchEvent(new Event('himotoku-trim'))
    underPressure=freeMib<384
  }
}
async function startViewer(){
  if(target==='desktop'){
    await loadPreferences(build.channel,(values,migrate)=>invoke('preferences',{values,migrate}))
      .catch(error=>console.error('設定を読み込めませんでした',error))
  }
  const backend = target === 'desktop' ? new TauriDesktopAdapter() : new FileAdapter(target)
  mount(document.querySelector('main')!, backend, name => {
    document.title = name + (build.channel==='beta' ? ' — himotoku-beta' : ' — himotoku')
    if (target === 'desktop') void getCurrentWindow().setTitle(document.title).catch(console.error)
  })
  await startUpdates()
}
async function startUpdates() {
  const ios = location.protocol === 'himotoku:' && location.hostname === 'localhost'
  if((target === 'web' && !ios) || build.channel === 'dev') return
  if(target === 'desktop' && !await needsUpdateCheck(getBundleType)) return showAptNotice()
  const suffix = target==='desktop' ? await invoke<string>('update_suffix') : undefined
  setupUpdates({...build,platform:ios?'ios':target,suffix}, async (tag,url)=>{
    if(ios) return location.assign(url)
    if(target === 'desktop') return invoke<void>('open_release',{tag})
    const port = (window as Window & {imagePicker?:MessagePort}).imagePicker
    if(!port) throw Error()
    port.postMessage('release:'+tag)
  },suffix?.endsWith('-setup.exe') ? {
    unrestricted:()=>invoke<boolean>('unrestricted_network'),
    automatic:await invoke<boolean>('background_updates',{enabled:null}).catch(()=>false),
    configure:enabled=>invoke<boolean>('background_updates',{enabled}),
    restart:()=>invoke<void>('restart_updated')
  } : undefined)
}
void startViewer().catch(console.error)
if(target === 'desktop' && import.meta.env.HIMOTOKU_LINUX) {
  void import('./linux-renderer').then(({setupRenderer})=>
    setupRenderer(enabled=>invoke<boolean>('software_rendering',{enabled}))
  ).catch(console.error)
}
