import type { PngHeader } from '../../packages/core/scanlines'
import type { Raster } from '../../packages/core/raster'

export async function openLargePng(
  file:File, info:PngHeader,
  progress?:(percent:number)=>void
):Promise<Raster> {
  const cache='himotoku-tiles-'+crypto.randomUUID()
  const remove=()=>{void navigator.storage?.getDirectory?.().then(dir=>dir.removeEntry(cache)).catch(()=>{})}
  const budget=(/Android|iPhone|iPad/.test(navigator.userAgent)?24:96)*1024*1024
  const worker=new Worker(new URL('./png-worker.ts',import.meta.url),{type:'module'})
  try {
    return await new Promise<Raster>((resolve,reject)=>{
      worker.onerror=reject
      worker.onmessage=({data})=>{
        if(data.error) return reject(new Error(data.error))
        if(data.percent!==undefined) return progress?.(data.percent)
        const {tw,th,storage,tiles}=data
        const dispose=()=>{
          tiles.clear()
          if(storage)remove()
          window.removeEventListener('pagehide',hide)
        }
        const hide=(event:PageTransitionEvent)=>{ if(!event.persisted)dispose() }
        if(storage)window.addEventListener('pagehide',hide)
        resolve({
          naturalWidth:info.width,naturalHeight:info.height,tileWidth:tw,tileHeight:th,dispose,
          factors:Array.from({length:1+Math.log2(data.step)},(_,i)=>2**i),
          tile({x,y,step}){
            const value=tiles.get([step,x/step/tw,y/step/th].join('/'))
            return createImageBitmap(storage?storage.slice(value[0],value[0]+value[1],'image/png'):value)
          }
        })
      }
      worker.postMessage({...info,file,budget,cache})
    })
  } catch(error) {remove();throw error} finally { worker.terminate() }
}
