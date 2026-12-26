import type { Preview } from './preview-cache'
import type { Raster } from '../core/raster'
import { TileLayer } from './tile-layer'
import { TilePlan } from './tile-plan'
import { tileSurface } from './tile-surface'
import { RemoteTiles } from './remote-tiles'

// The caller sets the transform from image pixels to physical canvas pixels.
export class TilePainter extends TileLayer {
  private backdrop?:Preview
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
  private plan=new TilePlan()
  constructor(redraw: () => void, error: (reason?:unknown) => void, overview=false) {
    super(redraw,error,overview)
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
  get ready() { return this.complete }
  beginFrame() { this.gaps=new Path2D();this.painted=false;this.complete=true; this.visible.clear(); this.ahead.clear() }

  paint(ctx: CanvasRenderingContext2D, image: Raster, joined=false) {
    if (!image.tile) {
      this.painted=true
      ctx.drawImage(image as HTMLImageElement, 0, 0)
      return
    }
    const matrix = ctx.getTransform()
    const {regions,id}=this.plan.regions(image,matrix,ctx.canvas,this.screensAhead,this.ahead)
    if (!regions.length) return
    const surface=tileSurface(ctx,matrix,image,regions,joined,this.buffer)
    const preview=this.backdrop?.digest===image.digest?this.backdrop:undefined
    const missing=this.drawRegions(image,id,regions,matrix,!!preview,surface)
    if (surface.finish()) this.painted=true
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
    this.remote.clear()
    this.clearCache()
    this.buffer.width=0
  }
  dispose() {
    this.setPreview()
    this.disposed = true
    this.clear()
  }
}
