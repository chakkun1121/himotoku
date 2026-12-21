import type { Preview } from './preview-cache'
import { sizeCanvas } from './canvas'
import { RemoteTiles } from './remote-tiles'
import { displayTiles, visibleTiles, type Raster, type Region } from '../core/raster'

// The caller sets the transform from image pixels to physical canvas pixels.
function release(image:CanvasImageSource) {
  if (image instanceof HTMLCanvasElement) image.width=0
  else if (typeof ImageBitmap!=='undefined' && image instanceof ImageBitmap) image.close()
}
export class TilePainter {
  private backdrop?:Preview
  private gaps=new Path2D()
  painted=false
  hasPreview(image:Raster){return !!this.backdrop && this.backdrop.digest===image.digest}
  fillGaps(ctx:CanvasRenderingContext2D,remote:boolean,paint:()=>void){
    ctx.save()
    const transform=ctx.getTransform()
    ctx.resetTransform()
    ctx.clip(remote?this.remote.gaps():this.gaps)
    ctx.setTransform(transform)
    ctx.globalCompositeOperation='destination-over'
    paint()
    ctx.restore()
  }
  setPreview(preview?:Preview){
    if(this.backdrop!==preview)this.backdrop?.close()
    this.backdrop=preview
  }
  private buffer = document.createElement('canvas')
  private cache = new Map<string, {id: number, region: Region, pixels: CanvasImageSource}>()
  private visible = new Set<string>()
  private pending = new Set<string>()
  private failed = new Set<string>()
  private ids = new WeakMap<Raster, number>()
  private serial = 0
  private frame = 0
  private budget = 0
  private ahead = new Map<string,{image:Raster,id:number,region:Region,distance:number}>()
  private warming = 0
  private motion = new WeakMap<Raster,{left:number,scale:number,direction:number}>()
  private complete = false
  private disposed = false
  private epoch=0
  private mobile=/Android|iPhone|iPad/.test(navigator.userAgent)
  constructor(private redraw: () => void, private error: (reason?:unknown) => void, private overview=false) {
    this.remote=new RemoteTiles(redraw,error,overview)
  }
  readonly remote: RemoteTiles

  // Protect the whole visible scene, including all pages of a joined scroll.
  // A per-layer limit makes pages continually evict and reload one another.
  setBudget(tiles:number) {
    const next = tiles < 16 ? 0 : Math.min(this.mobile?48:384,Math.floor(tiles/16)*16)
    if (this.budget===next) return false
    this.budget=next
    if (!next) this.trim()
    return true
  }
  get ready() {
    return this.complete
  }
  get prefetch() { return this.budget>0 && !this.overview }
  beginFrame() { this.gaps=new Path2D();this.painted=false;this.complete=true; this.visible.clear(); this.ahead.clear() }

  get screensAhead() {
    if (!this.prefetch) return 0
    return this.mobile ? 1 : Math.min(4,Math.max(1,1+Math.floor(this.budget/64)))
  }

  // Reserve the visible queue first. Do not repaint for off-screen completions.
  private warm() {
    if (!this.complete || this.pending.size>this.warming || !this.prefetch) return
    const concurrency=this.budget>=128 ? 2 : 1
    for (const [key,{image,id,region}] of this.ahead) {
      if (this.warming>=concurrency) break
      if (this.cache.has(key)||this.pending.has(key)) continue
      ++this.warming
      const epoch=this.epoch
      this.pending.add(key)
      void image.tile!(region).then(pixels=>{
        if (epoch!==this.epoch || !(this.visible.has(key)||this.ahead.has(key))) release(pixels)
        else this.cache.set(key,{id,region,pixels})
      }).catch(()=>{ this.ahead.delete(key) }).finally(()=>{
        if(epoch!==this.epoch)return
        --this.warming
        this.pending.delete(key)
        if (this.visible.has(key)) this.redraw()
        else this.warm()
      })
    }
  }

  endFrame(trim=false) {
    // Native tiles also have an IPC buffer and possibly a GPU backing store.
    // Keep the visible set even when it exceeds the speculative cache budget.
    const limit = trim ? 0 : Math.max(this.overview?6:this.budget,this.visible.size)
    if (this.ahead.size) {
      const candidates=[...this.ahead].filter(([key])=>!this.visible.has(key))
      candidates.sort((a,b)=>a[1].distance-b[1].distance)
      this.ahead=new Map(candidates.slice(0,Math.max(0,limit-this.visible.size)))
    }
    // Reserve slots before asynchronous results arrive, even without another draw.
    let remaining=limit
    for(const key of this.visible)if(!this.cache.has(key))remaining--
    for(const key of this.ahead.keys())if(!this.cache.has(key))remaining--
    for (const [key,tile] of this.cache) {
      if (this.cache.size<=remaining) break
      if (this.visible.has(key)||this.ahead.has(key)) continue
      release(tile.pixels)
      this.cache.delete(key)
    }
    this.warm()
    for (const key of this.failed) if (!this.visible.has(key)) this.failed.delete(key)
  }

