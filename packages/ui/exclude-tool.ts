import {createElement,Trash2} from 'lucide'
import type { Edit, Point } from '../core/edit'
import type { Raster } from '../core/raster'
import { button } from './controls'

export const excludeTools=`
  ${button('exclude','画像選択・外す')}
  <section class="excludeTools" hidden>
    <div class="joinFiles" aria-label="連結する画像"></div>
    ${button('prevFiles','前へ')}${button('nextFiles','次へ')}
    <small class="excludeStatus" role="status"></small>
    <button class="trash" aria-label="選択した画像を連結から外す" title="元ファイルは残ります" disabled></button>
    ${button('backCombine','戻る')}
  </section>`

export function excludeTool(root:HTMLElement,changed:()=>void){
  const list=root.querySelector<HTMLElement>('.joinFiles')!
  const trash=root.querySelector<HTMLButtonElement>('.trash')!
  const prev=root.querySelector<HTMLButtonElement>('.prevFiles')!
  const next=root.querySelector<HTMLButtonElement>('.nextFiles')!
  trash.append(createElement(Trash2,{width:20,height:20,'aria-hidden':'true'}))
  let offset=0, names:string[]=[],order:number[]=[]
  const size=8
  function render(){
    prev.hidden=offset===0
    next.hidden=offset+size>=count
    list.replaceChildren()
    for(let i=offset;i<Math.min(count,offset+size);i++){
      const file=document.createElement('button')
      file.type='button'
      file.textContent=(i+1)+'　'+names[order[i]]
      file.title=names[order[i]]
      file.setAttribute('aria-pressed',String(pages.has(i)))
      file.onclick=()=>toggle(i)
      list.append(file)
    }
  }
  prev.onclick=()=>{offset-=size;render()}
  next.onclick=()=>{offset+=size;render()}
  const status=root.querySelector<HTMLElement>('.excludeStatus')!
  const pages=new Set<number>()
  let count=0, start:Point|undefined
  function toggle(i:number){
    if(!Number.isInteger(i)||i<0||i>=count){
      status.textContent='１から'+count+'までの番号を入力'
      return
    }
    if(!pages.delete(i)){
      if(pages.size===count-1){status.textContent='一枚以上残してください';return}
      pages.add(i)
    }
    trash.disabled=!pages.size
    if(i<offset||i>=offset+size){offset=i-i%size;render()}
    else list.children[i-offset].setAttribute('aria-pressed',String(pages.has(i)))
    status.textContent=pages.size+'枚を外す・残り'+(count-pages.size)+'枚'
    changed()
  }
  return {
    pages,
    start(files:string[],indices:number[]){
      names=files
      order=indices
      count=order.length
      offset=0
      trash.disabled=true
      pages.clear()
      start=undefined
      status.textContent='全'+count+'枚'
      render()
    },
    stop(){start=undefined},
    pointer(e:PointerEvent,p:Point,image:Raster,edit:Edit){
      if(e.type==='pointerdown')start={x:e.offsetX,y:e.offsetY}
      if(!start)return false
      if(e.type==='pointercancel'||Math.hypot(e.offsetX-start.x,e.offsetY-start.y)>8)start=undefined
      if(!start||e.type!=='pointerup')return false
      start=undefined
      const cx=image.naturalWidth/2,cy=image.naturalHeight/2
      const dx=p.x+edit.x-cx,dy=p.y+edit.y-cy,a=edit.angle*Math.PI/180
      const x=cx+dx*Math.cos(a)+dy*Math.sin(a),y=cy+dy*Math.cos(a)-dx*Math.sin(a)
      // Later layers cover earlier layers inside an overlap.
      const layers=image.layers!
      for(let i=layers.length-1;i>=0;i--){
        const l=layers[i]
        if(x>=l.x&&x<l.x+l.w&&y>=l.y&&y<l.y+l.h){toggle(i);break}
      }
      return false
    }
  }
}
