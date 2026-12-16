import { RemoteTiles } from './remote-tiles'
import { visibleTiles, type Raster } from '../core/raster'

// The caller sets the transform from image pixels to physical canvas pixels.
function release(image:CanvasImageSource) {
  if (image instanceof HTMLCanvasElement) image.width=0
  else if (typeof ImageBitmap!=='undefined' && image instanceof ImageBitmap) image.close()
}
export class TilePainter {
  private buffer = document.createElement('canvas')
  private cache = new Map<string, CanvasImageSource>()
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

  paint(ctx: CanvasRenderingContext2D, image: Raster) {
    if (!image.tile) {
      ctx.drawImage(image as HTMLImageElement, 0, 0)
      return
    }
    if (!this.ids.has(image)) this.ids.set(image, ++this.serial)
    const matrix = ctx.getTransform()
    const inverse = matrix.inverse()
    const { width, height } = ctx.canvas
    const corners = [[0,0],[width,0],[0,height],[width,height]].map(([x,y]) => inverse.transformPoint({x,y}))
    const xs = corners.map(p => p.x), ys = corners.map(p => p.y)
    const scale = Math.hypot(matrix.a, matrix.b)
    const regions = visibleTiles(image, scale, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    if (!regions.length) return
    // Assemble at the sampling resolution first. Fractional transforms apply only
    // to the complete viewport, never separately to neighboring tile edges.
    const { x, y, step } = regions[0]
    const end = regions[regions.length-1]
    const w = (end.x-x)/step + end.w, h = (end.y-y)/step + end.h
    if (this.buffer.width !== w) this.buffer.width = w
    if (this.buffer.height !== h) this.buffer.height = h
    const buffer = this.buffer.getContext('2d')!
    buffer.clearRect(0,0,w,h)
    for (const r of regions) {
      const key = [this.ids.get(image), r.step, r.x, r.y].join('/')
      const tile = this.cache.get(key)
      if (tile) {
        this.cache.delete(key)
        this.cache.set(key, tile)
        buffer.drawImage(tile, (r.x-x)/step, (r.y-y)/step)
      } else if (this.pending.size < (this.overview?1:this.mobile?2:5) && !this.pending.has(key) && !this.failed.has(key)) {
        const epoch=this.epoch
        this.pending.add(key)
        image.tile(r).then(result => {
          if (this.disposed || epoch!==this.epoch) {release(result);return}
          this.cache.set(key, result)
          const limit=Math.max(this.overview?6:this.mobile?16:48,regions.length+4)
          while(this.cache.size>limit) {
            const oldest=this.cache.keys().next().value!
            release(this.cache.get(oldest)!)
            this.cache.delete(oldest)
          }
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
    ctx.drawImage(this.buffer, x, y, w*step, h*step)
  }
  clear() {
    this.remote.clear()
    cancelAnimationFrame(this.frame)
    this.frame=0
    ++this.epoch
    for (const image of this.cache.values()) release(image)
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
