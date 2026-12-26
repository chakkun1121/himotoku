import type { Raster, Region } from '../core/raster'
import { addGap } from './canvas'
import { TileCache } from './tile-cache'
import type { tileSurface } from './tile-surface'

export class TileLayer extends TileCache {
  protected gaps=new Path2D()

  protected drawRegions(image:Raster, id:number, regions:Region[], matrix:DOMMatrix,
                        preview:boolean, {put,step,large}:ReturnType<typeof tileSurface>) {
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
      else if(!this.overview) addGap(this.gaps,image,r,matrix)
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
      const limit=this.overview?1:this.mobile||large?2:5
      if (this.pending.size < limit && !this.pending.has(key) && !this.failed.has(key)) {
        this.request(key,image,id,r)
      }
    }
    return missing
  }
}
