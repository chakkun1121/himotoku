import { appLink, readAppLink, takeIIIF, webBeta } from '../../packages/file-launch/iiif-link'
import build from '../../public/version.json'
import { LargeWebImage, webLimitBytes } from '../../packages/file-launch/web-limit'
import { invoke } from '@tauri-apps/api/core'
import { nativeFiles, saveDocument } from '../../packages/file-launch/android'
import { nativeRaster } from './desktop'
import type { Source } from '../../packages/core/raster'
import type { BackendAdapter } from '../../packages/core'
import { listenForFiles, type Platform } from '../../packages/file-launch'
import { BrowserFallbackAdapter } from './browser'

export class FileAdapter extends BrowserFallbackAdapter {
  constructor(private readonly platform: Platform, private readonly host: Window = window) {
    super()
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
    const port=(this.host as Window & {imagePicker?:MessagePort}).imagePicker
    if (!port) throw Error()
    port.postMessage('help')
  }
  settingsPage(show: boolean) {
    if (this.platform === 'android')
      (this.host as Window & {imagePicker?:MessagePort}).imagePicker?.postMessage(show?'settings':'viewer')
  }
  get saveOnApply() { return this.platform === 'android' }

  override async download(ext: string, data: AsyncIterable<Uint8Array>) {
    if (this.platform !== 'android') return super.download(ext, data)
    const port = (this.host as Window & {imagePicker?:MessagePort}).imagePicker
    if (!port) throw new Error('保存先を選択できません')
    return saveDocument(port, ext, data)
  }

  async reopen(key:string) {
    const port=(this.host as Window & {imagePicker?:MessagePort}).imagePicker
    if(port) { port.postMessage('recent:'+key); return }
    return this.open()
  }
  retain(key:string) {
    const port=(this.host as Window & {imagePicker?:MessagePort}).imagePicker
    port?.postMessage('retain:'+key)
    if(this.platform==='android')void invoke('mobile_history',{key,retain:true}).catch(console.warn)
  }
  async forget(key:string) {
    if(this.platform==='android')await invoke('mobile_history',{key,retain:false}).catch(console.warn)
    ;(this.host as Window & {imagePicker?:MessagePort}).imagePicker?.postMessage('forget:'+key)
  }

  async setFullscreen(active:boolean) {
    const port=(this.host as Window & {imagePicker?:MessagePort}).imagePicker
    if(this.platform==='android' && port) {
      port.postMessage(active?'fullscreen':'windowed')
    } else if(active) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  }

  private tokens:string[]=[]
  override async open(file?:File | File[]) {
    if(this.platform!=='android') return super.open(file)
    const picker=(this.host as Window & {imagePicker?:MessagePort}).imagePicker
    if(!file && picker){ picker.postMessage('open'); return }
    const tokens=(Array.isArray(file)?file:file?[file]:[]).flatMap(f=>nativeFiles.get(f)??[])
    try {
      const result=await super.open(file)
      if(result) {
        this.release(this.tokens)
        this.tokens=tokens
      }
      return result
    } catch(error) {
      this.release(tokens)
      throw error
    }
  }

  private release(tokens:string[]) {
    for (const token of tokens) void invoke('mobile_release',{token}).catch(console.error)
  }

  protected override async image(file: File) {
    if(this.platform==='web' && file.size>webLimitBytes && this.host.location.protocol!=='himotoku:')
      throw new LargeWebImage()
    const token=nativeFiles.get(file)
    if(!token) {
      try { return await super.image(file) }
      catch(error) {
        // The packaged iOS viewer can still use an OS decoder when the
        // WebAssembly working set would exceed the browser worker budget.
        if(this.host.location.protocol !== 'himotoku:' ||
           !/JPEG (XL|2000).*メモリが足りません/.test(String(error))) throw error
        try { return await this.decode(file) } catch { throw error }
      }
    }
    const source=await invoke<Source>('mobile_source',{token})
    const image=await nativeRaster(source,this,file.name)
    // Desktop-only editing commands are not available on Android.
    image.metadataHeader = async()=>new Uint8Array(await invoke<ArrayBuffer>('metadata_header',{source}))
    delete image.source
    return image
  }

  onDrop: NonNullable<BackendAdapter['onDrop']> = open => listenForFiles({
    platform: this.platform,
    host: this.host,
    open,
    files: files => this.open(files)
  })
}
