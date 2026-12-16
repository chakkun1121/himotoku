import { Viewport } from '../core'
import { TilePainter } from './tiles'

export function navigation(root: HTMLElement, redraw: () => void, resize: () => void, stop: () => void,
  paint: (ctx:CanvasRenderingContext2D, view:Viewport, painter:TilePainter)=>void) {
  const find = (key:string) => root.querySelector<HTMLElement>('.'+key)!
  const dock = find('navigation')
  const map = find('minimap'), bar = find('scrollbar')
  const canvas = map.querySelector('canvas')!
  let current: Viewport | undefined
  let dirty = true
  const painter = new TilePainter(()=>{dirty=true;redraw()},()=>{},true)
  for (const el of [map,bar]) {
    const option = find('show-'+el.className) as HTMLInputElement
    const key='himotoku:'+el.className
    option.checked=localStorage.getItem(key)==='1'
    el.hidden=!option.checked
    option.onchange=()=>{
      localStorage.setItem(key,option.checked?'1':'0')
      el.hidden=!option.checked
      if(map.hidden) painter.clear()
      resize()
    }
    const update = (e:PointerEvent)=>{
      const v=current
      if (!v) return
      const rect=el.getBoundingClientRect()
      const t=(e.clientX-rect.left)/rect.width
      if(el===map){
        v.offset=v.range+v.width/2-t*v.w
        v.top=v.height/2-(e.clientY-rect.top)/rect.height*v.h
      } else {
        const fraction=el.firstElementChild!.getBoundingClientRect().width/rect.width
        v.offset=fraction>=1?0:v.range*(1-(t-fraction/2)/(1-fraction))
      }
      v.move(0)
      redraw()
    }
    el.onpointerdown=e=>{
      if(e.button!==0)return
      stop()
      el.setPointerCapture(e.pointerId)
      update(e)
    }
    el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))update(e)}
    el.onkeydown=e=>{
      if(!current)return
      const v=current
      switch(e.key){
        case 'ArrowLeft': v.move(v.width*.2); break
        case 'ArrowRight': v.move(-v.width*.2); break
        case 'Home': v.offset=0; break
        case 'End': v.offset=v.range; break
        default:return
      }
      stop()
      e.preventDefault()
      e.stopPropagation()
      redraw()
    }
  }
  return {
    layout(v:Viewport|undefined,width:number) {
      current=v
      dock.hidden=!v?.isScroll || (map.hidden && bar.hidden)
      dock.style.width=width+'px'
      dirty=true
      return dock.offsetHeight
    },
    draw(v:Viewport) {
      if (dock.hidden) return
      if (!map.hidden && dirty) {
        dirty=false
        const width=Math.min(1536,Math.max(1,Math.round(map.clientWidth*devicePixelRatio)))
        const height=width/v.aspect
        canvas.width=width
        canvas.height=Math.min(128,Math.max(1,Math.ceil(height)))
        const ctx=canvas.getContext('2d')!
        ctx.scale(1,canvas.height/height)
        paint(ctx,new Viewport(width,height,v.aspect,0),painter)
      }
      for (const el of [map,bar]) {
        if(el.hidden)continue
        const thumb=el.lastElementChild as HTMLElement
        const size=Math.min(1,Math.max((el===bar?28:3)/Math.max(1,el.clientWidth),v.width/v.w))
        thumb.style.width=size*100+'%'
        thumb.style.left=(1-size)*(1-v.progress)*100+'%'
        if(el===map) {
          thumb.style.height=Math.min(1,v.height/v.h)*100+'%'
          thumb.style.top=Math.max(0,-v.y/v.h)*100+'%'
        }
        el.setAttribute('aria-valuenow',String(Math.round(v.progress*100)))
      }
    },
    invalidate(){dirty=true},
    trim(){painter.remote.trim()},
    clear(){painter.clear();dirty=true},
    dispose(){painter.dispose()}
  }
}
