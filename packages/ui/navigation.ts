import { heldFrame } from './held-frame'
import { navigationControls } from './navigation-controls'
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
  let dirty = true
  const staging=document.createElement('canvas')
  let complete=false
  let owner:Raster|undefined, geometry='', allowed=false
  const painter = new TilePainter(()=>{dirty=true;redraw()},()=>{},true)
  const controls=navigationControls(root,redraw,resize,stop,painter,()=>{dirty=true})
  const {map,frame,canvas,layout}=controls
  const hold=heldFrame(root,canvas)
  const {release}=hold
  return {
    layout,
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
      hold.draw(v,ctx,image,main,editing,complete)
      controls.draw(v)
    },
    invalidate(){dirty=true},
    trim(){painter.trim()},
    hideHold:release,
    clear(){release();owner=undefined;painter.clear();complete=false;canvas.width=0;dirty=true},
    dispose(){hold.dispose();painter.dispose()}
  }
}
