import type { Region } from '../core/raster'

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

export type Tile={r:Region,blob:Blob}
export type Sheet={space:'srgb',digest:string,width:number,height:number,low:Tile[],regions:Region[]}
export type Legacy={digest:string,width:number,height:number,tiles:Tile[]}
let epoch=0
export const cacheEpoch=()=>epoch

export async function transact<T>(change:(tx:IDBTransaction,store:IDBObjectStore,done:(value:T)=>void)=>void,mode:IDBTransactionMode='readwrite'){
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
export function remove(tx:IDBTransaction,key:IDBValidKey){
  tx.objectStore('tiles').delete(key)
  tx.objectStore('parts').delete(IDBKeyRange.bound([key,0],[key,Infinity]))
}

export function prune(digest?:string,sheet?:Sheet,active=()=>true,parts:Blob[]=[]){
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
