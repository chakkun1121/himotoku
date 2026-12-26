import type { Raster, Region } from '../core/raster'
import { release } from './canvas'
import type { Candidate } from './tile-plan'

export class TileCache {
  protected cache = new Map<string, {id: number, region: Region, pixels: CanvasImageSource}>()
  protected visible = new Set<string>()
  protected pending = new Set<string>()
  protected failed = new Set<string>()
  private frame = 0
  protected budget = 0
  protected ahead = new Map<string,Candidate>()
  private warming = 0
  protected complete = false
  protected disposed = false
  private epoch=0
  protected mobile=/Android|iPhone|iPad/.test(navigator.userAgent)
  constructor(protected redraw: () => void, protected error: (reason?:unknown) => void, protected overview=false) {}

  get prefetch() { return this.budget>0 && !this.overview }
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
      this.request(key,image,id,region,true)
    }
  }

  protected request(key:string,image:Raster,id:number,region:Region,speculative=false) {
    const epoch=this.epoch
    this.pending.add(key)
    void image.tile!(region).then(pixels=>{
      if (this.disposed || epoch!==this.epoch || !(this.visible.has(key)||this.ahead.has(key))) release(pixels)
      else this.cache.set(key,{id,region,pixels})
    }).catch(reason=>{
      if(epoch!==this.epoch)return
      if(speculative){this.ahead.delete(key);return}
      this.failed.add(key)
      if(!this.disposed)this.error(reason)
    }).finally(()=>{
      if(epoch!==this.epoch)return
      this.pending.delete(key)
      if(speculative){
        --this.warming
        if(this.visible.has(key))this.redraw()
        else this.warm()
      }else if(!this.disposed && !this.frame){
        this.frame=requestAnimationFrame(()=>{this.frame=0;this.redraw()})
      }
    })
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

  protected clearCache() {
    this.complete=false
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
  }
}
