import type { Raster } from '../core/raster'
import { RemoteSurface, type Job, type Tile } from './remote-surface'
import { release } from './canvas'

export class RemoteQueue extends RemoteSurface {
  protected image?: Raster
  private pending = new Map<string,AbortController>()
  protected cache = new Map<string,Tile>()
  private pixels = 0
  private frame = 0
  private fetchTimer = 0
  private lastBatch = 0
  private mobile = /Android|iPhone|iPad/.test(navigator.userAgent)

  constructor(private redraw:()=>void, protected error:()=>void, private overview:boolean) { super() }
  protected failed=false
  get ready() { return !!this.image && !this.failed && !this.jobs.size && !this.frame }

  protected schedule() {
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
