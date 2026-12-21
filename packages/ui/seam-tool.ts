import {join, original, type Edit, type Point} from '../core/edit'
import type {Raster} from '../core/raster'
import type {Viewport} from '../core'
import {button,textBox} from './controls'

export const seamTools=`
  <button class="seamToggle" hidden><span>継ぎ目</span></button>
  <section class="seams" hidden>
    <small class="pickSeam">点線を押して選択・Ctrl＋ホイールで拡大縮小</small>
    ${textBox('pair','右から','decimal',0)}
    <section class="pairControls" hidden>
    ${button('pickAgain','選び直す')}${button('autoPair','自動補正')}
    ${button('pairRight','右の区間')}${button('pairLeft','左の区間')}
    <small class="pairStatus"></small>
    <small>左側をドラッグ・矢印で一画素</small>
    ${textBox('overlap','重なり幅')}${textBox('offset','上下差')}
    ${button('adjust','数値を反映')}${button('pairReset','区間を戻す')}
  </section></section>`

// Convert a point on the unrotated composite to a point in the edited image.
function project(image:Raster,edit:Edit,x:number,y:number){
  const cx=image.naturalWidth/2, cy=image.naturalHeight/2
  const a=edit.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  return {x:cx-edit.x+(x-cx)*c-(y-cy)*s,y:cy-edit.y+(x-cx)*s+(y-cy)*c}
}
export function seamTool(root:HTMLElement, state:()=>{image:Raster,edit:Edit,v:Viewport},
  change:(image:Raster,edit:Edit)=>void,draw:()=>void){
  const field=(key:string)=>root.querySelector<HTMLInputElement>('.'+key)!
  let index=-1, initial:[number,number][]=[]
  let drag:{p:Point,id:number,overlap:number,dy:number,scale:number}|undefined
  const current=()=>state().image.seams![index]
  function sync(){
    const [overlap,dy]=current()
    field('pair').value=String(index+1)
    field('overlap').value=String(overlap)
    field('offset').value=String(dy)
    field('pairLeft').disabled=index===initial.length-1
    field('pairRight').disabled=!index
    field('pairStatus').textContent=`右から${index+1}枚目と${index+2}枚目の間`
  }
  let tap:{id:number,p:Point}|undefined
  let previousZoom=1
  function overview(){
    if(index>=0)previousZoom=state().v.zoom
    index=-1
    tap=undefined
    drag=undefined
    field('pair').value=''
    field('pickSeam').hidden=false
    field('pairControls').hidden=true
    state().v.fit()
    draw()
  }
  field('pickAgain').onclick=overview
  function select(i:number){
    if(!Number.isInteger(i)||i<0||i>=initial.length){
      field('pair').value=index<0?'':String(index+1)
      return
    }
    field('pickSeam').hidden=true
    field('pairControls').hidden=false
    const {image,edit,v}=state()
    if(index<0 && v.zoom===v.fitZoom)v.zoom=previousZoom
    tap=undefined
    index=i
    drag=undefined
    sync()
    const l=image.layers![index+1]
    const p=project(image,edit,l.x+l.w,l.y+l.h/2)
    v.offset=v.top=0
    v.move(v.width/2-v.x-p.x*v.w/edit.w,v.height/2-v.y-p.y*v.h/edit.h)
    draw()
  }
  function apply(overlap:number,dy:number){
    const {image,edit,v}=state()
    const layers=image.layers!,right=layers[index],left=layers[index+1]
    const limit=Math.min(left.w,right.w)-1
    const bound=(n:number,max:number)=>Math.max(-max,Math.min(max,Math.round(n)))
    if(!Number.isFinite(overlap)||!Number.isFinite(dy))return sync()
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
    change(next,area)
    sync()
    draw()
  }
  field('pair').onchange=()=>select(Number(field('pair').value)-1)
  field('pairLeft').onclick=()=>select(index+1)
  field('pairRight').onclick=()=>select(index-1)
  field('pairReset').onclick=()=>apply(...initial[index])
  field('adjust').onclick=()=>apply(Number(field('overlap').value),Number(field('offset').value))
  return {
    start(){
      index=-1
      initial=state().image.seams!.slice()
      previousZoom=state().v.zoom
      overview()
    },
    get index(){return index},
    apply,
    stop(){drag=undefined;tap=undefined},
    key(key:string){
      const match=/^(Shift\+)?Arrow(Left|Right|Up|Down)$/.exec(key)
      if(!match||index<0)return false
      const [x,y]=current(), step=match[1]?10:1, dir=match[2]
      apply(x+(dir==='Left'?-step:dir==='Right'?step:0),y+(dir==='Up'?-step:dir==='Down'?step:0))
      return true
    },
    pointer(e:PointerEvent){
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
    paint(ctx:CanvasRenderingContext2D){
      const {image,edit,v}=state()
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
  }
}
