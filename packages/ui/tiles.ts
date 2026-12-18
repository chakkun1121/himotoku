import { sizeCanvas } from './canvas'
import { RemoteTiles } from './remote-tiles'
import { displayTiles, type Raster, type Region } from '../core/raster'

// The caller sets the transform from image pixels to physical canvas pixels.
function release(image:CanvasImageSource) {
  if (image instanceof HTMLCanvasElement) image.width=0
  else if (typeof ImageBitmap!=='undefined' && image instanceof ImageBitmap) image.close()
}
export class TilePainter {
  private buffer = document.createElement('canvas')
  private cache = new Map<string, {id: number, region: Region, pixels: CanvasImageSource}>()
  private visible = new Set<string>()
  private pending = new Set<string>()
  private failed = new Set<string>()
  private ids = new WeakMap<Raster, number>()
  private serial = 0
  private frame = 0
  private disposed = false
  private epoch=0
  private mobile=/Android|iPhone|iPad/.test(navigator.userAgent)
  constructor(private redraw: () => void, private error: () => void, private overview=false) {
    this.remote=new RemoteTiles(redraw,error,overview)
  }
  readonly remote: RemoteTiles

  // Protect the whole visible scene, including all pages of a joined scroll.
  // A per-layer limit makes pages continually evict and reload one another.
  beginFrame() { this.visible.clear() }

  endFrame(trim=false) {
    const limit = trim ? 0 : Math.max(this.overview?6:this.mobile?16:48,this.visible.size+4)
    for (const [key,tile] of this.cache) {
      if (this.cache.size<=limit) break
      if (this.visible.has(key)) continue
      release(tile.pixels)
      this.cache.delete(key)
    }
    for (const key of this.failed) if (!this.visible.has(key)) this.failed.delete(key)
  }

  paint(ctx: CanvasRenderingContext2D, image: Raster, joined=false) {
    if (!image.tile) {
      ctx.drawImage(image as HTMLImageElement, 0, 0)
      return
    }
    if (!this.ids.has(image)) this.ids.set(image, ++this.serial)
    const id=this.ids.get(image)!
    const matrix = ctx.getTransform()
    const inverse = matrix.inverse()
    const { width, height } = ctx.canvas
    const corners = [[0,0],[width,0],[0,height],[width,height]].map(([x,y]) => inverse.transformPoint({x,y}))
    const xs = corners.map(p => p.x), ys = corners.map(p => p.y)
    const scale = Math.hypot(matrix.a, matrix.b)
    const regions = displayTiles(image, scale, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    if (!regions.length) return
    // Joined pages can have different widths on every pass. Reallocating
    // a shared canvas for each one is especially costly in WebKit. For
    // unrotated pages snap both sides of every tile to common screen pixels.
    const direct=joined && !matrix.b && !matrix.c && matrix.a>0 && matrix.d>0
    const { x, y, step } = regions[0]
    const end = regions[regions.length-1]
    const w = (end.x-x)/step + end.w, h = (end.y-y)/step + end.h
    const buffer = direct ? ctx : this.buffer.getContext('2d')!
    if (direct) {
      ctx.save()
      ctx.resetTransform()
    } else {
      sizeCanvas(this.buffer,w,h)
      buffer.clearRect(0,0,w,h)
    }
    const put=(pixels:CanvasImageSource, sx:number,sy:number,sw:number,sh:number,
               left:number,top:number,right:number,bottom:number)=>{
      if (!direct) {
        buffer.drawImage(pixels,sx,sy,sw,sh,(left-x)/step,(top-y)/step,(right-left)/step,(bottom-top)/step)
        return
      }
      const x0=Math.round(matrix.a*left+matrix.e), y0=Math.round(matrix.d*top+matrix.f)
      const x1=Math.round(matrix.a*Math.min(image.naturalWidth,right)+matrix.e)
      const y1=Math.round(matrix.d*Math.min(image.naturalHeight,bottom)+matrix.f)
      if (x1>x0 && y1>y0) ctx.drawImage(pixels,sx,sy,sw,sh,x0,y0,x1-x0,y1-y0)
    }
    let fallback: number | undefined
    for (const r of regions) {
      const key = [id, r.step, r.x, r.y].join('/')
      this.visible.add(key)
      const tile = this.cache.get(key)
      if (tile) {
        this.cache.delete(key)
        this.cache.set(key, tile)
        put(tile.pixels,0,0,r.w,r.h,r.x,r.y,r.x+r.w*step,r.y+r.h*step)
        continue
      }
      // Keep any already displayed portion of this region during a zoom
      // in either direction. Exact tiles replace previews on the next redraw.
      if (fallback===undefined) {
        fallback=0
        let distance=Infinity
        for (const old of this.cache.values()) {
          if (old.id!==id || old.region.step===step) continue
          const ratio=Math.max(step/old.region.step,old.region.step/step)
          if (ratio<=distance) { distance=ratio; fallback=old.region.step }
        }
      }
      if (fallback) for (const [oldKey,old] of this.cache) {
        if (old.id!==id || old.region.step!==fallback) continue
        const p=old.region
        const left=Math.max(r.x,p.x), top=Math.max(r.y,p.y)
        const width=Math.min(r.x+r.w*step,p.x+p.w*p.step)-left
        const height=Math.min(r.y+r.h*step,p.y+p.h*p.step)-top
        if (width<=0 || height<=0) continue
        this.visible.add(oldKey)
        put(old.pixels,(left-p.x)/p.step,(top-p.y)/p.step,width/p.step,height/p.step,
          left,top,left+width,top+height)
      }
      if (this.pending.size < (this.overview?1:this.mobile?2:5) && !this.pending.has(key) && !this.failed.has(key)) {
        const epoch=this.epoch
        this.pending.add(key)
        image.tile(r).then(result => {
          if (this.disposed || epoch!==this.epoch || !this.visible.has(key)) {release(result);return}
          this.cache.set(key, {id,region:r,pixels:result})
        }).catch(() => {
          if (epoch!==this.epoch)return
          this.failed.add(key)
          if (!this.disposed) this.error()
        }).finally(() => {
          if (epoch!==this.epoch)return
          this.pending.delete(key)
          if (!this.disposed && !this.frame) this.frame = requestAnimationFrame(() => {
            this.frame = 0
            this.redraw()
          })
        })
      }
    }
    if (direct) ctx.restore()
    else ctx.drawImage(this.buffer, x, y, w*step, h*step)
  }
  trim() {
    this.remote.trim()
    this.endFrame(true)
    this.buffer.width=0
  }
  clear() {
    this.remote.clear()
    cancelAnimationFrame(this.frame)
    this.frame=0
    ++this.epoch
    for (const tile of this.cache.values()) release(tile.pixels)
    this.visible.clear()
    this.cache.clear()
    this.pending.clear()
    this.failed.clear()
    this.buffer.width=0
  }
  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.clear()
  }
}
