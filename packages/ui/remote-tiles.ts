import { viewport } from './canvas'
import type { Job, Tile } from './remote-surface'
import { RemoteQueue } from './remote-queue'
import { visibleTiles, type Raster } from '../core/raster'
import { original } from '../core/edit'

// Composite once per viewport. Eviction from the pan cache must not erase
// pixels from the current frame or cause another download on every redraw.
export class RemoteTiles extends RemoteQueue {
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
      const {left,right,top,bottom}=viewport(m,width,height)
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
      this.resetSurface(ctx,m,direct)
      for (const [job,tile] of ready) this.blit(job,tile)
      this.schedule()
    }
    if (direct) return
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(this.buffer,0,0)
    ctx.restore()
  }
}
