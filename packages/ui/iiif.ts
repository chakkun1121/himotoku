import { httpUrl, parseInfo, serviceEntries } from '../core/iiif'
import { join } from '../core/edit'
import type { OpenedImage } from '../core'
import type { Raster } from '../core/raster'

async function read(url:string, signal:AbortSignal|undefined, limit:number) {
  const response=await fetch(url,{credentials:'omit',signal})
  if (!response.ok || !response.body) throw new Error('画像サービスが応答しません')
  const reader=response.body.getReader()
  const chunks:BlobPart[]=[]
  let size=0
  for (;;) {
    const {done,value}=await reader.read()
    if (done) break
    size+=value.byteLength
    if (size>limit) {
      await reader.cancel()
      throw new Error('画像サービスの応答が大きすぎます')
    }
    chunks.push(value)
  }
  return new Blob(chunks,{type:response.headers.get('content-type')||''})
}

async function metadata(url:string, signal?:AbortSignal) {
  return JSON.parse(await (await read(url,signal,16*1024*1024)).text())
}

export async function openIIIF(url:string, signal?:AbortSignal): Promise<OpenedImage> {
  const root=httpUrl(url)
  const doc=await metadata(root,signal)
  const entries=serviceEntries(doc,root)
  // Retain descriptive fields without holding all canvas and tile definitions.
  const description=Object.fromEntries(Object.entries(doc).filter(([key])=>
    !['items','sequences','structures','annotations'].includes(key)))
  const images:Raster[]=[]
  for (let start=0;start<entries.length;start+=4) {
    images.push(...await Promise.all(entries.slice(start,start+4).map(async (entry):Promise<Raster>=>{
      const info=parseInfo(entry.info ?? await metadata(entry.url,signal),entry.url)
      return {...info,remote:true,async tile(region,abort) {
        const blob=await read(info.request(region),abort,8*1024*1024)
        abort?.throwIfAborted()
        const bitmap=await createImageBitmap(blob)
        if (bitmap.width===region.w && bitmap.height===region.h) return bitmap
        try {
          const canvas=document.createElement('canvas')
          canvas.width=region.w; canvas.height=region.h
          canvas.getContext('2d')!.drawImage(bitmap,0,0,region.w,region.h)
          return canvas
        } finally { bitmap.close() }
      }}
    })))
  }
  const image=images.length===1 ? images[0] : join(images)
  image.remote=true
  return {image,url:root,metadata:description,name:new URL(root).hostname+' — IIIF'}
}
