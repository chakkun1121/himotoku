import { Gallery, type BackendAdapter, type OpenedImage } from '../../packages/core'

import { pngHeader } from '../../packages/core/scanlines'
import type { Raster } from '../../packages/core/raster'

async function fileDigest(file:File) {
  const {sha256}=await import('@noble/hashes/sha2.js')
  const hash=sha256.create()
  const chunk=1024*1024
  for(let start=0;start<file.size;start+=chunk)
    hash.update(new Uint8Array(await file.slice(start,start+chunk).arrayBuffer()))
  return Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('')
}

export class BrowserFallbackAdapter implements BackendAdapter {
  cached?: BackendAdapter["cached"]
  preview?: (packet: ArrayBuffer) => void
  progress?: (percent: number) => void

  protected async image(file:File):Promise<Raster> {
    const cached=this.cached
    const digest=await fileDigest(file).catch(()=>undefined)
    if(cached!==this.cached)throw new Error('画像の読み込みを中止しました')
    if(digest)cached?.(digest)
    const image=await this.decodeFile(file)
    image.digest=digest
    return image
  }

  private async decodeFile(file:File):Promise<Raster> {
    if(file.type==='image/jxl'||/\.jxl$/i.test(file.name)){
      const {openJXL}=await import('../../packages/jxl')
      return openJXL(file)
    }
    if(/^image\/(jp2|j2c|j2k|x-jp2)$/i.test(file.type)||/\.(jp2|jpg2|j2k|j2c|jpc)$/i.test(file.name)){
      const {openJP2}=await import('../../packages/jp2')
      return openJP2(file)
    }
    if(file.type==='image/tiff' || /\.(tiff?|btf|tf8|bigtiff)$/i.test(file.name)) {
      const {openTiff}=await import('./tiff')
      return openTiff(file)
    }
    const info=await pngHeader(file)
    if(!info || (Math.max(info.width,info.height)<=8192 && info.width*info.height<=16000000)
        || !('OffscreenCanvas' in window) || !('DecompressionStream' in window)) return this.decode(file)
    const progress=this.progress
    const cache='himotoku-tiles-'+crypto.randomUUID()
    const remove=()=>{void navigator.storage?.getDirectory?.().then(dir=>dir.removeEntry(cache)).catch(()=>{})}
    const budget=(/Android|iPhone|iPad/.test(navigator.userAgent)?24:96)*1024*1024
    const worker=new Worker(new URL('./png-worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<Raster>((resolve,reject)=>{
        worker.onerror=reject
        worker.onmessage=({data})=>{
          if(data.error) return reject(new Error(data.error))
          if(data.percent!==undefined) return progress?.(data.percent)
          const {tw,th,storage,tiles}=data
          const dispose=()=>{
            tiles.clear()
            if(storage)remove()
            window.removeEventListener('pagehide',hide)
          }
          const hide=(event:PageTransitionEvent)=>{ if(!event.persisted)dispose() }
          if(storage)window.addEventListener('pagehide',hide)
          resolve({
            naturalWidth:info.width,naturalHeight:info.height,tileWidth:tw,tileHeight:th,dispose,
            factors:Array.from({length:1+Math.log2(data.step)},(_,i)=>2**i),
            tile({x,y,step}){
              const value=tiles.get([step,x/step/tw,y/step/th].join('/'))
              return createImageBitmap(storage?storage.slice(value[0],value[0]+value[1],'image/png'):value)
            }
          })
        }
        worker.postMessage({...info,file,budget,cache})
      })
    } catch(error) {remove();throw error} finally { worker.terminate() }
  }
  async download(ext: string, data: AsyncIterable<Uint8Array>) {
    const parts: BlobPart[]=[]
    for await (const part of data) parts.push(new Uint8Array(part))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(parts,{type: ext==='pdf' ? 'application/pdf' : ext==='j2k'?'image/j2c':'image/'+ext}))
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
        input.accept = 'image/jpeg,.jpe,.jfif,image/bmp,.btf,.tf8,.bigtiff,.jpg2,image/png,image/webp,image/gif,image/tiff,.tif,.tiff,image/jxl,.jxl,image/jp2,image/j2c,.jp2,.j2k,.j2c,.jpc'
        input.onchange = () => resolve(Array.from(input.files ?? []))
        input.oncancel = () => resolve(undefined)
        input.click()
      })
    }
    if (!file) return
    const files = Array.isArray(file) ? file : [file]
    const gallery = new Gallery(files.map(item => item.name), index => this.image(files[index]), files)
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
