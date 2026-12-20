import type { Viewport } from '../core'
import { visibleTiles, type Raster, type Region } from '../core/raster'

// The database is local to this installation. History stores opaque native keys, never filesystem paths.
export function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(location.pathname.startsWith('/app-beta/')?'himotoku-recent-beta':'himotoku-recent',3)
    request.onupgradeneeded=e=>{
      const store=e.oldVersion===0 ? request.result.createObjectStore('images',{keyPath:'id'})
        : request.transaction!.objectStore('images')
      if(e.oldVersion<2){
        store.createIndex('opened',['time','id'])
        store.createIndex('native','key')
      }
      request.result.createObjectStore('tiles',{keyPath:'digest'})
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result)}
  })
}

type Tile={r:Region,blob:Blob}
type Sheet={digest:string,width:number,height:number,tiles:Tile[]}
let epoch=0
export const cacheEpoch=()=>epoch

async function transact<T>(change:(tx:IDBTransaction,store:IDBObjectStore,done:(value:T)=>void)=>void,mode:IDBTransactionMode='readwrite'){
  const db=await database()
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(['images','tiles'],mode)
      let result:T
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(tx.error)
      change(tx,tx.objectStore('tiles'),value=>result=value)
    })
  } finally {db.close()}
}

export function clearTiles(){
  epoch++
  return transact<void>((_,store)=>store.clear())
}

// Recheck the history inside the write transaction. A deletion or fourth
// open during encoding must not bring an evicted preview back.
function prune(digest?:string,sheet?:Sheet,active=()=>true){
  return transact<boolean>((tx,store,done)=>{
    const recent=new Set<string>()
    const cursor=tx.objectStore('images').index('opened').openCursor(null,'prev')
    let count=0
    cursor.onsuccess=()=>{
      const row=cursor.result
      if(row){
        if(row.value.digest)recent.add(row.value.digest)
        if(++count<3){row.continue();return}
      }
      const keys=store.getAllKeys()
      keys.onsuccess=()=>{
        for(const key of keys.result)if(!recent.has(String(key)))store.delete(key)
        const missing=!!digest && recent.has(digest) && !keys.result.includes(digest)
        if(missing && sheet && active())store.put(sheet)
        done(missing)
      }
    }
  })
}

export async function maintainTiles(image?:Raster,active=()=>true){
  const digest=image?.digest
  if(!await prune(digest) || !image || !digest || !active())return
  const space=await navigator.storage?.estimate?.()
  const cap=8*1024*1024
  if(space?.quota && space.quota-(space.usage??0)<cap*3)return
  const {naturalWidth:width,naturalHeight:height}=image
  let step=1
  while(width*height/step**2>4000000 || Math.max(width,height)/step>16384)step*=2
  let regions=visibleTiles(image,1/step,0,0,width,height,96)
  while(!regions && step<Math.max(width,height)){
    step*=2
    regions=visibleTiles(image,1/step,0,0,width,height,96)
  }
  if(!regions?.length || regions[0].step<step)return
  const canvas=document.createElement('canvas')
  const tiles:Tile[]=[]
  let size=0
  for(const r of regions){
    if(!active())return
    canvas.width=r.w
    canvas.height=r.h
    const ctx=canvas.getContext('2d')!
    if("tile" in image && image.tile){
      const tile=await image.tile(r)
      ctx.drawImage(tile,0,0,r.w,r.h)
      if(typeof ImageBitmap!=='undefined' && tile instanceof ImageBitmap)tile.close()
    } else if(image instanceof HTMLImageElement){
      ctx.drawImage(image,r.x,r.y,Math.min(width-r.x,r.w*step),Math.min(height-r.y,r.h*step),0,0,r.w,r.h)
    } else return
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.86))
    if(!blob || (size+=blob.size)>cap)return
    tiles.push({r,blob})
  }
  if(active())await prune(digest,{digest,width,height,tiles},active)
}

export type Preview=NonNullable<Awaited<ReturnType<typeof readTiles>>>
export async function readTiles(digest:string){
  const sheet=await transact<Sheet|undefined>((_,store,done)=>{
    const req=store.get(digest)
    req.onsuccess=()=>done(req.result)
  },'readonly')
  if(!sheet)return
  const {width,height,tiles}=sheet
  const images:ImageBitmap[]=[]
  const close=()=>images.forEach(i=>i.close())
  try {
    for(const t of tiles)images.push(await createImageBitmap(t.blob))
  }catch{
    close()
    await transact<void>((_,store)=>store.delete(digest))
    return
  }
  return {width,height,close,draw(ctx:CanvasRenderingContext2D,v:Viewport){
    ctx.clearRect(0,0,v.width,v.height)
    const x=(p:number)=>Math.round(v.x+v.w*Math.min(p/width,1))
    const y=(p:number)=>Math.round(v.y+v.h*Math.min(p/height,1))
    tiles.forEach(({r},i)=>{
      const l=x(r.x),t=y(r.y)
      ctx.drawImage(images[i],l,t,x(r.x+r.w*r.step)-l,y(r.y+r.h*r.step)-t)
    })
  }}
}
