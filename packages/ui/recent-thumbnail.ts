import type { Viewport } from '../core'

export async function snapshot(source:HTMLCanvasElement|HTMLImageElement,view?:Viewport) {
  const small=document.createElement('canvas')
  let x=0,y=0,w=source.width,h=source.height
  if(source instanceof HTMLImageElement) {
    w=source.naturalWidth
    h=source.naturalHeight
  } else if(view) {
    // Keep the visible artwork without the surrounding canvas margins.
    const sx=w/view.width,sy=h/view.height
    x=Math.max(0,view.x*sx)
    y=Math.max(0,view.y*sy)
    w=Math.min(w,(view.x+view.w)*sx)-x
    h=Math.min(h,(view.y+view.h)*sy)-y
  }
  if(!(w>0 && h>0))return ''
  // Match the largest displayed card on this screen, including HiDPI.
  const width=Math.max(108,Math.min(130,innerWidth*.11))-8
  const height=Math.max(158,Math.min(235,innerHeight*.35))*.42
  const scale=Math.min(1,Math.min(width/w,height/h)*devicePixelRatio)
  small.width=Math.max(1,Math.round(w*scale))
  small.height=Math.max(1,Math.round(h*scale))
  const ctx=small.getContext('2d')!
  ctx.drawImage(source,x,y,w,h,0,0,small.width,small.height)
  const data=small.toDataURL('image/webp',.82)
  if(data.startsWith('data:image/webp;'))return data
  // Some WebKit builds silently encode PNG for unsupported MIME types.
  const {default:encode}=await import('@jsquash/webp/encode.js')
  const bytes=await encode(ctx.getImageData(0,0,small.width,small.height),{quality:82})
  const reader=new FileReader()
  return new Promise<string>((resolve,reject)=>{
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(new Blob([bytes],{type:'image/webp'}))
  })
}
