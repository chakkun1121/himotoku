import { Gallery, type BackendAdapter, type OpenedImage } from '../../packages/core'

import { pngHeader } from '../../packages/core/scanlines'
import type { Raster } from '../../packages/core/raster'

export class BrowserFallbackAdapter implements BackendAdapter {
  progress?: (percent: number) => void

  private async image(file:File):Promise<Raster> {
    const info=await pngHeader(file)
    if(!info || (Math.max(info.width,info.height)<=8192 && info.width*info.height<=16000000)
        || !('OffscreenCanvas' in window) || !('DecompressionStream' in window)) return this.decode(file)
    const progress=this.progress
    const worker=new Worker(new URL('./png-worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<Raster>((resolve,reject)=>{
        worker.onerror=reject
        worker.onmessage=({data})=>{
          if(data.error) return reject(new Error(data.error))
          if(data.percent!==undefined) return progress?.(data.percent)
          resolve({
            naturalWidth:info.width,naturalHeight:info.height,tileWidth:256,tileHeight:256,
            factors:Array.from({length:1+Math.log2(data.step)},(_,i)=>2**i),
            tile({x,y,step}){
              return createImageBitmap(data.tiles.get([step,x/step/256,y/step/256].join('/')))
            }
          })
        }
        worker.postMessage({...info,file})
      })
    } finally { worker.terminate() }
  }
  async download(ext: string, data: AsyncIterable<Uint8Array>) {
    const parts: BlobPart[]=[]
    for await (const part of data) parts.push(new Uint8Array(part))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(parts,{type: ext==='pdf' ? 'application/pdf' : 'image/'+ext}))
    a.download = 'himotoku.'+ext
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    return true
  }

  async open(file?: File | File[]): Promise<OpenedImage | undefined> {
    if (!file) {
      file = await new Promise<File[] | undefined>(resolve => {
        const input = document.createElement('input')
        input.type = 'file'
        input.multiple = true
        input.accept = 'image/jpeg,image/png,image/webp,image/gif'
        input.onchange = () => resolve(Array.from(input.files ?? []))
        input.oncancel = () => resolve(undefined)
        input.click()
      })
    }
    if (!file) return
    const files = Array.isArray(file) ? file : [file]
    const gallery = new Gallery(files.map(item => item.name), index => this.image(files[index]))
    return gallery.at(0)
  }

  protected async decode(file: Blob) {
    const image = new Image()
    image.src = URL.createObjectURL(file)
    try {
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(image.src)
    }
  }
}
