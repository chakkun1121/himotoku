import type { Viewport } from '../core'
import { visibleTiles, type Raster, type Region } from '../core/raster'

// The database is local to this installation. History stores opaque native keys, never filesystem paths.
export function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(location.pathname.startsWith('/app-beta/')?'himotoku-recent-beta':'himotoku-recent',4)
    request.onupgradeneeded=e=>{
      const store=e.oldVersion===0 ? request.result.createObjectStore('images',{keyPath:'id'})
        : request.transaction!.objectStore('images')
      if(e.oldVersion<2){
        store.createIndex('opened',['time','id'])
        store.createIndex('native','key')
      }
      if(e.oldVersion<3)request.result.createObjectStore('tiles',{keyPath:'digest'})
      request.result.createObjectStore('parts')
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result)}
  })
}

type Tile={r:Region,blob:Blob}
type Sheet={space:'srgb',digest:string,width:number,height:number,low:Tile[],regions:Region[]}
type Legacy={digest:string,width:number,height:number,tiles:Tile[]}
let epoch=0
export const cacheEpoch=()=>epoch

async function transact<T>(change:(tx:IDBTransaction,store:IDBObjectStore,done:(value:T)=>void)=>void,mode:IDBTransactionMode='readwrite'){
  const db=await database()
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(['images','tiles','parts'],mode)
      let result:T
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(tx.error)
      change(tx,tx.objectStore('tiles'),value=>result=value)
    })
  } finally {db.close()}
}

export function clearTiles(){
  epoch++
  return transact<void>((tx,store)=>{
    store.clear()
    tx.objectStore('parts').clear()
  })
}

// Recheck the history inside the write transaction. A deletion or fourth
// open during encoding must not bring an evicted preview back.
function remove(tx:IDBTransaction,key:IDBValidKey){
  tx.objectStore('tiles').delete(key)
  tx.objectStore('parts').delete(IDBKeyRange.bound([key,0],[key,Infinity]))
}

function prune(digest?:string,sheet?:Sheet,active=()=>true,parts:Blob[]=[]){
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
        for(const key of keys.result)if(!recent.has(String(key)))remove(tx,key)
        if(!digest || !recent.has(digest))return done(false)
        const existing=store.get(digest)
        existing.onsuccess=()=>{
          if(existing.result?.space==='srgb')return done(false)
          if(existing.result)remove(tx,digest)
          if(sheet && active()){
            parts.forEach((blob,i)=>tx.objectStore('parts').put(blob,[digest,i]))
            store.put(sheet)
          }
          done(true)
        }
      }
    }
  })
}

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

export type Preview=Awaited<ReturnType<typeof prepare>>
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

async function prepare({digest,width,height,low,regions}:Sheet){
  const base:ImageBitmap[]=[]
  const decoded=new Map<number,ImageBitmap>()
  const pending=new Set<number>(),failed=new Set<number>()
  let closed=false,frame=0
  let wanted=new Set<number>()
  function trim(){
    wanted.clear()
    decoded.forEach(b=>b.close())
    decoded.clear()
  }
  function close(){
    closed=true
    cancelAnimationFrame(frame)
    trim()
    base.forEach(b=>b.close())
  }
  try{
    for(const tile of low)base.push(await createImageBitmap(tile.blob))
  }catch(e){close();throw e}

  function request(i:number,redraw:()=>void){
    if(pending.size>=2 || pending.has(i) || failed.has(i) || closed)return
    pending.add(i)
    void transact<Blob>((tx,_,done)=>{
      const req=tx.objectStore('parts').get([digest,i])
      req.onsuccess=()=>done(req.result)
    },'readonly').then(async blob=>{
      if(closed || !wanted.has(i))return
      if(!blob)throw Error()
      const bitmap=await createImageBitmap(blob)
      if(closed || !wanted.has(i))bitmap.close()
      else decoded.set(i,bitmap)
    }).catch(()=>failed.add(i)).finally(()=>{
      pending.delete(i)
      if(!closed && !frame)frame=requestAnimationFrame(()=>{frame=0;redraw()})
    })
  }

  // Coordinates here are in source pixels, including when an edit rotates
  // or crops the canvas. The base remains resident while detail tiles change.
  function paint(ctx:CanvasRenderingContext2D,redraw:()=>void,preload=false){
    const matrix=ctx.getTransform(),inv=matrix.inverse()
    const corners=[[0,0],[ctx.canvas.width,0],[0,ctx.canvas.height],[ctx.canvas.width,ctx.canvas.height]]
      .map(([x,y])=>inv.transformPoint({x,y}))
    const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
    const scale=Math.hypot(matrix.a,matrix.b)
    const visible=(r:Region,margin=0)=>r.x<right+margin && r.y<bottom &&
      r.x+r.w*r.step>left-margin && r.y+r.h*r.step>top
    const blit=(r:Region,b:ImageBitmap)=>{
      const endX=Math.min(width,r.x+r.w*r.step),endY=Math.min(height,r.y+r.h*r.step)
      if(matrix.b || matrix.c){
        ctx.drawImage(b,r.x,r.y,endX-r.x,endY-r.y)
      }else{
        const x=(n:number)=>Math.round(matrix.a*n+matrix.e)
        const y=(n:number)=>Math.round(matrix.d*n+matrix.f)
        ctx.save()
        ctx.resetTransform()
        ctx.drawImage(b,x(r.x),y(r.y),x(endX)-x(r.x),y(endY)-y(r.y))
        ctx.restore()
      }
    }
    const target=new Set<number>()
    if(regions.length && scale*low[0].r.step>1){
      const near:number[]=[]
      regions.forEach((r,i)=>{
        if(visible(r))target.add(i)
        else if(preload && visible(r,r.w*r.step))near.push(i)
      })
      for(const i of near.slice(0,4))target.add(i)
    }
    wanted=target
    decoded.forEach((b,i)=>{if(!target.has(i)){b.close();decoded.delete(i)}})
    for(const i of target)if(!decoded.has(i))request(i,redraw)
    // Draw behind higher-resolution pixels, never over them.
    ctx.save()
    ctx.globalCompositeOperation='destination-over'
    decoded.forEach((b,i)=>{if(visible(regions[i]))blit(regions[i],b)})
    low.forEach(({r},i)=>{if(visible(r))blit(r,base[i])})
    ctx.restore()
  }
  return {digest,width,height,close,trim,paint,draw(ctx:CanvasRenderingContext2D,v:Viewport,redraw:()=>void){
    ctx.clearRect(0,0,v.width,v.height)
    ctx.save()
    ctx.translate(v.x,v.y)
    ctx.scale(v.w/width,v.h/height)
    paint(ctx,redraw)
    ctx.restore()
  }}
}
