import type { BackendAdapter, OpenedImage } from '../core'
import { fileHandles } from '../file-launch'
import { nativeDocuments, nativeFiles } from '../file-launch/android'
import { openIIIF } from './iiif'

type Entry = { id:string, name:string, thumb:string, url?:string, key?:string, file?:File, handle?:FileSystemFileHandle, time:number }
type Open = (load:(signal:AbortSignal)=>Promise<OpenedImage|undefined>)=>Promise<void>
const limit=12

// The database is local to this installation. History stores opaque native keys, never filesystem paths.
function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(location.pathname.startsWith('/app-beta/')?'himotoku-recent-beta':'himotoku-recent',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('images',{keyPath:'id'})
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>resolve(request.result)
  })
}

async function change(entry?:Entry,remove?:string,thumbnailOnly=false) {
  const db=await database()
  try {
    return await new Promise<{items:Entry[],discard:Entry[]}>((resolve,reject)=>{
      const tx=db.transaction('images','readwrite')
      const store=tx.objectStore('images')
      const request=store.getAll()
      let items:Entry[]=[],discard:Entry[]=[]
      request.onsuccess=()=>{
        if(thumbnailOnly && entry) {
          // Never resurrect an entry deleted while its tiles were loading.
          const saved=(request.result as Entry[]).find(r=>r.id===entry.id && r.time===entry.time)
          if(saved){saved.thumb=entry.thumb;store.put(saved)}
          items=(request.result as Entry[]).sort((a,b)=>b.time-a.time)
          return
        }
        const all=(request.result as Entry[]).filter(r=>r.id!==entry?.id).sort((a,b)=>b.time-a.time)
        if(entry) {all.unshift(entry);store.put(entry)}
        items=all.filter(r=>remove!=='*' && r.id!==remove).slice(0,limit)
        discard=all.filter(r=>!items.includes(r))
        for(const r of discard)store.delete(r.id)
      }
      tx.oncomplete=()=>resolve({items,discard})
      tx.onabort=()=>reject(tx.error)
    })
  } finally {db.close()}
}

// Snapshot a small area of the already painted canvas. Never download extra
// IIIF tiles or decode a second full-size copy just to build a thumbnail.
function snapshot(canvas:HTMLCanvasElement) {
  const small=document.createElement('canvas')
  small.width=144
  small.height=96
  const c=small.getContext('2d')!
  c.drawImage(canvas,0,0,144,96)
  const pixels=c.getImageData(0,0,144,96).data
  if(!pixels.some((v,i)=>i%4===3 && v>0))return ''
  c.globalCompositeOperation='destination-over'
  c.fillStyle='#fcfaf2'
  c.fillRect(0,0,144,96)
  return small.toDataURL('image/jpeg',.76)
}

export function recent(root:HTMLElement,backend:BackendAdapter,open:Open,close:()=>void,signal:AbortSignal) {
  const find=(s:string)=>root.querySelector<HTMLElement>(s)!
  const preview=find('.recent-preview'), list=find('.recent-list')
  const error=()=>{find('[role=alert]').textContent='履歴を利用できません'}
  const reload=async (entry?:Entry,remove?:string,thumbnailOnly=false)=>{
    const {items,discard}=await change(entry,remove,thumbnailOnly)
    for(const item of discard) if(item.key) void backend.forget?.(item.key).catch(console.warn)
    if(signal.aborted)return
    const card=(item:Entry)=>{
      const button=document.createElement('button')
      button.className='recent-item'
      const label=document.createElement('span')
      label.textContent=item.name
      button.title=item.name
      if(item.thumb){
        const thumbnail=new Image()
        thumbnail.alt=''
        thumbnail.src=item.thumb
        button.append(thumbnail)
      }
      button.append(label)
      button.onclick=()=>{
        close()
        void open(async abort=>{
          if(item.url)return openIIIF(item.url,abort)
          if(item.key && backend.reopen)return backend.reopen(item.key)
          if(item.handle) {
            try {
              const file=await item.handle.getFile()
              fileHandles.set(file,item.handle)
              return backend.open(file)
            }catch {return backend.open()}
          }
          return backend.open(item.file)
        })
      }
      return button
    }
    preview.hidden=!items.length
    preview.replaceChildren(...items.slice(0,3).map(card))
    list.replaceChildren(...items.map(item=>{
      const row=document.createElement('div')
      const del=document.createElement('button')
      del.className='forget'
      const text=document.createElement('span')
      text.textContent='削除'
      del.append(text)
      del.setAttribute('aria-label',item.name+'を履歴から削除')
      del.onclick=()=>void reload(undefined,item.id).catch(error)
      row.append(card(item),del)
      return row
    }))
    find('.empty-history').hidden=!!items.length
    find('.clear-history').hidden=!items.length
  }
  find('.clear-history').onclick=()=>{
    if(confirm('履歴をすべて削除しますか？　元の画像は残ります。'))void reload(undefined,'*').catch(error)
  }
  void reload().catch(()=>{find('.empty-history').textContent='履歴を利用できません'})
  window.addEventListener('focus',()=>void reload().catch(console.warn),{signal})
  let pending:Entry|undefined, generation=0, timer=0
  function painted(){
    if(!pending || timer)return
    timer=window.setTimeout(()=>{
      timer=0
      if(!pending || signal.aborted)return
      try {
        const thumb=snapshot(root.querySelector('canvas')!)
        if(!thumb)return
        const item=pending
        pending=undefined
        void reload({...item,thumb},undefined,true).catch(error)
      }catch {pending=undefined}
    },150)
  }
  async function remember(result:OpenedImage){
    const request=++generation
    pending=undefined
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
    const item:Entry={id,url,key,name,time:Date.now(),thumb:'',file:copy,handle}
    if(signal.aborted || request!==generation)return
    await reload(item)
    if(key && file)backend.retain?.(key)
    if(request!==generation)return
    pending=item
    painted()
  }
  return {remember:(result:OpenedImage)=>void remember(result).catch(console.warn),painted}
}
