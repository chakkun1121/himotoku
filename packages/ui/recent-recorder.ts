import {maintainTiles, cacheEpoch,type Preview} from './preview-cache'
import type { BackendAdapter, OpenedImage, Viewport } from '../core'
import { snapshot } from './recent-thumbnail'
import { write, save, type Entry } from './recent-store'

export function recentRecorder(root:HTMLElement,backend:BackendAdapter,signal:AbortSignal,
  readyView:()=>Viewport|undefined,reload:()=>Promise<void>,error:()=>void,onLow?:(preview:Preview)=>void) {
  let pending:((thumb:Promise<string>)=>void)|undefined
  let generation=0
  function discardPending(){ generation++; pending=undefined }
  function painted(){
    if(!pending || signal.aborted || document.hidden)return
    const view=readyView()
    if(!view)return
    pending(snapshot(root.querySelector('canvas')!,view))
    pending=undefined
  }
  function remember(result:OpenedImage) {
    const epoch=cacheEpoch(), active=generation
    const saved=save(backend,result,Date.now())
    void saved.then(item=>item && maintainTiles(result.image,()=>active===generation && epoch===cacheEpoch() && !signal.aborted,onLow)).catch(console.warn)
    void saved.then(()=>reload()).catch(error)
    pending=thumb=>{
      void Promise.all([saved,thumb]).then(async([item,data])=>{
        if(!item || !data)return
        await write(store=>{
          const request=store.get(item.id)
          request.onsuccess=()=>{
            const current:Entry|undefined=request.result
            if(current?.time===item.time)store.put({...current,thumb:data})
          }
        })
        await reload()
      }).catch(error)
    }
    const {image}=result
    if(image instanceof HTMLImageElement) {
      pending(snapshot(image))
      pending=undefined
    } else if(image.source && image.tile && !image.onDemand && !image.layers && !image.remote && !/\.tiff?$/i.test(result.name)) {
      // A single low-resolution sample belongs to this history entry even if
      // a gallery key press replaces the visible canvas before its next frame.
      const step=2**Math.max(0,Math.ceil(Math.log2(Math.max(image.naturalWidth,image.naturalHeight)/384)))
      const w=Math.ceil(image.naturalWidth/step),h=Math.ceil(image.naturalHeight/step)
      const saveThumb=pending, request=generation
      pending=undefined
      const fallback=()=>{
        if(request===generation){pending=saveThumb;painted()}
      }
      void image.tile({x:0,y:0,w,h,step}).then(tile=>{
        if(!(tile instanceof HTMLCanvasElement))return fallback()
        saveThumb(snapshot(tile))
      }).catch(fallback)
    } else painted()
  }
  return {remember,painted,discardPending}
}
