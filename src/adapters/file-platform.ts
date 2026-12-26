import { appLink, readAppLink, takeIIIF, webBeta } from '../../packages/file-launch/iiif-link'
import build from '../../public/version.json'
import { invoke } from '@tauri-apps/api/core'
import type { Platform } from '../../packages/file-launch'
import { BrowserFallbackAdapter } from './browser'

export class FilePlatform extends BrowserFallbackAdapter {
  constructor(protected readonly platform: Platform, protected readonly host: Window = window) {
    super()
  }

  protected get picker() {
    return (this.host as Window & {imagePicker?:MessagePort}).imagePicker
  }

  get appLink(){
    if(this.platform!=='web'||!['http:','https:'].includes(this.host.location.protocol))return undefined
    return (source?:string)=>appLink(webBeta(this.host.location.pathname),source)
  }
  listenIIIF(receive:(source:string)=>void,signal:AbortSignal){
    if(this.appLink){
      const source=takeIIIF(this.host)
      if(source!==null)receive(source)
      return
    }
    const deliver=(raw:string)=>{
      try{
        const source=readAppLink(raw,build.channel==='beta')
        if(source)receive(source)
      }catch{receive('')}
    }
    if(this.platform==='android'){
      this.host.addEventListener('message',event=>{
        if(event.source===null&&typeof event.data==='string'&&event.data.startsWith('iiif-link:'))
          deliver(event.data.slice('iiif-link:'.length))
      },{signal})
    }else if(this.host.location.protocol==='himotoku:'){
      this.host.addEventListener('himotoku-link',e=>deliver((e as CustomEvent<string>).detail),{signal})
    }
  }

  async clearImageCache(){if(this.platform==="android")await invoke("clear_image_cache")}
  async tileBudget(){
    if(this.platform==='android')return invoke<number>('tile_budget')
    const memory=(navigator as Navigator & {deviceMemory?:number}).deviceMemory
    return memory && memory>=4 ? (memory>=8?48:16) : 0
  }
  get browserHistory() { return this.platform === 'web' }
  openHelp() {
    if (this.platform==='web') {
      this.host.open('/help/', '_blank', 'noopener')
      return
    }
    const port=this.picker
    if (!port) throw Error()
    port.postMessage('help')
  }
  settingsPage(show: boolean) {
    if (this.platform === 'android')
      this.picker?.postMessage(show?'settings':'viewer')
  }
  get saveOnApply() { return this.platform === 'android' }

  async setFullscreen(active:boolean) {
    const port=this.picker
    if(this.platform==='android' && port) {
      port.postMessage(active?'fullscreen':'windowed')
    } else if(active) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  }
}
