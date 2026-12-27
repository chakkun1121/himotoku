import type { Region, Raster, Source } from '../../packages/core/raster'
import { Channel, invoke } from '@tauri-apps/api/core'
import type { BackendAdapter } from '../../packages/core'

export async function metadataHeader(source:Source) {
  return new Uint8Array(await invoke<ArrayBuffer>('metadata_header',{source}))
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
    // JXL dimensions may wait for the entire native decode. Start reading
    // cached tiles as soon as the fingerprint is available.
    const identified=hashing.then(digest=>{
      if(digest && cached===adapter.cached)cached?.(digest)
      return digest
    })
    const [width,height]=await invoke<[number,number]>('dimensions',{source,progress,preview})
    const result=raster(source,width,height)
    result.onDemand=true
    result.digestReady=identified.then(digest=>{
      if(!digest)return
      result.digest=digest
    })
    return result
  }
  const digest=await hashing
  if(cached!==adapter.cached)throw new Error('画像の読み込みを中止しました')
  if(digest)cached?.(digest)
  const [naturalWidth, naturalHeight] = await invoke<[number, number]>('dimensions', { source, progress, preview })
  return {...raster(source, naturalWidth, naturalHeight),digest:digest??undefined}
}

export function raster(source: Source, naturalWidth: number, naturalHeight: number): Raster {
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
