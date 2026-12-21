import {visibleTiles,type Raster} from '../core/raster'
import type { Edit } from '../core/edit'
import { Viewport } from '../core'
import { sizeCanvas } from './canvas'
import { TilePainter } from './tiles'

// Bound speculative work, including services without a low-resolution pyramid.
// Never fetch a full-size IIIF page just to prepare for a possible jump.
function affordable(image:Raster,width:number,areaWidth:number){
  if(image.layers && image.layers.length>96)return false
  let pixels=0, requests=0
  const scale=width/areaWidth
  for(const part of image.layers??[{image,w:image.naturalWidth}]){
    const src=part.image
    if(!src.tile)return false
    const tiles=visibleTiles(src,scale*part.w/src.naturalWidth,0,0,src.naturalWidth,src.naturalHeight,96-requests)
    if(!tiles)return false
    for(const tile of tiles){
      requests++
      pixels+=tile.w*tile.h
      if(pixels>2_097_152 || (src.remote && (tile.step===1 || requests>32)))return false
    }
  }
  return true
}

export function navigation(root: HTMLElement, redraw: () => void, resize: () => void, stop: () => void,
  paint: (ctx:CanvasRenderingContext2D, view:Viewport, painter:TilePainter)=>void) {
  const find = (key:string) => root.querySelector<HTMLElement>('.'+key)!
  const dock = find('navigation')
  const map = find('minimap'), bar = find('scrollbar')
  const frame = find('map-image')
  const canvas = map.querySelector('canvas')!
  let current: Viewport | undefined
  let dirty = true
  const staging=document.createElement('canvas')
  let complete=false
  let lastCopy=-Infinity
  let owner:Raster|undefined, geometry='', allowed=false
  // A single small frozen frame covers cold jumps until a real tile or the
  // overview arrives. It is never copied into the viewer or the export canvas.
  const hold=document.createElement('canvas')
  hold.className='held-frame'
  hold.hidden=true
  hold.width=0
  hold.setAttribute('aria-hidden','true')
  const notice=document.createElement('div')
  notice.className='pan-loading'
  notice.textContent='読み込み中'
  notice.hidden=true
  root.append(hold,notice)
  function release(){
    hold.hidden=notice.hidden=true
    lastCopy=-Infinity
    if(hold.width)hold.width=0
  }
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
      const rect=(el===map?frame:el).getBoundingClientRect()
      if(!rect.width || !rect.height)return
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
      if(v)frame.style.setProperty('--aspect',String(v.aspect))
      dock.style.width=width+'px'
      dirty=true
      return dock.offsetHeight
    },
    draw(v:Viewport,ctx:CanvasRenderingContext2D,image:Raster,edit:Edit,main:TilePainter) {
      const key=[edit.x,edit.y,edit.w,edit.h,edit.angle].join('/')
      const show=v.isScroll && !map.hidden
      const editing=root.classList.contains('edit-mode')
      const remote=!!image.remote
      const lowWidth=Math.min(1536,Math.max(1,Math.floor(edit.w/2)))
      if(owner!==image || geometry!==key){
        release()
        if(owner!==image)painter.clear()
        owner=image
        geometry=key
        complete=false
        dirty=true
        allowed=affordable(image,lowWidth,edit.w)
      }
      const use=(!image.onDemand || main.ready) && (show || (allowed && v.isScroll && !editing && !main.hasPreview(image)))
      if(use && dirty && (show || !complete)) {
        dirty=false
        const width=show?Math.min(1536,Math.max(1,Math.round(frame.clientWidth*devicePixelRatio))):lowWidth
        const height=width/v.aspect
        sizeCanvas(staging,width,Math.min(128,Math.max(1,Math.ceil(height))))
        const ctx=staging.getContext('2d')!
        ctx.setTransform(1,0,0,staging.height/height,0,0)
        paint(ctx,new Viewport(width,height,v.aspect,0),painter)
        // Keep the last complete overview while a resize fetches replacement tiles.
        const ready=remote?painter.remote.ready:painter.ready
        if(!complete || ready){
          sizeCanvas(canvas,width,staging.height)
          const target=canvas.getContext('2d')!
          target.globalCompositeOperation='copy'
          target.drawImage(staging,0,0)
          complete=ready
          if(ready && !show){painter.clear();staging.width=0}
        }
      }
      const ready=remote?main.remote.ready:main.ready
      if(editing || main.hasPreview(image) || !v.isScroll || (!image.tile && !image.layers)) release()
      else if(complete && canvas.width){
        release()
        if(!ready)main.fillGaps(ctx,remote,()=>ctx.drawImage(canvas,v.x,v.y,v.w,v.h))
      }else if(ready){
        hold.hidden=notice.hidden=true
        const now=performance.now()
        if(now-lastCopy>=120){
          lastCopy=now
          const ratio=Math.min(1,Math.sqrt(262144/(ctx.canvas.width*ctx.canvas.height)))
          sizeCanvas(hold,Math.max(1,Math.round(ctx.canvas.width*ratio)),Math.max(1,Math.round(ctx.canvas.height*ratio)))
          const copy=hold.getContext('2d')!
          copy.globalCompositeOperation='copy'
          copy.drawImage(ctx.canvas,0,0,hold.width,hold.height)
        }
      }else{
        hold.hidden=notice.hidden=!hold.width || (remote?main.remote.painted:main.painted)
        if(!hold.hidden){
          hold.style.width=v.width+'px'
          hold.style.height=v.height+'px'
        }
      }
      if(image.onDemand && !editing && !ready && !main.hasPreview(image))
        notice.hidden=!!root.querySelector('[role=alert]')?.textContent
      if(dock.hidden)return
      for (const el of [map,bar]) {
        if(el.hidden)continue
        const track=el===map?frame:el
        const thumb=track.lastElementChild as HTMLElement
        const size=Math.min(1,Math.max((el===bar?28:3)/Math.max(1,track.clientWidth),v.width/v.w))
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
    trim(){painter.trim()},
    hideHold:release,
    clear(){release();owner=undefined;painter.clear();complete=false;canvas.width=0;dirty=true},
    dispose(){release();hold.remove();notice.remove();painter.dispose()}
  }
}
