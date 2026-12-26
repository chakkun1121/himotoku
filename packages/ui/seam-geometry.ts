import {join, original, type Edit} from '../core/edit'
import type {Raster} from '../core/raster'
import type {Viewport} from '../core'

export type SeamState={ image:Raster, edit:Edit, v:Viewport }

// Convert a point on the unrotated composite to a point in the edited image.
export function project(image:Raster,edit:Edit,x:number,y:number){
  const cx=image.naturalWidth/2, cy=image.naturalHeight/2
  const a=edit.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  return {x:cx-edit.x+(x-cx)*c-(y-cy)*s,y:cy-edit.y+(x-cx)*s+(y-cy)*c}
}

export function adjustSeam({image,edit,v}:SeamState,index:number,overlap:number,dy:number){
  const layers=image.layers!,right=layers[index],left=layers[index+1]
  const limit=Math.min(left.w,right.w)-1
  const bound=(n:number,max:number)=>Math.max(-max,Math.min(max,Math.round(n)))
  const seams=image.seams!.slice()
  seams[index]=[bound(overlap,limit),bound(dy,right.h-1)]
  const next=join(layers.map(l=>l.image),seams)
  const anchor=next.layers![index]
  const area={...original(next),angle:edit.angle}
  // Preserve an existing crop relative to the fixed side.
  for(const [axis,size,total] of [['x','w','naturalWidth'],['y','h','naturalHeight']] as const){
    if(edit[size]===image[total])continue
    area[size]=Math.min(edit[size],area[size])
    area[axis]=Math.max(0,Math.min(next[total]-area[size],edit[axis]+anchor[axis]-right[axis]))
  }
  const a=project(image,edit,right.x,right.y), b=project(next,area,anchor.x,anchor.y)
  const scale=v.w/edit.w, x=v.x+(a.x-b.x)*scale,y=v.y+(a.y-b.y)*scale
  v.aspect=area.w/area.h
  v.zoom=area.h*scale/v.height
  // When the whole composite fits, compensate for automatic centring too.
  v.offset=x+v.range-Math.max(0,(v.width-v.w)/2)
  v.top=y-Math.max(0,(v.height-v.h)/2)
  return {next,area}
}

export function paintSeam({image,edit,v}:SeamState,index:number,ctx:CanvasRenderingContext2D){
  ctx.save()
  ctx.beginPath()
  const layers=image.layers!
  for(let i=index<0?1:index+1;i<(index<0?layers.length:index+2);i++){
    const l=layers[i]
    const a=project(image,edit,l.x+l.w,l.y), b=project(image,edit,l.x+l.w,l.y+l.h)
    ctx.moveTo(v.x+a.x*v.w/edit.w,v.y+a.y*v.h/edit.h)
    ctx.lineTo(v.x+b.x*v.w/edit.w,v.y+b.y*v.h/edit.h)
  }
  ctx.strokeStyle='#fff9';ctx.lineWidth=2;ctx.stroke()
  ctx.setLineDash([5,5]);ctx.strokeStyle='#982d21';ctx.stroke()
  ctx.restore()
}
