import type { Viewport } from '../core'
import type { Region } from '../core/raster'
import { transact, type Sheet } from './preview-store'
import { viewport } from './canvas'

export type Preview=Awaited<ReturnType<typeof prepare>>
export async function prepare({digest,width,height,low,regions}:Sheet){
  const base:ImageBitmap[]=[]
  const decoded=new Map<number,ImageBitmap>()
  const pending=new Set<number>(),failed=new Set<number>()
  let closed=false,frame=0
  let wanted=new Set<number>()
  function trim(){
    wanted.clear()
    decoded.forEach(b=>b.close())
    decoded.clear()
  }
  function close(){
    closed=true
    cancelAnimationFrame(frame)
    trim()
    base.forEach(b=>b.close())
  }
  try{
    for(const tile of low)base.push(await createImageBitmap(tile.blob))
  }catch(e){close();throw e}

  function request(i:number,redraw:()=>void){
    if(pending.size>=2 || pending.has(i) || failed.has(i) || closed)return
    pending.add(i)
    void transact<Blob>((tx,_,done)=>{
      const req=tx.objectStore('parts').get([digest,i])
      req.onsuccess=()=>done(req.result)
    },'readonly').then(async blob=>{
      if(closed || !wanted.has(i))return
      if(!blob)throw Error()
      const bitmap=await createImageBitmap(blob)
      if(closed || !wanted.has(i))bitmap.close()
      else decoded.set(i,bitmap)
    }).catch(()=>failed.add(i)).finally(()=>{
      pending.delete(i)
      if(!closed && !frame)frame=requestAnimationFrame(()=>{frame=0;redraw()})
    })
  }

  // Coordinates here are in source pixels, including when an edit rotates
  // or crops the canvas. The base remains resident while detail tiles change.
  function paint(ctx:CanvasRenderingContext2D,redraw:()=>void,preload=false){
    const matrix=ctx.getTransform()
    const {left,right,top,bottom}=viewport(matrix,ctx.canvas.width,ctx.canvas.height)
    const scale=Math.hypot(matrix.a,matrix.b)
    const visible=(r:Region,margin=0)=>r.x<right+margin && r.y<bottom &&
      r.x+r.w*r.step>left-margin && r.y+r.h*r.step>top
    const blit=(r:Region,b:ImageBitmap)=>{
      const endX=Math.min(width,r.x+r.w*r.step),endY=Math.min(height,r.y+r.h*r.step)
      if(matrix.b || matrix.c){
        ctx.drawImage(b,r.x,r.y,endX-r.x,endY-r.y)
      }else{
        const x=(n:number)=>Math.round(matrix.a*n+matrix.e)
        const y=(n:number)=>Math.round(matrix.d*n+matrix.f)
        ctx.save()
        ctx.resetTransform()
        ctx.drawImage(b,x(r.x),y(r.y),x(endX)-x(r.x),y(endY)-y(r.y))
        ctx.restore()
      }
    }
    const target=new Set<number>()
    if(regions.length && scale*low[0].r.step>1){
      const near:number[]=[]
      regions.forEach((r,i)=>{
        if(visible(r))target.add(i)
        else if(preload && visible(r,r.w*r.step))near.push(i)
      })
      for(const i of near.slice(0,4))target.add(i)
    }
    wanted=target
    decoded.forEach((b,i)=>{if(!target.has(i)){b.close();decoded.delete(i)}})
    for(const i of target)if(!decoded.has(i))request(i,redraw)
    // Draw behind higher-resolution pixels, never over them.
    ctx.save()
    ctx.globalCompositeOperation='destination-over'
    decoded.forEach((b,i)=>{if(visible(regions[i]))blit(regions[i],b)})
    low.forEach(({r},i)=>{if(visible(r))blit(r,base[i])})
    ctx.restore()
  }
  return {digest,width,height,close,trim,paint,draw(ctx:CanvasRenderingContext2D,v:Viewport,redraw:()=>void){
    ctx.clearRect(0,0,v.width,v.height)
    ctx.save()
    ctx.translate(v.x,v.y)
    ctx.scale(v.w/width,v.h/height)
    paint(ctx,redraw)
    ctx.restore()
  }}
}
