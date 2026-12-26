import type { Raster, Region } from '../core/raster'
import { sizeCanvas, addGap } from './canvas'

export type Job = {image: Raster, region: Region, matrix: DOMMatrix}
export type Tile = ImageBitmap | HTMLCanvasElement

export class RemoteSurface {
  protected buffer = document.createElement('canvas')
  protected direct?: CanvasRenderingContext2D
  protected transform = ''
  painted=false
  gaps(){
    const path=new Path2D()
    for(const {region:r,image,matrix} of this.jobs.values()){
      addGap(path,image,r,matrix)
    }
    if(this.direct)this.preview=true
    return path
  }
  protected preview = false
  protected previous?: {matrix:DOMMatrix,width:number,height:number}
  protected jobs = new Map<string,Job>()

  invalidate() {
    this.previous=undefined
    this.transform=''
  }

  beforeResize() {
    const prev=this.previous
    if (!this.direct || !prev || document.hidden) return
    // Resizing clears the canvas. Keep a small copy only until the next paint.
    const scale=Math.min(1,Math.sqrt(524288/(prev.width*prev.height)))
    const w=Math.max(1,Math.round(prev.width*scale)), h=Math.max(1,Math.round(prev.height*scale))
    sizeCanvas(this.buffer,w,h)
    const ctx=this.buffer.getContext('2d')!
    ctx.globalCompositeOperation='copy'
    ctx.drawImage(this.direct.canvas,0,0,w,h)
    ctx.globalCompositeOperation='source-over'
    this.transform=''
  }

  protected resetSurface(ctx:CanvasRenderingContext2D, m:DOMMatrix, direct:boolean) {
    const {width,height}=ctx.canvas
    this.painted=false
    this.preview=false
    if (direct) {
      ctx.save()
      ctx.resetTransform()
      const prev=this.previous
      const snapshot=this.buffer.width>0 && this.buffer.height>0
      if (this.jobs.size && prev && (snapshot || (prev.width===width && prev.height===height))) {
        // Reproject only when exact tiles are missing. Copy also clears the
        // newly exposed area. The browser snapshots self-draws before writing.
        const sx=m.a/prev.matrix.a, sy=m.d/prev.matrix.d
        this.preview=true
        ctx.globalCompositeOperation='copy'
        ctx.drawImage(snapshot?this.buffer:ctx.canvas,m.e-prev.matrix.e*sx,m.f-prev.matrix.f*sy,prev.width*sx,prev.height*sy)
      } else ctx.clearRect(0,0,width,height)
      ctx.restore()
      if (snapshot) this.buffer.width=0
      this.previous={matrix:m,width,height}
    } else {
      this.previous=undefined
      sizeCanvas(this.buffer,width,height)
      this.buffer.getContext('2d')!.clearRect(0,0,width,height)
    }
  }

  protected blit({matrix:m,region:r,image}:Job, tile:Tile) {
    this.painted=true
    const ctx=this.direct ?? this.buffer.getContext('2d')!
    const right=Math.min(image.naturalWidth,r.x+r.w*r.step)
    const bottom=Math.min(image.naturalHeight,r.y+r.h*r.step)
    if (!m.b && !m.c) {
      // Snap adjacent tiles to the same physical edge, including partial tiles.
      const x=Math.round(m.a*r.x+m.e), y=Math.round(m.d*r.y+m.f)
      ctx.save()
      ctx.resetTransform()
      const w=Math.round(m.a*right+m.e)-x, h=Math.round(m.d*bottom+m.f)-y
      if (this.preview) ctx.clearRect(x,y,w,h)
      ctx.drawImage(tile,x,y,w,h)
      ctx.restore()
    } else {
      ctx.save()
      ctx.setTransform(m)
      const pad=.5/Math.hypot(m.a,m.b)
      ctx.drawImage(tile,r.x-pad,r.y-pad,right-r.x+2*pad,bottom-r.y+2*pad)
      ctx.restore()
    }
  }
}
