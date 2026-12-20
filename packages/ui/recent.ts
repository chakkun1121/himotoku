import type { BackendAdapter, OpenedImage, Viewport } from '../core'
import { fileHandles } from '../file-launch'
import { nativeDocuments, nativeFiles } from '../file-launch/android'
import { openIIIF } from './iiif'

type Entry = { id:string, name:string, thumb:string, url?:string, key?:string, file?:File, handle?:FileSystemFileHandle, time:number }
type Open = (load:(signal:AbortSignal)=>Promise<OpenedImage|undefined>)=>Promise<void>
const pageSize=24

// The database is local to this installation. History stores opaque native keys, never filesystem paths.
function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(location.pathname.startsWith('/app-beta/')?'himotoku-recent-beta':'himotoku-recent',2)
    request.onupgradeneeded=e=>{
      const store=e.oldVersion===0 ? request.result.createObjectStore('images',{keyPath:'id'})
        : request.transaction!.objectStore('images')
      store.createIndex('opened',['time','id'])
      store.createIndex('native','key')
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>resolve(request.result)
  })
}

// Read one page without materializing the other thumbnails or file copies.
async function page(offset:number,count:number) {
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

async function write(update:(store:IDBObjectStore)=>void) {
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

async function snapshot(source:HTMLCanvasElement|HTMLImageElement,view?:Viewport) {
  const small=document.createElement('canvas')
  let x=0,y=0,w=source.width,h=source.height
  if(source instanceof HTMLImageElement) {
    w=source.naturalWidth
    h=source.naturalHeight
  } else if(view) {
    // Keep the visible artwork without the surrounding canvas margins.
    const sx=w/view.width,sy=h/view.height
    x=Math.max(0,view.x*sx)
    y=Math.max(0,view.y*sy)
    w=Math.min(w,(view.x+view.w)*sx)-x
    h=Math.min(h,(view.y+view.h)*sy)-y
  }
  if(!(w>0 && h>0))return ''
  // Match the largest displayed card on this screen, including HiDPI.
  const width=Math.max(108,Math.min(130,innerWidth*.11))-8
  const height=Math.max(158,Math.min(235,innerHeight*.35))*.42
  const scale=Math.min(1,Math.min(width/w,height/h)*devicePixelRatio)
  small.width=Math.max(1,Math.round(w*scale))
  small.height=Math.max(1,Math.round(h*scale))
  const ctx=small.getContext('2d')!
  ctx.drawImage(source,x,y,w,h,0,0,small.width,small.height)
  const data=small.toDataURL('image/webp',.82)
  if(data.startsWith('data:image/webp;'))return data
  // Some WebKit builds silently encode PNG for unsupported MIME types.
  const {default:encode}=await import('@jsquash/webp/encode.js')
  const bytes=await encode(ctx.getImageData(0,0,small.width,small.height),{quality:82})
  const reader=new FileReader()
  return new Promise<string>((resolve,reject)=>{
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(new Blob([bytes],{type:'image/webp'}))
  })
}

export function recent(root:HTMLElement,backend:BackendAdapter,open:Open,close:()=>void,signal:AbortSignal,readyView:()=>Viewport|undefined) {
  const find=(s:string)=>root.querySelector<HTMLElement>(s)!
  const preview=find('.recent-preview'), list=find('.recent-list')
  const error=()=>{find('[role=alert]').textContent='履歴を利用できません'}
  let offset=0,revision=0
  async function remove(item?:Entry) {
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
    if(!item)offset=0
    await reload()
  }
  async function reload():Promise<void> {
    const request=++revision
    const browsing=!find('.history-panel').hidden
    const items=await page(browsing?offset:0,browsing?pageSize+1:3)
    if(signal.aborted || request!==revision)return
    if(browsing && offset && !items.length) {
      offset=Math.max(0,offset-pageSize)
      return reload()
    }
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
    if(!browsing || !offset) {
      preview.hidden=!items.length
      preview.replaceChildren(...items.slice(0,3).map(card))
    }
    find('.newer-history').hidden=!offset
    find('.older-history').hidden=items.length<=pageSize
    if(!browsing) { list.replaceChildren();return }
    list.replaceChildren(...items.slice(0,pageSize).map(item=>{
      const row=document.createElement('div')
      const del=document.createElement('button')
      del.className='forget'
      const text=document.createElement('span')
      text.textContent='削除'
      del.append(text)
      del.setAttribute('aria-label',item.name+'を履歴から削除')
      del.onclick=()=>void remove(item).catch(error)
      row.append(card(item),del)
      return row
    }))
    find('.empty-history').hidden=!!items.length
    find('.clear-history').hidden=!items.length
  }
  function navigate(start:number) {
    offset=start
    find('.history-panel').scrollLeft=0
    void reload().catch(error)
  }
  find('.open-panel').addEventListener('click',e=>{
    if(e.target instanceof Element && e.target.closest('.history'))navigate(0)
  },{signal})
  find('.newer-history').onclick=()=>navigate(Math.max(0,offset-pageSize))
  find('.older-history').onclick=()=>navigate(offset+pageSize)
  find('.clear-history').onclick=()=>{
    if(confirm('履歴をすべて削除しますか？　元の画像は残ります。'))void remove().catch(error)
  }
  void reload().catch(()=>{find('.empty-history').textContent='履歴を利用できません'})
  window.addEventListener('focus',()=>void reload().catch(console.warn),{signal})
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
  async function save(result:OpenedImage,time:number){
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
    const item:Entry={id,url,key,name,time,thumb:'',file:copy,handle}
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
  function remember(result:OpenedImage) {
    const saved=save(result,Date.now())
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
    } else if(image.source && image.tile && !image.layers && !image.remote && !/\.tiff?$/i.test(result.name)) {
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
