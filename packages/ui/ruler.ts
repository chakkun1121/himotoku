import type { Raster } from '../core/raster'
import { tickPitch } from '../core/ruler'

// Only inspect two narrow strips. Do not request IIIF data or decode a full scan.
export async function detectRuler(scene:Raster) {
  const layer=scene.layers?.[0]
  const image=layer?.image ?? scene
  if (image.remote || (image.tile && !image.source)) return
  const step=2**Math.max(0,Math.ceil(Math.log2(image.naturalHeight/2048)))
  const w=Math.min(512,Math.floor(image.naturalWidth/step))
  const h=Math.floor(image.naturalHeight/(4*step))
  if (w<48 || !h) return
  const x=Math.floor((image.naturalWidth-w*step)/2)
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  for(const y of [image.naturalHeight-h*step,0]) {
    if(image.tile) {
      const tile=await image.tile({x,y,w,h,step})
      ctx.drawImage(tile,0,0)
      if(tile instanceof HTMLCanvasElement)tile.width=0
      else if(typeof ImageBitmap!=='undefined' && tile instanceof ImageBitmap)tile.close()
    } else {
      ctx.drawImage(image as HTMLImageElement,x,y,w*step,h*step,0,0,w,h)
    }
    const pitch=tickPitch(ctx.getImageData(0,0,w,h).data,w,h)
    if(pitch)return pitch*step*(layer ? layer.w/image.naturalWidth : 1)
  }
}
