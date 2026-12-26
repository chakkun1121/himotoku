import type { Point } from '../core/edit'
import { project, type SeamState } from './seam-geometry'

export function seamInput(state:()=>SeamState, selected:()=>number, select:(i:number)=>void,
                          apply:(overlap:number,dy:number)=>void){
  let drag:{p:Point,id:number,overlap:number,dy:number,scale:number}|undefined
  let tap:{id:number,p:Point}|undefined
  const current=()=>state().image.seams![selected()]
  return {
    stop(){drag=undefined;tap=undefined},
    key(key:string){
      const index=selected()
      const match=/^(Shift\+)?Arrow(Left|Right|Up|Down)$/.exec(key)
      if(!match||index<0)return false
      const [x,y]=current(), step=match[1]?10:1, dir=match[2]
      apply(x+(dir==='Left'?-step:dir==='Right'?step:0),y+(dir==='Up'?-step:dir==='Down'?step:0))
      return true
    },
    pointer(e:PointerEvent){
      const index=selected()
      const {image,edit,v}=state()
      const p={x:e.offsetX,y:e.offsetY}, a=edit.angle*Math.PI/180
      if(index<0){
        // Wait for release: a drag or a pinch may begin directly on a seam.
        if(e.type==='pointerdown')tap={id:e.pointerId,p}
        if(tap?.id!==e.pointerId)return false
        if(e.type==='pointercancel'||Math.hypot(p.x-tap.p.x,p.y-tap.p.y)>6)tap=undefined
        if(!tap||e.type!=='pointerup')return false
        tap=undefined
        // Invert the rotation once, then look for the nearest visible edge.
        const scale=v.w/edit.w
        const cx=image.naturalWidth/2,cy=image.naturalHeight/2
        const dx=(p.x-v.x)/scale+edit.x-cx,dy=(p.y-v.y)/scale+edit.y-cy
        const x=cx+dx*Math.cos(a)+dy*Math.sin(a),y=cy+dy*Math.cos(a)-dx*Math.sin(a)
        let best=-1, distance=(e.pointerType==='touch'?22:12)/scale
        for(let i=1;i<image.layers!.length;i++){
          const l=image.layers![i]
          const d=Math.hypot(x-l.x-l.w,Math.max(0,l.y-y,y-l.y-l.h))
          if(d<distance){distance=d;best=i-1}
        }
        if(best<0)return false
        select(best)
        return true
      }
      if(e.type==='pointerdown'){
        const l=image.layers![index+1]
        const edge=project(image,edit,l.x+l.w,l.y)
        if((p.x-v.x-edge.x*v.w/edit.w)*Math.cos(a)+(p.y-v.y-edge.y*v.h/edit.h)*Math.sin(a)>10)return false
        const [overlap,dy]=current()
        drag={id:e.pointerId,p,overlap,dy,scale:v.w/edit.w}
      }
      if(!drag||drag.id!==e.pointerId)return false
      if(e.type==='pointercancel')apply(drag.overlap,drag.dy)
      else if(e.type!=='pointerdown'){
        const dx=(p.x-drag.p.x)/drag.scale,dy=(p.y-drag.p.y)/drag.scale
        apply(drag.overlap+dx*Math.cos(a)+dy*Math.sin(a),drag.dy+dy*Math.cos(a)-dx*Math.sin(a))
      }
      if(e.type!=='pointermove'&&e.type!=='pointerdown')drag=undefined
      return true
    },
  }
}
