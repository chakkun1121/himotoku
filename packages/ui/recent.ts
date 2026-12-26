import type { Preview } from './preview-cache'
import type { BackendAdapter, Viewport } from '../core'
import { removeEntry, page, type Entry } from './recent-store'
import { recentCard, type Open } from './recent-card'
import { recentRecorder } from './recent-recorder'

const pageSize=24

export function recent(root:HTMLElement,backend:BackendAdapter,open:Open,close:()=>void,signal:AbortSignal,readyView:()=>Viewport|undefined,onLow?:(preview:Preview)=>void) {
  const find=(s:string)=>root.querySelector<HTMLElement>(s)!
  const preview=find('.recent-preview'), list=find('.recent-list')
  const error=()=>{find('[role=alert]').textContent='履歴を利用できません'}
  let offset=0,revision=0
  async function remove(item?:Entry) {
    await removeEntry(backend,item)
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
    const card=recentCard(backend,open,close)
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
  return recentRecorder(root,backend,signal,readyView,reload,error,onLow)
}
