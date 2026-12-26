import type { Raster, Region } from '../core/raster'
import { sizeCanvas } from './canvas'

export function tileSurface(ctx:CanvasRenderingContext2D, matrix:DOMMatrix, image:Raster,
                            regions:Region[], joined:boolean, canvas:HTMLCanvasElement) {
  let painted=false
  // Joined pages can have different widths on every pass. Reallocating
  // a shared canvas for each one is especially costly in WebKit. For
  // unrotated pages snap both sides of every tile to common screen pixels.
  // A single native scan can otherwise allocate a second canvas up to
  // 64 MiB, repeatedly copied as tiles arrive during the initial resize.
  const large=!!image.source && image.naturalWidth*image.naturalHeight>=128*1024*1024
  const direct=(joined || large) && !matrix.b && !matrix.c && matrix.a>0 && matrix.d>0
  const { x, y, step } = regions[0]
  const end = regions[regions.length-1]
  const w = (end.x-x)/step + end.w, h = (end.y-y)/step + end.h
  const buffer = direct ? ctx : canvas.getContext('2d')!
  if (direct) {
    if (canvas.width) canvas.width=0
    ctx.save()
    ctx.resetTransform()
  } else {
    sizeCanvas(canvas,w,h)
    buffer.clearRect(0,0,w,h)
  }
  const put=(pixels:CanvasImageSource, sx:number,sy:number,sw:number,sh:number,
             left:number,top:number,right:number,bottom:number)=>{
    painted=true
    if (!direct) {
      buffer.drawImage(pixels,sx,sy,sw,sh,(left-x)/step,(top-y)/step,(right-left)/step,(bottom-top)/step)
      return
    }
    const x0=Math.round(matrix.a*left+matrix.e), y0=Math.round(matrix.d*top+matrix.f)
    const x1=Math.round(matrix.a*Math.min(image.naturalWidth,right)+matrix.e)
    const y1=Math.round(matrix.d*Math.min(image.naturalHeight,bottom)+matrix.f)
    if (x1>x0 && y1>y0) ctx.drawImage(pixels,sx,sy,sw,sh,x0,y0,x1-x0,y1-y0)
  }
  function finish() {
    if (direct) ctx.restore()
    else ctx.drawImage(canvas, x, y, w*step, h*step)
    return painted
  }
  return { put, step, large, finish }
}
