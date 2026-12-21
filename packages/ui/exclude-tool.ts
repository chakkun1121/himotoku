import type { Viewport } from '../core'
import type { Edit, Point } from '../core/edit'
import type { Raster } from '../core/raster'
import { button, textBox } from './controls'

export const excludeTools=`
  <button class="exclude" hidden><span>画像を外す</span></button>
  <section class="excludeTools" hidden>
    <small>外す画像をタップ・複数選択可</small>
    <small>元ファイルは残ります</small>
    ${textBox('pageNumber','右から','decimal',1)}
    ${button('togglePage','選択・解除')}
    <small class="excludeStatus" role="status"></small>
  </section>`

export function excludeTool(root:HTMLElement,changed:()=>void){
  const number=root.querySelector<HTMLInputElement>('.pageNumber')!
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
    number.value=String(i+1)
    status.textContent=pages.size+'枚を外す・残り'+(count-pages.size)+'枚'
    changed()
  }
  root.querySelector<HTMLButtonElement>('.togglePage')!.onclick=()=>toggle(Number(number.value)-1)
  return {
    pages,
    start(image:Raster,v:Viewport){
      count=image.layers!.length
      number.value='1'
      pages.clear()
      start=undefined
      status.textContent='全'+count+'枚'
      v.fit()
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
