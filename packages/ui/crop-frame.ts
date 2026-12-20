import type { Edit, Point, Rect } from '../core/edit'

export type Handle = { x: -1|0|1, y: -1|0|1 }
const sides = [-1,0,1] as const

export function handleAt(box: Rect, p: Point, radius: number): Handle | undefined {
  const dx = p.x-box.x, dy = p.y-box.y
  if (dx < -radius || dx > box.w+radius || dy < -radius || dy > box.h+radius) return
  const side = (d:number, size:number) => {
    if (Math.min(d,size-d)>Math.min(radius,size/3)) return 0
    return d<size/2 ? -1 : 1
  }
  const x=side(dx,box.w), y=side(dy,box.h)
  if (x || y) return {x,y}
}

export function handleCursor(h?:Handle) {
  if (!h) return ''
  if (!h.x) return 'ns-resize'
  if (!h.y) return 'ew-resize'
  return h.x===h.y ? 'nwse-resize' : 'nesw-resize'
}

// Work in original pixels. Keep the opposite edge (or corner) fixed.
// A locked ratio expands symmetrically along the ungrabbed axis.
export function resizeArea(edit:Edit, start:Edit, handle:Handle, delta:Point, ratio:string):[Point,Point] {
  const {x,y}=handle
  const ax=start.x-edit.x+start.w*(1-x)/2
  const ay=start.y-edit.y+start.h*(1-y)/2
  const limit=(a:number,side:number,size:number)=>side<0?a:side>0?size-a:2*Math.min(a,size-a)
  const maxW=limit(ax,x,edit.w),maxH=limit(ay,y,edit.h)
  let w=Math.max(1,Math.min(maxW,Math.round(start.w+delta.x*x)))
  let h=Math.max(1,Math.min(maxH,Math.round(start.h+delta.y*y)))
  if(ratio){
    const [rw,rh]=ratio.split(':').map(Number)
    const scale=Math.max(1,Math.min(Math.floor(maxW/rw),Math.floor(maxH/rh),
      Math.round((x*x*w*rw+y*y*h*rh)/(x*x*rw*rw+y*y*rh*rh))))
    w=scale*rw
    h=scale*rh
  }
  const left=Math.round(ax-w*(1-x)/2),top=Math.round(ay-h*(1-y)/2)
  return [{x:left,y:top},{x:left+w,y:top+h}]
}

export function drawFrame(ctx:CanvasRenderingContext2D,box:Rect,width:number,height:number) {
  const {x,y,w,h}=box
  ctx.beginPath()
  ctx.rect(0,0,width,height)
  ctx.rect(x,y,w,h)
  ctx.fillStyle='#0005'
  ctx.fill('evenodd')
  ctx.strokeStyle='white'
  ctx.lineWidth=3
  ctx.strokeRect(x,y,w,h)
  ctx.strokeStyle='#ac352a'
  ctx.lineWidth=1.5
  ctx.strokeRect(x,y,w,h)
  ctx.fillStyle='white'
  for(const i of sides) for(const j of sides) {
    if ((!i && !j) || (!i && w<36) || (!j && h<36)) continue
    const left=x+(i+1)*w/2-4,top=y+(j+1)*h/2-4
    ctx.fillRect(left,top,8,8)
    ctx.strokeRect(left,top,8,8)
  }
}
