import type { PrintOptions } from './layout'

// Canvas filters are unavailable on some WebKit versions. Process narrow bands
// so the preview and the exported image use the same adjustments everywhere.
export function tone(canvas:HTMLCanvasElement,o:PrintOptions){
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
