import type { Viewport } from '../core'
import type { Raster } from '../core/raster'
import type { TilePainter } from './tiles'
import { sizeCanvas } from './canvas'

export function heldFrame(root:HTMLElement, canvas:HTMLCanvasElement) {
  let lastCopy=-Infinity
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
  return {
    release,
    dispose(){release();hold.remove();notice.remove()},
    draw(v:Viewport,ctx:CanvasRenderingContext2D,image:Raster,main:TilePainter,editing:boolean,complete:boolean) {
      const remote=!!image.remote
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
    }
  }
}
