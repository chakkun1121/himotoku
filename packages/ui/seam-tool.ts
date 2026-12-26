import type { Edit } from '../core/edit'
import type {Raster} from '../core/raster'
import { project, adjustSeam, paintSeam, type SeamState } from './seam-geometry'
import { seamInput } from './seam-input'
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

export function seamTool(root:HTMLElement, state:()=>SeamState,
  change:(image:Raster,edit:Edit)=>void,draw:()=>void){
  const field=(key:string)=>root.querySelector<HTMLInputElement>('.'+key)!
  let index=-1, initial:[number,number][]=[]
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
  const input=seamInput(state,()=>index,select,apply)
  let previousZoom=1
  function overview(){
    if(index>=0)previousZoom=state().v.zoom
    index=-1
    input.stop()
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
    input.stop()
    index=i
    sync()
    const l=image.layers![index+1]
    const p=project(image,edit,l.x+l.w,l.y+l.h/2)
    v.offset=v.top=0
    v.move(v.width/2-v.x-p.x*v.w/edit.w,v.height/2-v.y-p.y*v.h/edit.h)
    draw()
  }
  function apply(overlap:number,dy:number){
    if(!Number.isFinite(overlap)||!Number.isFinite(dy))return sync()
    const {next,area}=adjustSeam(state(),index,overlap,dy)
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
    ...input,
    paint(ctx:CanvasRenderingContext2D){paintSeam(state(),index,ctx)}
  }
}
