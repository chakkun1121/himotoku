import type { BackendAdapter, OpenedImage } from '../core'
import { fileHandles } from '../file-launch'
import { openIIIF } from './iiif'
import type { Entry } from './recent-store'

export type Open = (load:(signal:AbortSignal)=>Promise<OpenedImage|undefined>)=>Promise<void>

export function recentCard(backend:BackendAdapter,open:Open,close:()=>void) {
  return (item:Entry)=>{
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
}
