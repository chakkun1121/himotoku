import { visibleTiles, type Raster, type Region } from '../core/raster'
import { prune, remove, transact, type Tile, type Sheet, type Legacy } from './preview-store'
import { prepare, type Preview } from './preview-render'

export { database, cacheEpoch, clearTiles } from './preview-store'
export type { Preview } from './preview-render'

function level(image:Raster,pixels:number,side:number){
  const {naturalWidth:w,naturalHeight:h}=image
  let step=1
  while(w*h/step**2>pixels || Math.max(w,h)/step>side)step*=2
  for(;step<=2*Math.max(w,h);step*=2){
    const regions=visibleTiles(image,1/step,0,0,w,h,96)
    if(regions?.length)return regions
  }
}

async function capture(image:Raster,r:Region,canvas:HTMLCanvasElement){
  canvas.width=r.w
  canvas.height=r.h
  const ctx=canvas.getContext('2d')!
  if(image.tile){
    const tile=await image.tile(r)
    ctx.drawImage(tile,0,0,r.w,r.h)
    if(typeof ImageBitmap!=='undefined' && tile instanceof ImageBitmap)tile.close()
  }else if(image instanceof HTMLImageElement){
    ctx.drawImage(image,r.x,r.y,Math.min(image.naturalWidth-r.x,r.w*r.step),
      Math.min(image.naturalHeight-r.y,r.h*r.step),0,0,r.w,r.h)
  }else return
  return new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.86))
}

export async function maintainTiles(image?:Raster,active=()=>true,onLow?:(preview:Preview)=>void){
  const digest=image?.digest
  if(!await prune(digest) || !image || !digest || !active())return
  const {naturalWidth:width,naturalHeight:height}=image
  const base=level(image,131072,1024)
  if(!base)return
  const canvas=document.createElement('canvas')
  const low:Tile[]=[]
  let size=0
  for(const r of base){
    if(!active())return
    const blob=await capture(image,r,canvas)
    if(!blob)return
    size+=blob.size
    low.push({r,blob})
  }
  const sheet:Sheet={space:'srgb',digest,width,height,low,regions:[]}
  // Keep a tiny in-memory fallback even if there is no room to persist it.
  if(image.tile && onLow && active()){
    const preview=await prepare({...sheet,regions:[]})
    if(active())onLow(preview)
    else preview.close()
  }
  const space=await navigator.storage?.estimate?.()
  const cap=8*1024*1024
  if(space?.quota && space.quota-(space.usage??0)<cap*3)return
  const medium=level(image,4000000,16384)
  const parts:Blob[]=[]
  if(medium && medium[0].step<base[0].step){
    for(const r of medium){
      if(!active())return
      const blob=await capture(image,r,canvas)
      if(!blob || (size+=blob.size)>cap){parts.length=0;break}
      parts.push(blob)
    }
    if(parts.length)sheet.regions=medium
  }
  if(active())await prune(digest,sheet,active,parts)
}

export async function readTiles(digest:string){
  const sheet=await transact<Sheet|Legacy|undefined>((_,store,done)=>{
    const req=store.get(digest)
    req.onsuccess=()=>done(req.result)
  },'readonly')
  if(!sheet)return
  try{
    // Pre-ICC previews were rendered in source RGB. Rebuild them on demand.
    if(!('space' in sheet)||sheet.space!=='srgb')return
    return await prepare(sheet)
  }catch{
    await transact<void>(tx=>remove(tx,digest))
  }
}
