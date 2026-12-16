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
    himotokuMemory?:(freeMiB:number,trim:boolean)=>void
    himotokuInsets?:(left:number,top:number,right:number,bottom:number)=>void
  }
  host.himotokuInsets=(left,top,right,bottom)=>{
    for (const [edge, pixels] of Object.entries({left,top,right,bottom}))
      document.documentElement.style.setProperty('--native-'+edge, Math.ceil(pixels / devicePixelRatio)+'px')
  }
  let underPressure=false
  host.himotokuMemory=(freeMib,trim)=>{
    void invoke('mobile_memory',{freeMib,trim}).catch(console.error)
    if(trim || (freeMib<384 && !underPressure)) window.dispatchEvent(new Event('himotoku-trim'))
    underPressure=freeMib<384
  }
}
const backend = target === 'desktop' ? new TauriDesktopAdapter() : new FileAdapter(target)
mount(document.querySelector('main')!, backend, name => {
  document.title = name + (build.channel==='beta' ? ' — himotoku-beta' : ' — himotoku')
  if (target === 'desktop') void getCurrentWindow().setTitle(document.title).catch(console.error)
})
