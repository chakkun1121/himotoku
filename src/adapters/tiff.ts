import type { Raster, Region } from '../../packages/core/raster'

export async function openTiff(file:File):Promise<Raster> {
  const worker=new Worker(new URL('./tiff-worker.ts',import.meta.url),{type:'module'})
  // Serialize requests so a large viewport cannot start many decoders at once.
  let closed=false
  let fail:((reason:Error)=>void)|undefined
  function request<T>(message:File|Region) {
    return new Promise<T>((resolve,reject)=>{
      if(closed)return reject(Error('TIFF を閉じました'))
      fail=reject
      worker.onerror=()=>reject(Error('TIFF を読み込めません'))
      worker.onmessage=({data})=>{
        fail=undefined
        if(data.error)reject(Error(data.error))
        else resolve(data)
      }
      worker.postMessage(message)
    })
  }
  function dispose(){
    closed=true
    worker.terminate()
    fail?.(Error('TIFF を閉じました'))
  }
  let queue=Promise.resolve()
  try {
    const size=await request<{naturalWidth:number,naturalHeight:number}>(file)
    return {...size,dispose,tile(region,signal){
      const job=queue.then(async()=>{
        signal?.throwIfAborted()
        const pixels=await request<ImageData>(region)
        signal?.throwIfAborted()
        return createImageBitmap(pixels)
      })
      queue=job.then(()=>{},()=>{})
      return job
    }}
  } catch(error){dispose();throw error}
}
