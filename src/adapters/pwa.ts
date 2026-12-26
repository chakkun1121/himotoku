import { LargeWebImage, webLimitBytes } from '../../packages/file-launch/web-limit'
import { invoke } from '@tauri-apps/api/core'
import { nativeFiles, saveDocument } from '../../packages/file-launch/android'
import { nativeRaster, metadataHeader } from './native-raster'
import type { Source } from '../../packages/core/raster'
import type { BackendAdapter } from '../../packages/core'
import { listenForFiles } from '../../packages/file-launch'
import { FilePlatform } from './file-platform'

export class FileAdapter extends FilePlatform {
  override async download(ext: string, data: AsyncIterable<Uint8Array>) {
    if (this.platform !== 'android') return super.download(ext, data)
    const port = this.picker
    if (!port) throw new Error('保存先を選択できません')
    return saveDocument(port, ext, data)
  }

  async reopen(key:string) {
    const port=this.picker
    if(port) { port.postMessage('recent:'+key); return }
    return this.open()
  }
  retain(key:string) {
    this.picker?.postMessage('retain:'+key)
    if(this.platform==='android')void invoke('mobile_history',{key,retain:true}).catch(console.warn)
  }
  async forget(key:string) {
    if(this.platform==='android')await invoke('mobile_history',{key,retain:false}).catch(console.warn)
    this.picker?.postMessage('forget:'+key)
  }

  private tokens:string[]=[]
  override async open(file?:File | File[]) {
    if(this.platform!=='android') return super.open(file)
    const picker=this.picker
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
    image.metadataHeader = ()=>metadataHeader(source)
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
