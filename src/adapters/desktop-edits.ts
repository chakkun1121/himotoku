import { join, original, type Edit, type Format } from '../../packages/core/edit'
import type { Raster } from '../../packages/core/raster'
import { Channel, invoke } from '@tauri-apps/api/core'
import type { AlignmentOptions, OpenedImage } from '../../packages/core'
import { raster } from './native-raster'
import { DesktopWindow } from './desktop-window'
import { BrowserFallbackAdapter } from './browser'

function sceneLayers(image:Raster){
  return (image.layers ?? [{image,...original(image)}]).map(({image,x,y,w,h})=>
    ({source:image.source,x,y,w,h}))
}

export class DesktopEdits extends BrowserFallbackAdapter {
  protected readonly placement = new DesktopWindow()
  readonly windowControls = this.placement.windowControls
  fitWindow(width:number, height:number) {
    return this.placement.fitWindow(width,height)
  }

  async join(opened: OpenedImage, alignment?: AlignmentOptions, order=opened.gallery!.order) {
    const id = opened.image.source!.id
    const pair=alignment?.pair
    if(import.meta.env.HIMOTOKU_LINUX && !pair)void this.placement.placeWindow().catch(console.error)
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
}
