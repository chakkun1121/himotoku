import type { Edit } from '../../core/edit'
import { computeSliceGrid, getSliceCell } from '../../core/printing'
import { CONFIG } from './site/constants'

export type PrintOptions = {
  factor?:number, width:number, height:number, rows:number, overlap:number, imageHeight:number,
  worksheet:boolean, dots:boolean, brightness:number, contrast:number, saturation:number, opacity:number
}
export function layout(edit:Edit,input:PrintOptions){
  const factor=input.factor??1
  const options={...input,imageHeight:input.imageHeight*factor,overlap:input.overlap*factor}
  const {width,height,rows,overlap,imageHeight,worksheet}=options
  const band=height/rows, scale=imageHeight/edit.h
  const source={width:edit.w,height:edit.h}
  const grid=computeSliceGrid({source,currentPdfW:width,currentRowHeightMm:band,currentScale:scale,overlapMm:overlap,effectiveRows:rows})
  const error=![width,height].every(n=>n>=CONFIG.customPaperMinMm&&n<=CONFIG.customPaperMaxMm)?'用紙の幅と高さは50〜1200 mmで指定してください。'
    :worksheet&&height<=imageHeight?'補正後の画像の高さが用紙に収まるようにしてください。'
    :!Number.isFinite(imageHeight)||imageHeight<=0?'作品の高さを入力してください。'
    :!Number.isFinite(overlap)||overlap<0||!grid.totalCells?'のりしろ幅を確認してください。'
    :grid.totalCells>100000?'分割数が多すぎます。印刷範囲を小さくしてください。':''
  return {options,source,grid,scale,band,error}
}
export type Plan=ReturnType<typeof layout>

// Only flag actual contact with the PDF edge. Hardware margins are unknown.
export function pageEdges(plan:Plan,index:number){
  const {options:o,grid,source,scale,band}=plan
  const edges=new Map<string,number[][]>()
  function add(side:string,segment:number[]){
    if(!edges.has(side))edges.set(side,[])
    edges.get(side)!.push(segment)
  }
  const margin=o.worksheet?(o.height-o.imageHeight)/2:0
  for(let row=0;row<o.rows;row++){
    const cell=getSliceCell(grid,source,index*o.rows+row)
    if(!cell)continue
    const top=row*band+margin,bottom=top+cell.sH*scale,right=cell.sW*scale
    add('左',[0,top,0,bottom])
    if(right>=o.width-1e-6)add('右',[right,top,right,bottom])
    if(top===0)add('上',[0,top,right,top])
    if(bottom>=o.height-1e-6)add('下',[0,bottom,right,bottom])
  }
  return edges
}
