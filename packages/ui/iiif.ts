import { httpUrl, ndlExample, parseInfo, serviceEntries } from '../core/iiif'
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

// Measured on 420 px previews of NDL 2541003. Frames 1 and 2 show
// separate views of the cover. Leave other manifests and revisions alone.
function exampleSeams(images:Raster[]):[number,number][] {
  if(images.length!==32||images.some(i=>i.naturalWidth!==6713||i.naturalHeight!==8165))return []
  const offsets=[
    [0,0],[0,0],[147,-3],[104,3],[97,4],[148,0],[154,2],[149,0],
    [153,-1],[149,-1],[157,2],[148,-2],[148,-1],[141,4],[155,2],[151,0],
    [146,-2],[145,0],[161,0],[144,-2],[163,5],[142,-2],[153,2],[146,-3],
    [148,2],[151,5],[151,-2],[148,-4],[154,7],[152,-6],[158,1],
  ]
  const scale=images[0].naturalWidth/420
  return offsets.map(([overlap,dy])=>[Math.round(overlap*scale),Math.round(-dy*scale)])
}

export async function openIIIF(url:string, signal?:AbortSignal): Promise<OpenedImage> {
  // Only the example opens among the figures on frames 15–16.
  const example=url===ndlExample
  const root=httpUrl(example?url.split('#')[0]:url)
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
  const image=images.length===1 ? images[0] : join(images,example?exampleSeams(images):[])
  image.remote=true
  return {image,url:root,initialProgress:example ? 0.49 : undefined,metadata:description,name:new URL(root).hostname+' — IIIF'}
}
