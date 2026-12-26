import type { Raster } from '../../core/raster'
import type { Edit } from '../../core/edit'
import { getSliceCell } from '../../core/printing'
import { region } from '../render'
import { CONFIG } from './site/constants'
import { pageEdges, type Plan } from './layout'
import { tone } from './tone'
export { layout, pageEdges, type PrintOptions } from './layout'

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
