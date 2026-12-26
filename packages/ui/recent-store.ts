import { database, maintainTiles } from './preview-cache'
import type { BackendAdapter, OpenedImage } from '../core'
import { fileHandles } from '../file-launch'
import { nativeDocuments, nativeFiles } from '../file-launch/android'

export type Entry = { digest?:string, id:string, name:string, thumb:string, url?:string, key?:string, file?:File, handle?:FileSystemFileHandle, time:number }

// Read one page without materializing the other thumbnails or file copies.
export async function page(offset:number,count:number) {
  const db=await database()
  try {
    return await new Promise<Entry[]>((resolve,reject)=>{
      const tx=db.transaction('images')
      const request=tx.objectStore('images').index('opened').openCursor(null,'prev')
      const items:Entry[]=[]
      request.onsuccess=()=>{
        const cursor=request.result
        if(!cursor)return
        if(offset){cursor.advance(offset);offset=0;return}
        items.push(cursor.value)
        if(items.length<count)cursor.continue()
      }
      tx.oncomplete=()=>resolve(items)
      tx.onabort=()=>reject(tx.error)
    })
  } finally { db.close() }
}

export async function write(update:(store:IDBObjectStore)=>void) {
  const db=await database()
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('images','readwrite')
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error)
      update(tx.objectStore('images'))
    })
  } finally { db.close() }
}

export async function removeEntry(backend:BackendAdapter,item?:Entry) {
  const keys:string[]=[]
  await write(store=>{
    if(item) {
      if(item.key)keys.push(item.key)
      store.delete(item.id)
    } else {
      const request=store.index('native').openKeyCursor()
      request.onsuccess=()=>{
        const cursor=request.result
        if(cursor){keys.push(String(cursor.key));cursor.continue()}
        else store.clear()
      }
    }
  })
  for(const key of keys)await backend.forget?.(key).catch(console.warn)
  await maintainTiles().catch(console.warn)
}

export async function save(backend:BackendAdapter,result:OpenedImage,time:number){
  const {url,file,image,name}=result
  const key=image.source ? await backend.remember?.(image.source) : file && nativeDocuments.get(file)
  if(!url&&!file&&!key)return
  let id=url?'iiif:'+url:key?'native:'+key:'file:'+JSON.stringify([name,file?.size,file?.lastModified])
  const handle=file && fileHandles.get(file)
  let copy:File|undefined
  // Browser file inputs carry no durable permission. Keep only small files.
  if(file && !handle && !key && !nativeFiles.has(file) && file.size<=4*1024*1024 && !backend.saveOnApply) {
    const bytes=await file.arrayBuffer()
    if(crypto.subtle)id='blob:'+name+':'+new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).join('.')
    copy=new File([bytes],name,{type:file.type,lastModified:file.lastModified})
  }
  if(image.digestReady)await image.digestReady
  const item:Entry={digest:image.digest,id,url,key,name,time,thumb:'',file:copy,handle}
  await write(store=>{
    const request=store.get(id)
    request.onsuccess=()=>{
      const old:Entry|undefined=request.result
      if(old && old.time>time)return
      item.thumb=old?.thumb??''
      store.put(item)
    }
  })
  if(key && file)backend.retain?.(key)
  return item
}
