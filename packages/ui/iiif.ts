import { httpUrl, parseInfo, services } from '../core/iiif'
import { join } from '../core/edit'
import type { OpenedImage } from '../core'
import type { Raster } from '../core/raster'

async function read(url: string) {
  const response = await fetch(url,{credentials:'omit'})
  if (!response.ok) throw new Error('画像サービスが応答しません')
  return response
}
export async function openIIIF(url: string): Promise<OpenedImage> {
  const root = httpUrl(url)
  const data = await (await read(root)).json()
  const urls = services(data,root)
  const images: Raster[] = []
  for (let start=0;start<urls.length;start+=6) {
    images.push(...await Promise.all(urls.slice(start,start+6).map(async (address):Promise<Raster>=>{
      const info = parseInfo(address===root ? data : await (await read(address)).json(),address)
      return {...info, remote:true, async tile(region) {
        const response = await read(info.request(region))
        const bitmap = await createImageBitmap(await response.blob())
        if (bitmap.width===region.w && bitmap.height===region.h) return bitmap
        const canvas = document.createElement('canvas')
        canvas.width=region.w; canvas.height=region.h
        canvas.getContext('2d')!.drawImage(bitmap,0,0,region.w,region.h)
        bitmap.close()
        return canvas
      }}
    })))
  }
  const image = images.length===1 ? images[0] : join(images)
  image.remote=true
  return {image,name:new URL(root).hostname+' — IIIF'}
}
