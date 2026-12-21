import { sizeCanvas } from './canvas'
import { visibleTiles, type Raster, type Region } from '../core/raster'
import { original } from '../core/edit'

type Job = {image: Raster, region: Region, matrix: DOMMatrix}
type Tile = ImageBitmap | HTMLCanvasElement

function release(tile: Tile) {
  if (tile instanceof HTMLCanvasElement) tile.width=0
  else tile.close()
}

// Composite once per viewport. Eviction from the pan cache must not erase
// pixels from the current frame or cause another download on every redraw.
export class RemoteTiles {
  private buffer = document.createElement('canvas')
  private direct?: CanvasRenderingContext2D
  private image?: Raster
  private transform = ''
  painted=false
  gaps(){
    const path=new Path2D()
    for(const {region:r,image,matrix} of this.jobs.values()){
      const hole=new Path2D()
      hole.rect(r.x,r.y,Math.min(r.w*r.step,image.naturalWidth-r.x),Math.min(r.h*r.step,image.naturalHeight-r.y))
      path.addPath(hole,matrix)
    }
    if(this.direct)this.preview=true
    return path
  }
  private preview = false
  private previous?: {matrix:DOMMatrix,width:number,height:number}
  private jobs = new Map<string,Job>()
  private pending = new Map<string,AbortController>()
  private cache = new Map<string,Tile>()
  private pixels = 0
  private frame = 0
  private fetchTimer = 0
  private lastBatch = 0
  private mobile = /Android|iPhone|iPad/.test(navigator.userAgent)

  constructor(private redraw:()=>void, private error:()=>void, private overview:boolean) {}

  private failed=false
  get ready() { return !!this.image && !this.failed && !this.jobs.size && !this.frame }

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

  paint(ctx:CanvasRenderingContext2D, image:Raster, direct=false) {
    const {width,height}=ctx.canvas
    const m=ctx.getTransform()
    const transform=[direct,width,height,m.a,m.b,m.c,m.d,m.e,m.f].join('/')
    if (this.image!==image || transform!==this.transform) {
      if (this.image!==image) this.clear()
      this.image=image
      this.failed=false
      this.transform=transform
      this.jobs.clear()
      this.direct=direct?ctx:undefined
      const ready: [Job,Tile][]=[]
      // Invert once for the entire scroll. Layers differ only by translation
      // and scale, so a page outside these bounds needs no matrix or tile list.
      const inv=m.inverse()
      const corners=[[0,0],[width,0],[0,height],[width,height]].map(([x,y])=>inv.transformPoint({x,y}))
      const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
      const layers=image.layers ?? [{image,...original(image)}]
      for (const [i,layer] of layers.entries()) {
        if (layer.x>=right || layer.x+layer.w<=left || layer.y>=bottom || layer.y+layer.h<=top) continue
        const part=layer.image
        const sx=layer.w/part.naturalWidth, sy=layer.h/part.naturalHeight
        const matrix=m.translate(layer.x,layer.y).scale(sx,sy)
        const regions=visibleTiles(part,Math.hypot(matrix.a,matrix.b),
          (left-layer.x)/sx,(top-layer.y)/sy,(right-layer.x)/sx,(bottom-layer.y)/sy,1024-this.jobs.size)
        if (!regions) { this.failed=true; this.error(); break }
        for (const region of regions) {
          const key=[i,region.step,region.x,region.y].join('/')
          const job={image:part,region,matrix}
          const tile=this.cache.get(key)
          if (!tile) this.jobs.set(key,job)
          else {
            this.cache.delete(key)
            this.cache.set(key,tile)
            ready.push([job,tile])
          }
        }
      }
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
      for (const [job,tile] of ready) this.blit(job,tile)
      for (const [key,controller] of this.pending)
        if (!this.jobs.has(key)) controller.abort()
      // Coalesce intermediate zoom levels, but keep loading during long pans.
      clearTimeout(this.fetchTimer)
      if (!this.jobs.size) this.fetchTimer=0
      else {
        const delay=Math.min(100,Math.max(0,this.lastBatch+260-performance.now()))
        this.fetchTimer=window.setTimeout(()=>{
          this.fetchTimer=0
          this.pump()
        },delay)
      }
    }
    if (direct) return
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(this.buffer,0,0)
    ctx.restore()
  }

  private blit({matrix:m,region:r,image}:Job, tile:Tile) {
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

  private pump() {
    if (this.fetchTimer) return
    const limit=this.overview?1:this.mobile?2:4
    for (const [key,job] of this.jobs) {
      if (this.pending.size>=limit) break
      if (this.pending.has(key)) continue
      this.lastBatch=performance.now()
      const controller=new AbortController()
      this.pending.set(key,controller)
      void this.load(key,job,controller)
    }
  }

  private async load(key:string, job:Job, controller:AbortController) {
    try {
      const tile=await job.image.tile!(job.region,controller.signal) as Tile
      const target=this.jobs.get(key)
      if (!target || controller.signal.aborted) { release(tile); return }
      this.jobs.delete(key)
      this.blit(target,tile)
      this.cache.set(key,tile)
      this.pixels+=tile.width*tile.height
      const budget=(this.overview?1:this.mobile?4:12)*1024*1024
      while (this.pixels>budget || this.cache.size>256) {
        const oldest=this.cache.keys().next().value!
        const old=this.cache.get(oldest)!
        this.pixels-=old.width*old.height
        this.cache.delete(oldest)
        release(old)
      }
      // Notify the history view once the last direct blit is actually visible.
      if ((!this.direct || !this.jobs.size) && !this.frame) this.frame=requestAnimationFrame(()=>{this.frame=0;this.redraw()})
    } catch {
      if (!controller.signal.aborted) { this.failed=true; this.jobs.delete(key); this.error() }
    } finally {
      if (this.pending.get(key)===controller) this.pending.delete(key)
      this.pump()
    }
  }

  trim() {
    for (const tile of this.cache.values()) release(tile)
    this.cache.clear()
    this.pixels=0
  }

  clear() {
    clearTimeout(this.fetchTimer)
    this.fetchTimer=0
    this.lastBatch=0
    cancelAnimationFrame(this.frame)
    this.frame=0
    this.image=undefined
    this.direct=undefined
    this.previous=undefined
    this.jobs.clear()
    for (const c of this.pending.values()) c.abort()
    this.pending.clear()
    this.trim()
    this.buffer.width=0
  }
}
