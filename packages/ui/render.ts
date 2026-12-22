import { visibleTiles, type Raster } from '../core/raster'
import { original, type Edit, type Rect } from '../core/edit'
import { png } from '../core/png'

type Progress = (progress: string) => void
export async function region(image: Raster, edit: Edit, area:Rect, width:number, height:number) {
  const canvas = document.createElement('canvas')
  canvas.width=width; canvas.height=height
  const ctx=canvas.getContext('2d')!
  ctx.scale(width/area.w,height/area.h)
  const cx=image.naturalWidth/2,cy=image.naturalHeight/2
  ctx.translate(cx-edit.x-area.x,cy-edit.y-area.y)
  ctx.rotate(edit.angle*Math.PI/180)
  ctx.translate(-cx,-cy)
  for (const layer of image.layers ?? [{image,...original(image)}]) {
    const part=layer.image
    ctx.save()
    ctx.translate(layer.x,layer.y)
    ctx.scale(layer.w/part.naturalWidth,layer.h/part.naturalHeight)
    if (!part.tile) ctx.drawImage(part as HTMLImageElement,0,0)
    else {
      const m=ctx.getTransform(), inv=m.inverse()
      const corners=[[0,0],[width,0],[0,height],[width,height]].map(([x,y])=>inv.transformPoint({x,y}))
      const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
      const tiles=visibleTiles(part,Math.hypot(m.a,m.b),Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys))
      if (tiles.length) {
        const {x,y,step}=tiles[0], end=tiles[tiles.length-1]
        const buffer=document.createElement('canvas')
        buffer.width=(end.x-x)/step+end.w
        buffer.height=(end.y-y)/step+end.h
        const dst=buffer.getContext('2d')!
        for (const tile of tiles) {
          const source=await part.tile(tile)
          dst.drawImage(source,(tile.x-x)/step,(tile.y-y)/step)
          if(source instanceof ImageBitmap) source.close()
        }
        ctx.drawImage(buffer,x,y,buffer.width*step,buffer.height*step)
        buffer.width=0
      }
    }
    ctx.restore()
  }
  return canvas
}

export function fullPNG(image:Raster,edit:Edit,progress:Progress,tags?:import('../archive').Tags) {
  async function* rows(){
    const size=Math.max(1,Math.min(512,Math.floor(16_000_000/edit.w)))
    for(let y=0;y<edit.h;y+=size){
      const h=Math.min(size,edit.h-y)
      const lines=Array.from({length:h},()=>new Uint8Array(edit.w*4+1))
      for(let x=0;x<edit.w;x+=4096){
        const w=Math.min(4096,edit.w-x)
        const canvas=await region(image,edit,{x,y,w,h},w,h)
        const pixels=canvas.getContext('2d')!.getImageData(0,0,w,h).data
        lines.forEach((line,i)=>line.set(pixels.subarray(i*w*4,(i+1)*w*4),1+x*4))
        canvas.width=0
        progress('結合中　'+Math.floor(100*(y+h*(x+w)/edit.w)/edit.h)+'％')
      }
      yield* lines
    }
  }
  return png(edit.w,edit.h,rows(),tags)
}