  paint(ctx: CanvasRenderingContext2D, image: Raster, joined=false) {
    if (!image.tile) {
      this.painted=true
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
    if (this.prefetch && !image.remote) {
      const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys)
      const previous=this.motion.get(image)
      const direction=previous?.scale===scale ? Math.sign(left-previous.left)||previous.direction : 0
      this.motion.set(image,{left,scale,direction})
      const margin=(right-left)*this.screensAhead
      // Keep the viewport's sampling step, including the native 4K safety cap.
      const step=regions[0]?.step ?? displayTiles(image,scale,0,0,right-left,bottom-top)[0]?.step
      if(step){
        const nearby=visibleTiles(image,1/step,left-margin,top,right+margin,bottom,1024)
        for(const r of nearby??[]) {
          const side=r.x>=right ? 1 : r.x+r.w*step<=left ? -1 : 0
          if(!side)continue
          const dx=side>0 ? r.x-right : left-r.x-r.w*step
          const distance=(dx+r.w*step/2)*scale*(direction===side ? 0.5 : 1)
          this.ahead.set([id,r.step,r.x,r.y].join('/'),{image,id,region:r,distance})
        }
      }
    }
    if (!regions.length) return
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
    const buffer = direct ? ctx : this.buffer.getContext('2d')!
    if (direct) {
      if (this.buffer.width) this.buffer.width=0
      ctx.save()
      ctx.resetTransform()
    } else {
      sizeCanvas(this.buffer,w,h)
      buffer.clearRect(0,0,w,h)
    }
    const put=(pixels:CanvasImageSource, sx:number,sy:number,sw:number,sh:number,
               left:number,top:number,right:number,bottom:number)=>{
      this.painted=true
      if (!direct) {
        buffer.drawImage(pixels,sx,sy,sw,sh,(left-x)/step,(top-y)/step,(right-left)/step,(bottom-top)/step)
        return
      }
      const x0=Math.round(matrix.a*left+matrix.e), y0=Math.round(matrix.d*top+matrix.f)
      const x1=Math.round(matrix.a*Math.min(image.naturalWidth,right)+matrix.e)
      const y1=Math.round(matrix.d*Math.min(image.naturalHeight,bottom)+matrix.f)
      if (x1>x0 && y1>y0) ctx.drawImage(pixels,sx,sy,sw,sh,x0,y0,x1-x0,y1-y0)
    }
    const preview=this.backdrop?.digest===image.digest?this.backdrop:undefined
    const missing:Region[]=[]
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
      this.complete=false
      if(preview)missing.push(r)
      else if(!this.overview){
        const hole=new Path2D()
        hole.rect(r.x,r.y,Math.min(r.w*step,image.naturalWidth-r.x),Math.min(r.h*step,image.naturalHeight-r.y))
        this.gaps.addPath(hole,matrix)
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
      if (this.pending.size < (this.overview?1:this.mobile||large?2:5) && !this.pending.has(key) && !this.failed.has(key)) {
        const epoch=this.epoch
        this.pending.add(key)
        image.tile(r).then(result => {
          if (this.disposed || epoch!==this.epoch || !(this.visible.has(key)||this.ahead.has(key))) {release(result);return}
          this.cache.set(key, {id,region:r,pixels:result})
        }).catch(reason => {
          if (epoch!==this.epoch)return
          this.failed.add(key)
          if (!this.disposed) this.error(reason)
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
    if(preview && missing.length){
      // Only fill unresolved tiles. A finished tile may itself be transparent.
      ctx.save()
      ctx.beginPath()
      for(const r of missing)ctx.rect(r.x,r.y,r.w*r.step,r.h*r.step)
      ctx.clip()
      this.painted=true
      preview.paint(ctx,this.redraw,this.prefetch)
      ctx.restore()
    }
  }
  trim() {
    this.backdrop?.trim()
    this.budget=0
    this.ahead.clear()
    this.remote.trim()
    this.endFrame(true)
    this.buffer.width=0
  }
  clear() {
    this.backdrop?.trim()
    this.complete=false
    this.remote.clear()
    cancelAnimationFrame(this.frame)
    this.frame=0
    this.ahead.clear()
    this.warming=0
    ++this.epoch
    for (const tile of this.cache.values()) release(tile.pixels)
    this.visible.clear()
    this.cache.clear()
    this.pending.clear()
    this.failed.clear()
    this.buffer.width=0
  }
  dispose() {
    this.setPreview()
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.clear()
  }
}
