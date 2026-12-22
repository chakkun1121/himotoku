import type { Raster } from '../../core/raster'
import type { Edit } from '../../core/edit'
import { computeSliceGrid, getSliceCell } from '../../core/printing'
import { region } from '../render'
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
type Plan=ReturnType<typeof layout>

// Canvas filters are unavailable on some WebKit versions. Process narrow bands
// so the preview and the exported image use the same adjustments everywhere.
function tone(canvas:HTMLCanvasElement,o:PrintOptions){
  const {brightness:b,contrast:c,saturation:s,opacity}=o
  const ctx=canvas.getContext('2d')!
  const {width,height}=canvas
  ctx.resetTransform()
  ctx.globalCompositeOperation='destination-over'
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  if(b===1&&c===1&&s===1&&opacity===1)return
  const gain=b*c*opacity, offset=(1-opacity)*255+127.5*(1-c)*opacity*(o.worksheet?b:1)
  for(let y=0;y<height;y+=128){
    const pixels=ctx.getImageData(0,y,width,Math.min(128,height-y)),p=pixels.data
    for(let i=0;i<p.length;i+=4){
      const gray=(.2126*p[i]+.7152*p[i+1]+.0722*p[i+2])*(1-s)
      for(let k=i;k<i+3;k++)p[k]=(gray+s*p[k])*gain+offset
    }
    ctx.putImageData(pixels,0,y)
  }
}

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

async function page(image:Raster,edit:Edit,plan:Plan,index:number,density:number,
  place:(canvas:HTMLCanvasElement,y:number,w:number,h:number)=>void,
  dot:(x:number,y:number)=>void,signal:AbortSignal){
  const {options:o,grid,source,scale,band}=plan
  const margin=o.worksheet?(o.height-o.imageHeight)/2:0
  for(let row=0;row<o.rows;row++){
    signal.throwIfAborted()
    const cell=getSliceCell(grid,source,index*o.rows+row)
    if(!cell)continue
    const {sX:x,sY:y,sW:w,sH:h}=cell
    const factor=Math.min(1,scale*density,Math.sqrt(12000000/(w*h)),8192/Math.max(w,h))
    const canvas=await region(image,edit,{x,y,w,h},Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)))
    try{
      signal.throwIfAborted()
      tone(canvas,o)
      place(canvas,row*band+margin,w*scale,h*scale)
    }finally{canvas.width=0}
  }
  if(o.worksheet&&o.dots){
    const gap=CONFIG.worksheetDotGapMm*(o.factor??1)
    for(let x=gap;x<o.width;x+=gap)for(let y=gap;y<margin-.01;y+=gap){
      dot(x,y)
      dot(x,o.height-margin+y)
    }
  }
}
export async function preview(image:Raster,edit:Edit,plan:Plan,index:number,signal:AbortSignal){
  const {width,height}=plan.options
  const canvas=document.createElement('canvas')
  const density=1200/Math.max(width,height)
  canvas.width=Math.round(width*density)
  canvas.height=Math.round(height*density)
  const ctx=canvas.getContext('2d')!
  ctx.scale(density,density)
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.fillStyle='#aaa'
  await page(image,edit,plan,index,density,(c,y,w,h)=>ctx.drawImage(c,0,y,w,h),(x,y)=>{
    ctx.beginPath();ctx.arc(x,y,Math.max(.15,.8/density),0,Math.PI*2);ctx.fill()
  },signal)
  // These guides are not part of the exported artwork.
  ctx.strokeStyle='#bc3524'
  ctx.lineWidth=8/density
  ctx.setLineDash([16/density,8/density])
  for(const segments of pageEdges(plan,index).values()){
    for(const [x,y,u,v] of segments){
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.lineTo(u,v)
      ctx.stroke()
    }
  }
  return canvas
}
export async function* printPDF(image:Raster,edit:Edit,plan:Plan,progress:(s:string)=>void,signal:AbortSignal){
  if(plan.error)throw Error(plan.error)
  const {width,height}=plan.options
  const paper:[number,number]=[width,height]
  const {jsPDF}=await import('jspdf')
  const orientation=width>height?'landscape':'portrait'
  const pdf=new jsPDF({unit:'mm',format:paper,orientation,compress:true})
  for(let i=0;i<plan.grid.totalPages;i++){
    signal.throwIfAborted()
    if(i)pdf.addPage(paper,orientation)
    progress('PDF 作成中　'+(i+1)+' / '+plan.grid.totalPages)
    pdf.setFillColor(180,180,180)
    await page(image,edit,plan,i,300/25.4,(c,y,w,h)=>pdf.addImage(c.toDataURL('image/jpeg',.95),'JPEG',0,y,w,h),
      (x,y)=>pdf.circle(x,y,.15,'F'),signal)
    await new Promise(resolve=>setTimeout(resolve,0))
  }
  signal.throwIfAborted()
  yield new Uint8Array(pdf.output('arraybuffer'))
}
