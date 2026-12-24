import { readAppLink } from '../../packages/file-launch/iiif-link'
import build from '../../public/version.json'
import { listenForFiles } from '../../packages/file-launch'
import { imageWindow, linuxNeedsMaximize } from './window-size'
import { getCurrentWindow, currentMonitor, PhysicalSize, PhysicalPosition } from '@tauri-apps/api/window'
import { openIIIF } from '../../packages/ui/iiif'
import { join, original, type Edit, type Format } from '../../packages/core/edit'
import type { Region, Raster, Source } from '../../packages/core/raster'
import { Channel, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { Gallery, type AlignmentOptions, type OpenedImage, type BackendAdapter } from '../../packages/core'
import { BrowserFallbackAdapter } from './browser'

function sceneLayers(image:Raster){
  return (image.layers ?? [{image,...original(image)}]).map(({image,x,y,w,h})=>
    ({source:image.source,x,y,w,h}))
}

type Listing = { id: number, names: string[] }

export class TauriDesktopAdapter extends BrowserFallbackAdapter {
  clearImageCache(){return invoke<void>("clear_image_cache")}
  readonly saveOnApply = true
  readonly windowControls = getCurrentWindow()
  private active?: number
  private listening?: Promise<() => void>

  openHelp() { return invoke<void>('open_help') }
  tileBudget() { return invoke<number>('tile_budget') }
  async metadataHeader(source:Source) {
    return new Uint8Array(await invoke<ArrayBuffer>('metadata_header',{source}))
  }
  imageTags: NonNullable<BackendAdapter['imageTags']> = source => invoke('image_tags', {source})
  imageInfo: NonNullable<BackendAdapter['imageInfo']> = source => invoke('image_info', {source})

  private resizeRequest = 0
  fitWindow(width: number, height: number) {
    return this.placeWindow({width,height})
  }
  private async placeWindow(image?:{width:number,height:number}) {
    const request = ++this.resizeRequest
    const win = this.windowControls
    const [monitor, origin, maximized, fullscreen] = await Promise.all([
      currentMonitor(), win.outerPosition().catch(() => null), win.isMaximized(), win.isFullscreen()
    ])
    if (!monitor || maximized || fullscreen || request !== this.resizeRequest) return
    const area = monitor.workArea
    if (!area.size.width || !area.size.height) return
    const bounds = image && imageWindow(image, area, monitor.scaleFactor, origin ?? area.position)
    if(import.meta.env.HIMOTOKU_LINUX){
      const [outer,inner]=await Promise.all([win.outerSize(),win.innerSize()])
      if(request!==this.resizeRequest)return
      if(linuxNeedsMaximize(area,origin,outer,bounds && {inner,target:bounds})){
        await win.maximize()
        return
      }
    }
    if(!bounds)return
    await win.setSize(new PhysicalSize(bounds.width, bounds.height))
    if (origin && request === this.resizeRequest && (origin.x !== bounds.x || origin.y !== bounds.y))
      await win.setPosition(new PhysicalPosition(bounds.x, bounds.y))
  }

  private async folder(source: 'launch' | 'dialog' | 'drop' | 'recent', recent?:string) {
    const listing = await invoke<Listing | null>('open_gallery', { source, recent, active: this.active })
    if (!listing) return
    const { id, names } = listing
    const gallery = new Gallery(names, async index => {
      const source = { id, index }
      return nativeRaster(source,this,names[index])
    })
    const opened = await gallery.at(gallery.start)
    if (opened) this.active = id
    return opened
  }

  async join(opened: OpenedImage, alignment?: AlignmentOptions, order=opened.gallery!.order) {
    const id = opened.image.source!.id
    const pair=alignment?.pair
    if(import.meta.env.HIMOTOKU_LINUX && !pair)void this.placeWindow().catch(console.error)
    const sources = (pair??order).map(index => ({id, index}))
    const build = (sizes: [number,number][], seams: [number,number][]) =>
      join(sources.map((source,i) => raster(source,...sizes[i])),seams)
    if (!alignment) return build(await invoke('sizes',{sources}),sources.slice(1).map(() => [0,0]))

    const progress = new Channel<number>()
    progress.onmessage = alignment.progress
    const cancel = () => { void invoke('cancel_align').catch(console.error) }
    alignment.signal.addEventListener('abort',cancel,{once:true})
    try {
      const result = await invoke<{sizes:[number,number][], seams:[number,number][]}|null>('align',{sources,progress})
      if (result && !alignment.signal.aborted) return build(result.sizes,result.seams)
    } finally {
      alignment.signal.removeEventListener('abort',cancel)
    }
  }

  trim(image: Raster) { return invoke<Edit>('auto_trim',{layers:sceneLayers(image)}) }

  save(image: Raster, edit: Edit, format: Format, quality: number) {
    const layers=sceneLayers(image)
    return invoke<boolean>('export_scene',{layers, edit, format, quality})
  }

  override async download(ext: string, data: AsyncIterable<Uint8Array>) {
    if (!await invoke<boolean>('begin_download',{ext})) return false
    let success=false
    try {
      for await (const chunk of data) {
        for(let i=0;i<chunk.length;i+=1048576) {
          await invoke('write_chunk',chunk.slice(i,i+1048576))
        }
      }
      success=true
      return true
    } finally {
      await invoke('finish_download',{success})
    }
  }

  async launchImage(signal?:AbortSignal) {
    await this.listening
    const url = await invoke<string|null>('launch_url')
    if(!url)return this.folder('launch')
    if(/^https?:/i.test(url))return openIIIF(url,signal)
    const source=readAppLink(url,build.channel==='beta')
    return source?openIIIF(source,signal):undefined
  }

  override open(file?: File | File[]) {
    return file ? super.open(file) : this.folder('dialog')
  }

  onDrop(callback: (load: () => Promise<OpenedImage | undefined>) => void) {
    this.listening = listenForFiles({
      platform: 'desktop',
      open: callback,
      files: files => this.open(files),
      desktop: async open => {
        const files=await listen('image-dropped', () => open(() => this.folder('drop')))
        const links=await listen<string>('iiif-open',event=>open(async()=>{
          const source=readAppLink(event.payload,build.channel==='beta')
          return source?openIIIF(source):undefined
        }))
        return ()=>{links();files()}
      }
    })
    return this.listening
  }

  remember(source: Source) { return invoke<string>('remember_source',{source}) }
  reopen(key:string) { return this.folder('recent',key) }
  forget(key:string) { return invoke<void>('forget_source',{key}) }

}

export async function nativeRaster(source:Source,adapter:Pick<BackendAdapter,"preview"|"progress"|"cached">,name=""):Promise<Raster>{
      const progress = new Channel<number>()
      progress.onmessage = adapter.progress ?? (() => {})
      const preview = new Channel<ArrayBuffer | number[]>()
      const show=adapter.preview
      preview.onmessage = packet => show?.(packet instanceof ArrayBuffer ? packet : new Uint8Array(packet).buffer)
      const cached=adapter.cached
      const hashing=invoke<string|null>("image_digest",{source}).catch(()=>null)
      // PNG scan caches need the fingerprint before decoding. Seekable images
      // can start painting the visible portion while the full file is hashed.
      if(/\.(jxl|jp2|jpg2|jpc|j2k|j2c|tiff?|btf|tf8|bigtiff)$/i.test(name)){
        const [width,height]=await invoke<[number,number]>('dimensions',{source,progress,preview})
        const result=raster(source,width,height)
        result.onDemand=true
        result.digestReady=hashing.then(digest=>{
          if(!digest)return
          result.digest=digest
          if(cached===adapter.cached)cached?.(digest)
        })
        return result
      }
      const digest=await hashing
      if(cached!==adapter.cached)throw new Error('画像の読み込みを中止しました')
      if(digest)cached?.(digest)
      const [naturalWidth, naturalHeight] = await invoke<[number, number]>('dimensions', { source, progress, preview })
      return {...raster(source, naturalWidth, naturalHeight),digest:digest??undefined}
}

function raster(source: Source, naturalWidth: number, naturalHeight: number): Raster {
      return {
        source, naturalWidth, naturalHeight,
        async tile(region: Region) {
          const bytes = await invoke<ArrayBuffer>('tile', { source, region })
          const canvas = document.createElement('canvas')
          canvas.width = region.w
          canvas.height = region.h
          canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), region.w, region.h), 0, 0)
          return canvas
        }
      }
}
